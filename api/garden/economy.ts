// Read-only administrator statistics. Player credentials/pairing codes grant no access here.
import { timingSafeEqual } from 'node:crypto';
import { gameDb, json, fail, HttpError } from '../../lib/game-db.js';
import type { Sql } from '../../lib/garden-store.js';
import { LEDGER_REF_KEYS } from '../../games/garden/src/economy.js';
import { archiveHealth } from '../../lib/garden-archive.js';

export function authorizeLedger(req: Request) {
  const expected = process.env.GARDEN_LEDGER_ADMIN_TOKEN;
  if (!expected || expected.length < 32) throw new HttpError(503, 'Ledger administrator access is not configured');
  const actual = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const a = Buffer.from(actual), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, 'Administrator access required');
}

export function ledgerQuery(req: Request, now = Date.now()) {
  authorizeLedger(req);
  const p = new URL(req.url).searchParams;
  const garden = p.get('garden') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(garden)) throw new HttpError(400, 'An internal garden UUID is required');
  const mode = p.get('mode') ?? 'events';
  if (!['events','daily','flows','balances'].includes(mode)) throw new HttpError(400, 'Invalid mode');
  const since = p.get('since') ?? new Date(now - 30 * 86400_000).toISOString();
  const until = p.get('until') ?? new Date(now).toISOString();
  const start = Date.parse(since), end = Date.parse(until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end > now
    || (mode === 'events' && start < now - 30 * 86400_000)
    || (mode !== 'events' && end - start > 366 * 86400_000)) throw new HttpError(400, 'Invalid time window');
  const limit = Number(p.get('limit') ?? 100);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new HttpError(400, 'Limit must be between 1 and 500');
  const resource = p.get('resource'), account = p.get('account'), reason = p.get('reason');
  const refKey = p.get('refKey'), refValue = p.get('refValue');
  if ((refKey && !(LEDGER_REF_KEYS as readonly string[]).includes(refKey)) || !!refKey !== !!refValue)
    throw new HttpError(400, 'Invalid reference filter');
  const offset = Number(p.get('offset') ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) throw new HttpError(400, 'Invalid offset');
  let cursor: { at: string; id: string } | null = null;
  if (p.has('cursor')) {
    try {
      const c = JSON.parse(Buffer.from(p.get('cursor')!, 'base64url').toString());
      if (!c || typeof c.at !== 'string' || !Number.isFinite(Date.parse(c.at)) || typeof c.id !== 'string' || c.id.length > 1024) throw new Error();
      cursor = c;
    } catch { throw new HttpError(400, 'Invalid cursor'); }
  }
  return { garden,mode,since:new Date(start).toISOString(),until:new Date(end).toISOString(),limit,resource,account,reason,refKey,refValue,offset,cursor };
}

