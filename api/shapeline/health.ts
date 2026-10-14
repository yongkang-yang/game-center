// Liveness check for Shapeline's backend: confirms the function can reach its own database.
import { gameDb, json, fail } from '../../lib/game-db.js';

export async function GET() {
  try {
    const sql = gameDb('shapeline');
    const [row] = await sql`SELECT current_database() AS db, (SELECT count(*) FROM players)::int AS players, (SELECT count(*) FROM saves)::int AS saves`;
    return json({ ok: true, database: row.db, players: row.players, saves: row.saves });
  } catch (e) { return fail(e); }
}
