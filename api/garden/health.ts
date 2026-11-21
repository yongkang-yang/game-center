// Liveness check for Duet Garden's backend.
import { gameDb, json, fail } from '../../lib/game-db.js';
import { hasLedgerAdminToken } from '../../lib/api-auth.js';
import { GH_REPO } from '../../lib/github.js';

export async function GET(req: Request) {
  if (!hasLedgerAdminToken(req)) return json({ ok: true });
  try {
    const sql = gameDb('garden');
    const [row] = await sql`SELECT current_database() AS db, (SELECT count(*) FROM players)::int AS players, (SELECT count(*) FROM gardens)::int AS gardens`;
    // which integrations are configured (never the secrets themselves); GitHub access is checked live
    let github: string = process.env.GITHUB_TOKEN ? 'set' : 'missing';
    if (process.env.GITHUB_TOKEN) {
      try {
        const r = await fetch(`https://api.github.com/repos/${GH_REPO}/issues?per_page=1`, { signal: AbortSignal.timeout(8000), headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'duet-garden' } });
        github = r.ok ? 'ok' : `error ${r.status}`;
      } catch { github = 'unreachable'; }
    }
    return json({ ok: true, database: row.db, players: row.players, gardens: row.gardens, github, plane: !!process.env.PLANE_API_KEY, planeWebhook: !!process.env.PLANE_WEBHOOK_SECRET });
  } catch (e) { return fail(e); }
}