export async function readLedger(sql: Sql, q: ReturnType<typeof ledgerQuery>) {
  const [coverage] = await sql`SELECT started_at, utc_offset_minutes, last_version FROM garden_economy_gardens WHERE garden_id=${q.garden}::uuid`;
  if (!coverage) throw new HttpError(404, 'No ledger coverage for this garden');
  let rows;
  if (q.mode === 'events') {
    rows = await sql`SELECT * FROM garden_economy_events WHERE garden_id=${q.garden}::uuid
      AND occurred_at >= ${q.since}::timestamptz AND occurred_at < ${q.until}::timestamptz
      AND (${q.resource}::text IS NULL OR resource=${q.resource})
      AND (${q.account}::text IS NULL OR from_account=${q.account} OR to_account=${q.account})
      AND (${q.reason}::text IS NULL OR reason=${q.reason})
      AND (${q.refKey}::text IS NULL OR ref @> jsonb_build_object(${q.refKey}::text,${q.refValue}::text))
      AND (${q.cursor?.at ?? null}::timestamptz IS NULL OR (occurred_at,event_id) < (${q.cursor?.at ?? null}::timestamptz,${q.cursor?.id ?? null}::text))
      ORDER BY occurred_at DESC,event_id DESC LIMIT ${q.limit + 1}`;
  } else if (q.mode === 'balances') {
    rows = await sql`SELECT *, observed_balance-ledger_balance AS discrepancy FROM garden_economy_accounts
      WHERE garden_id=${q.garden}::uuid AND (${q.resource}::text IS NULL OR resource=${q.resource})
      AND (${q.account}::text IS NULL OR account=${q.account}) ORDER BY account,resource LIMIT ${q.limit + 1} OFFSET ${q.offset}`;
  } else if (q.mode === 'flows') {
    rows = await sql`SELECT * FROM garden_economy_daily_flows WHERE garden_id=${q.garden}::uuid
      AND local_day >= (${q.since}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
      AND local_day <= (${q.until}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
      AND (${q.resource}::text IS NULL OR resource=${q.resource})
      AND (${q.account}::text IS NULL OR dimensions->>'from'=${q.account} OR dimensions->>'to'=${q.account})
      AND (${q.reason}::text IS NULL OR dimensions->>'reason'=${q.reason})
      AND (${q.refKey}::text IS NULL OR dimensions->'ref' @> jsonb_build_object(${q.refKey}::text,${q.refValue}::text))
      ORDER BY local_day,resource,dimensions LIMIT ${q.limit + 1} OFFSET ${q.offset}`;
  } else {
    rows = await sql`SELECT d.*,o.balance AS observed_closing,o.observed_at
      FROM garden_economy_daily_report d LEFT JOIN garden_economy_daily_observations o USING(garden_id,local_day,account,resource)
      WHERE d.garden_id=${q.garden}::uuid
      AND d.local_day >= (${q.since}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
      AND d.local_day <= (${q.until}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
      AND (${q.resource}::text IS NULL OR d.resource=${q.resource})
      AND (${q.account}::text IS NULL OR d.account=${q.account})
      ORDER BY d.local_day,d.account,d.resource LIMIT ${q.limit + 1} OFFSET ${q.offset}`;
  }
  const more = rows.length > q.limit, page = rows.slice(0,q.limit), last = page.at(-1);
  // Empty observation days are absent; a visit with zero flow is explicitly present here.
  const observedDays = q.mode === 'daily' ? await sql`SELECT local_day,max(observed_at) AS observed_at
    FROM garden_economy_daily_observations WHERE garden_id=${q.garden}::uuid
    AND local_day >= (${q.since}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
    AND local_day <= (${q.until}::timestamptz AT TIME ZONE 'UTC' + make_interval(mins=>${coverage.utc_offset_minutes}::int))::date
    GROUP BY local_day ORDER BY local_day` : undefined;
  return { coverage,rows:page,observedDays,
    nextCursor:more && q.mode==='events' && last ? Buffer.from(JSON.stringify({ at:last.occurred_at,id:last.event_id })).toString('base64url') : null,
    nextOffset:more && q.mode!=='events' ? q.offset+q.limit : null };
}

/** `?view=archive-health`: the archive's administrator health view (folded in here to stay within the
 *  Hobby plan's function limit). Accepts only the ledger administrator token, never the cron secret. */
export async function archiveHealthGET(req: Request) {
  try {
    authorizeLedger(req);
    return json({ enabled: process.env.GARDEN_ARCHIVE_ENABLED === 'true' && process.env.VERCEL_ENV === 'production',
      health: await archiveHealth(gameDb('garden')), budgetAlertsAreHardCap: false,
      requestAccounting: 'completed-invocations-only', objectInventory: 'verified-only' });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    return json({ error: 'Archive health is unavailable' }, 503);
  }
}

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get('view') === 'archive-health') return archiveHealthGET(req);
  try {
    const q = ledgerQuery(req);
    return json(await readLedger(gameDb('garden'),q));
  } catch (e) { return fail(e); }
}
