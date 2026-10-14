// Woodslide cloud save. GET returns the player's save; PUT/POST stores it (newest write wins).
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';

const MAX_BYTES = 128 * 1024;

export async function GET(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const sql = gameDb('woodslide');
    if (!(await checkPlayer(sql, id, secret, false))) return json({ save: null });
    const slot = Number(new URL(req.url).searchParams.get('slot') ?? 0) | 0;
    const rows = await sql`SELECT data, level, saved_at FROM saves WHERE player_id = ${id} AND slot = ${slot}`;
    if (!rows.length) return json({ save: null });
    const r = rows[0];
    return json({ save: { data: r.data, level: r.level, savedAt: Number(r.saved_at) } });
  } catch (e) { return fail(e); }
}

async function store(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const text = await req.text();
    if (text.length > MAX_BYTES) throw new HttpError(413, '存档太大');
    let body: { slot?: number; data?: { v?: number; level?: number }; savedAt?: number };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '存档格式不对'); }
    const data = body.data;
    if (!data || typeof data !== 'object' || data.v !== 1) throw new HttpError(400, '存档格式不对');
    const slot = (body.slot ?? 0) | 0;
    const savedAt = Math.floor(Number(body.savedAt) || Date.now());
    const sql = gameDb('woodslide');
    await checkPlayer(sql, id, secret, true);
    // Only overwrite when this save is newer than what the cloud already has.
    const rows = await sql`
      INSERT INTO saves (player_id, slot, data, level, saved_at, updated_at)
      VALUES (${id}, ${slot}, ${JSON.stringify(data)}::jsonb, ${data.level ?? 0}, ${savedAt}, now())
      ON CONFLICT (player_id, slot) DO UPDATE
        SET data = EXCLUDED.data, level = EXCLUDED.level, saved_at = EXCLUDED.saved_at, updated_at = now()
        WHERE saves.saved_at <= EXCLUDED.saved_at
      RETURNING saved_at`;
    return json({ ok: true, stored: rows.length > 0, savedAt });
  } catch (e) { return fail(e); }
}

export const PUT = store;
export const POST = store;
