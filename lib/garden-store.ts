// Garden rows: load and optimistic read-modify-write, shared by the garden API routes.
import { gameDb, HttpError } from './game-db.js';
import { Garden, GardenError } from '../games/garden/src/sim.js';

export const normCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);

export type Sql = ReturnType<typeof gameDb>;

export async function load(sql: Sql, code: string) {
  const rows = await sql`SELECT state, version FROM gardens WHERE code = ${code}`;
  if (!rows.length) throw new HttpError(404, '找不到这个花园，检查一下配对码');
  return { g: rows[0].state as Garden, version: rows[0].version as number };
}

/** Read-modify-write with retries; `fn` mutates the garden. */
export async function update(sql: Sql, code: string, fn: (g: Garden, now: number) => void) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { g, version } = await load(sql, code);
    const now = Date.now() + (g.testSkew ?? 0); // only operator test gardens carry a skew
    try { fn(g, now); } catch (e) { if (e instanceof GardenError) throw new HttpError(400, e.message); throw e; }
    const rows = await sql`UPDATE gardens SET state = ${JSON.stringify(g)}::jsonb, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${version} RETURNING version`;
    if (rows.length) return { g, now };
  }
  throw new HttpError(409, '花园正忙，请再试一次');
}

