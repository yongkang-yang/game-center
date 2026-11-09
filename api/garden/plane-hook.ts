// Plane v2 webhook for developer work items covering GitHub wishes.
// Configure /api/garden/plane-hook and PLANE_WEBHOOK_SECRET after deployment.
import { gameDb, json, fail, HttpError } from '../../lib/game-db.js';
import { update } from '../../lib/garden-store.js';
import { planeStatesFor, issueLinks } from '../../lib/plane.js';
import { verifyPlaneSignature, planeEvent } from '../../lib/plane-webhook.js';
import { itemUrls, replaceItemLinks, associationsFor } from '../../lib/plane-link-index.js';
import { githubReady, wishStateOf } from '../../lib/github.js';
import { wishUrlsIn, issueNumber, pushProgress } from '../../lib/wish-sync.js';
import { normalize } from '../../games/garden/src/sim.js';

export async function POST(req: Request) {
  try {
    const observedAt = new Date().toISOString();
    const raw = Buffer.from(await req.arrayBuffer());
    if (raw.length > 1_000_000) throw new HttpError(413, 'payload too large');
    verifyPlaneSignature(raw, req.headers.get('x-plane-signature'));
    let payload;
    try { payload = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'invalid JSON'); }
    const event = planeEvent(payload);
    if (!event) return json({ ok: true, skipped: 'unrelated event' });
    if (!githubReady()) throw new HttpError(503, 'GitHub is not configured');
    const sql = gameDb('garden');
    let urls = event.url ? wishUrlsIn('', [event.url]) : [];
    if (!event.workitemId) return json({ ok: true, skipped: 'no work item' });
    const oldUrls = await itemUrls(sql, event.workitemId);
    let currentUrls: string[] = [];
    // Re-read the item's links unless the item itself was deleted: after workitem.link.deleted
    // Plane still returns the remaining links, so only the removed URL drops out of the index.
    if (!event.removed) {
      const links = await issueLinks(event.workitemId);
      currentUrls = wishUrlsIn(links.description, links.urls);
    }
    await replaceItemLinks(sql, event.workitemId, currentUrls, observedAt);
    urls = [...new Set([...urls, ...oldUrls, ...currentUrls])];
    if (!urls.length) return json({ ok: true, wishes: 0 });

    let boards = 0;
    try {
      boards = await reconcile(sql, urls);
    } catch (e) {
      // Put the old URLs back so Plane's retry still sees (and reconciles) the wishes this item used to link.
      // Not for a deleted item: Plane no longer lists it, so a restored row would fail every later reconciliation.
      // Same observedAt: a later event has already replaced the row and is not undone (barring one in the same millisecond).
      if (!event.removed) await replaceItemLinks(sql, event.workitemId, oldUrls, observedAt).catch(() => {});
      throw e;
    }
    return json({ ok: true, wishes: urls.length, boards });
  } catch (e) { return fail(e); }
}

async function reconcile(sql: ReturnType<typeof gameDb>, urls: string[]) {
  const states = await planeStatesFor(urls, await associationsFor(sql, urls));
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
  return boards;
}
