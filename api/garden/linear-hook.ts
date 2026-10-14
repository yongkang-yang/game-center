// Linear webhook: when an issue that links GitHub wish issues changes state (or gets a wish link
// attached), label / comment on / close those GitHub issues right away and update the wish boards.
// Set up in Linear (Settings → API → Webhooks) with resource types Issues + Issue attachments, pointing
// at /api/garden/linear-hook; put its signing secret in LINEAR_WEBHOOK_SECRET.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { gameDb, json, fail, HttpError } from '../../lib/game-db.js';
import { update } from '../../lib/garden-store.js';
import { linearStatesFor, issueLinks } from '../../lib/linear.js';
import { githubReady, wishStateOf } from '../../lib/github.js';
import { wishUrlsIn, issueNumber, pushProgress } from '../../lib/wish-sync.js';
import { normalize } from '../../games/garden/src/sim.js';

function verify(raw: string, sig: string | null) {
  const secret = process.env.LINEAR_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, 'LINEAR_WEBHOOK_SECRET 没有配置');
  const want = createHmac('sha256', secret).update(raw).digest();
  let got: Buffer;
  try { got = Buffer.from(sig ?? '', 'hex'); } catch { got = Buffer.alloc(0); }
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, 'bad signature');
}

interface Payload {
  type: string; action: string; webhookTimestamp?: number;
  data: { id?: string; issueId?: string; url?: string; description?: string | null };
  updatedFrom?: Record<string, unknown>;
}

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    verify(raw, req.headers.get('linear-signature'));
    const p = JSON.parse(raw) as Payload;
    if (p.webhookTimestamp && Math.abs(Date.now() - p.webhookTimestamp) > 5 * 60_000) throw new HttpError(401, 'stale');
    if (!githubReady()) return json({ ok: true, skipped: 'no github' });

    // which GitHub wish issues does this event touch?
    let urls: string[] = [];
    if (p.type === 'Issue' && p.data.id) {
      // only state changes, description edits and new issues matter
      if (p.action === 'update' && p.updatedFrom && !('stateId' in p.updatedFrom) && !('description' in p.updatedFrom)) return json({ ok: true, skipped: 'irrelevant' });
      const links = await issueLinks(p.data.id);
      urls = wishUrlsIn(links.description || p.data.description || '', links.urls);
    } else if (p.type === 'Attachment' && p.data.url) {
      urls = wishUrlsIn('', [p.data.url]);
    }
    if (!urls.length) return json({ ok: true, wishes: 0 });

    const states = await linearStatesFor(urls);
    const sql = gameDb('garden');
    let boards = 0;
    for (const url of urls) {
      const issue = await pushProgress(issueNumber(url), states.get(url));
      const st = wishStateOf(issue);
      // update every garden whose wish board has this wish
      const rows = await sql`SELECT code FROM gardens WHERE state->'wishes' @> ${JSON.stringify([{ url }])}::jsonb`;
      for (const r of rows) {
        await update(sql, r.code as string, (g, now) => {
          normalize(g, now);
          for (const w of g.wishes) if (w.url === url) Object.assign(w, st, { checkedAt: now });
        });
        boards++;
      }
    }
    return json({ ok: true, wishes: urls.length, boards });
  } catch (e) { return fail(e); }
}
