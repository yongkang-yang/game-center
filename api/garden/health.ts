// Liveness check for Duet Garden's backend.
import { gameDb, json, fail } from '../../lib/game-db.js';

export async function GET() {
  try {
    const sql = gameDb('garden');
    const [row] = await sql`SELECT current_database() AS db, (SELECT count(*) FROM players)::int AS players, (SELECT count(*) FROM gardens)::int AS gardens`;
    return json({ ok: true, database: row.db, players: row.players, gardens: row.gardens });
  } catch (e) { return fail(e); }
}
