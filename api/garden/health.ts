// Liveness check for Duet Garden's backend.
import { gameDb, json, fail } from '../../lib/game-db.js';
import { GH_REPO } from '../../lib/github.js';

export async function GET() {
  try {
    const sql = gameDb('garden');
    const [row] = await sql`SELECT current_database() AS db, (SELECT count(*) FROM players)::int AS players, (SELECT count(*) FROM gardens)::int AS gardens`;
    // which integrations are configured (never the secrets themselves); GitHub access is checked live
    let github: string = process.env.GITHUB_TOKEN ? 'set' : 'missing';
    if (process.env.GITHUB_TOKEN) {
      try {
        const r = await fetch(`https://api.github.com/repos/${GH_REPO}/issues?per_page=1`, { headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'duet-garden' } });
        github = r.ok ? 'ok' : `error ${r.status}`;
      } catch { github = 'unreachable'; }
    }
    return json({ ok: true, database: row.db, players: row.players, gardens: row.gardens, github, linear: !!process.env.LINEAR_API_KEY, linearWebhook: !!process.env.LINEAR_WEBHOOK_SECRET });
  } catch (e) { return fail(e); }
}
