// Garden rows: load and optimistic read-modify-write, shared by the garden API routes.
import { gameDb, HttpError } from './game-db.js';
import { Garden, GardenError } from '../games/garden/src/sim.js';
import { withLedger, type LedgerEvent } from '../games/garden/src/economy.js';
import { accountBalances, bufferedEvents } from './garden-ledger.js';
import { ipRateBucket, releaseRateLimit, reserveRateLimit } from './api-rate-limits.js';

export const normCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);

export type Sql = ReturnType<typeof gameDb>;

export const unavailableGardenCode = () => new HttpError(404, '找不到可用的花园，请检查一下配对码');

export function requireGardenMember(g: Garden, id: string) {
  if (!g.members.some((m) => m.id === id)) throw unavailableGardenCode();
}

/** Any miss (unknown code, full garden, not a member) gets the same answer, so codes cannot be probed. */
export async function asGardenMiss<T>(lookup: () => Promise<T>) {
  try {
    return await lookup();
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) throw unavailableGardenCode();
    throw error;
  }
}

/** Joining is the only way a guessed code pays off. Each join holds a slot up front (so concurrent guesses
 * cannot overshoot), and only failed joins keep it. */
export async function withJoinAttempt<T>(sql: Sql, req: Request, join: () => Promise<T>) {
  const slot = await reserveRateLimit(sql, ipRateBucket('gardenCode', req));
  if (!slot) throw new HttpError(429, '尝试次数太多了，请过 15 分钟再试');
  let failed = false;
  try {
    return await asGardenMiss(join);
  } catch (error) {
    failed = error instanceof HttpError && error.status === 404;
    throw error;
  } finally {
    if (!failed) await releaseRateLimit(sql, slot).catch(() => {});
  }
}

export async function load(sql: Sql, code: string) {
  const rows = await sql`SELECT state, version FROM gardens WHERE code = ${code}
    AND state->'deletedTest' IS DISTINCT FROM 'true'::jsonb`;
  if (!rows.length) throw new HttpError(404, '找不到这个花园，检查一下配对码');
  return { g: rows[0].state as Garden, version: rows[0].version as number };
}

/** Read-modify-write with retries; `fn` mutates the garden. */
export async function update(sql: Sql, code: string, fn: (g: Garden, now: number) => void) {
  const started = performance.now();
  for (let attempt = 0; attempt < 4; attempt++) {
    const { g, version } = await load(sql, code);
    const now = Date.now() + (g.testSkew ?? 0); // only operator test gardens carry a skew
    const before = accountBalances(g);
    const events: LedgerEvent[] = [];
    try { withLedger((event) => events.push(event), () => fn(g, now)); }
    catch (e) { if (e instanceof GardenError) throw new HttpError(400, e.message); throw e; }
    // RETURNING runs only for the winning CAS row. The function's inserts/aggregates and this
    // UPDATE are one PostgreSQL statement/transaction: any ledger failure rolls back the state.
    // Never move the function to a second HTTP request or swallow a database error here.
    const rows = await sql`UPDATE gardens SET state = ${JSON.stringify(g)}::jsonb, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${version} RETURNING version,
      garden_record_economy(economy_id, version, ${JSON.stringify(bufferedEvents(events, version + 1))}::jsonb,
        ${JSON.stringify(before)}::jsonb, ${JSON.stringify(accountBalances(g, before))}::jsonb,
        ${now}::bigint, ${g.tz ?? 0}::integer) AS ledger`;
    if (rows.length) {
      const metrics = { event: 'garden_economy_commit', attempts: attempt + 1,
        durationMs: Math.round(performance.now() - started), ...rows[0].ledger };
      if (metrics.mismatches) console.error(metrics); else console.info(metrics);
      return { g, now };
    }
  }
  throw new HttpError(409, '花园正忙，请再试一次');
}
