import { hasLedgerAdminToken } from './api-auth.js';
import { ipRateBucket, reserveRateLimit } from './api-rate-limits.js';
import { gameDb, HttpError, json } from './game-db.js';

type Sql = ReturnType<typeof gameDb>;

export async function saveHealth(req: Request, slug: 'shapeline' | 'woodslide') {
  if (!hasLedgerAdminToken(req)) return json({ ok: true });
  const sql = gameDb(slug);
  const [row] = await sql`SELECT current_database() AS db, (SELECT count(*) FROM players)::int AS players, (SELECT count(*) FROM saves)::int AS saves`;
  return json({ ok: true, database: row.db, players: row.players, saves: row.saves });
}

export async function storeSave(req: Request, sql: Sql, id: string, slot: number, data: { level?: number }, savedAt: number) {
  const existing = await sql`SELECT 1 FROM saves WHERE player_id = ${id} AND slot = ${slot}`;
  if (!existing.length && !await reserveRateLimit(sql, ipRateBucket('saveRegistration', req))) {
    throw new HttpError(429, '新建存档太频繁了，请过一会儿再试');
  }
  // Only overwrite when this save is newer than what the cloud already has.
  const rows = await sql`INSERT INTO saves (player_id, slot, data, level, saved_at, updated_at)
    VALUES (${id}, ${slot}, ${JSON.stringify(data)}::jsonb, ${data.level ?? 0}, ${savedAt}, now())
    ON CONFLICT (player_id, slot) DO UPDATE
      SET data = EXCLUDED.data, level = EXCLUDED.level, saved_at = EXCLUDED.saved_at, updated_at = now()
      WHERE saves.saved_at <= EXCLUDED.saved_at
    RETURNING saved_at`;
  return json({ ok: true, stored: rows.length > 0, savedAt });
}
