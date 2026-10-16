// The garden's wish board. Each wish is a GitHub issue (user-facing); the developer groups wishes into
// Linear issues by pasting the GitHub links into them. When such a Linear issue is scheduled or done, the
// next sync labels / comments on / closes the GitHub issues, and the board shows 收到了 · 计划中 · 做好了.
//   GET  /api/garden/wishes?code=XXXXXX            -> { wishes, linked }   (syncs states every few minutes)
//   POST /api/garden/wishes { code, title, body, kind?, info? } -> { wishes, linked }   (opens a GitHub issue;
//        kind 'bug' files a bug report labelled 'bug', with the device details in `info`)
// Older wishes were filed straight into Linear; those keep following their Linear issue.
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { load, update, normCode } from '../../lib/garden-store.js';
import { createIssue, issuesByIds, linearReady, linearStatesFor } from '../../lib/linear.js';
import { githubReady, createGhIssue, wishStateOf } from '../../lib/github.js';
import { pushProgress } from '../../lib/wish-sync.js';
import { normalize, Wish, Garden } from '../../games/garden/src/sim.js';
import { issueFor, type BugInfo } from '../../games/garden/src/feedback.js';

const CHECK_EVERY = 3 * 60_000;

async function member(req: Request, code: string) {
  const { id, secret } = readPlayer(req);
  const sql = gameDb('garden');
  await checkPlayer(sql, id, secret, true);
  const { g } = await load(sql, code);
  if (!g.members.some((m) => m.id === id)) throw new HttpError(403, '你还不是这个花园的成员');
  normalize(g, Date.now());
  return { id, sql, g };
}
const reply = (g: Garden) => json({ wishes: g.wishes, linked: githubReady() || linearReady() });
const final = (w: Wish) => w.stateType === 'completed' || w.stateType === 'canceled';

/** Push Linear progress onto one GitHub issue and read back its state. */
async function syncGithub(w: Wish, linked: string[] | undefined): Promise<Partial<Wish>> {
  const issue = await pushProgress(Number(w.issueId), linked);
  return { ...wishStateOf(issue), url: issue.html_url };
}

export async function GET(req: Request) {
  try {
    const code = normCode(new URL(req.url).searchParams.get('code'));
    const { sql, g } = await member(req, code);
    const now = Date.now();
    const stale = g.wishes.filter((w) => now - w.checkedAt > CHECK_EVERY && !final(w));
    const gh = stale.filter((w) => w.source === 'github');
    const lin = stale.filter((w) => w.source !== 'github');
    const changes = new Map<string, Partial<Wish>>();
    if (gh.length && githubReady()) {
      let links = new Map<string, string[]>();
      try { links = await linearStatesFor(gh.map((w) => w.url)); } catch { /* Linear down: still read GitHub */ }
      for (const w of gh) {
        try { changes.set(w.id, await syncGithub(w, links.get(w.url))); } catch { /* try again next time */ }
      }
    }
    if (lin.length && linearReady()) {
      try {
        const found = await issuesByIds(lin.map((w) => w.issueId));
        for (const i of found) {
          const w = lin.find((x) => x.issueId === i.id);
          if (w) changes.set(w.id, { state: i.state.name, stateType: i.state.type, identifier: i.identifier, url: i.url });
        }
      } catch { /* ignore */ }
    }
    if (!changes.size) return reply(g);
    const { g: g2 } = await update(sql, code, (x, now) => {
      normalize(x, now);
      for (const w of x.wishes) { const c = changes.get(w.id); if (c) Object.assign(w, c, { checkedAt: now }); }
    });
    return reply(g2);
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  try {
    const text = await req.text();
    if (text.length > 8000) throw new HttpError(413, '写得太长啦');
    let body: { code?: string; title?: string; body?: string; kind?: string; info?: BugInfo };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
    const code = normCode(body.code);
    const { id, sql, g } = await member(req, code);
    const title = String(body.title ?? '').trim().slice(0, 80);
    const detail = String(body.body ?? '').trim().slice(0, 2000);
    const kind = body.kind === 'bug' ? 'bug' : 'wish';
    if (!title) throw new HttpError(400, kind === 'bug' ? '写一下遇到了什么问题' : '写一下想要什么功能');
    const now = Date.now();
    const nick = g.members.find((m) => m.id === id)?.nick ?? '玩家';
    const footer = `来自 Duet Garden 游戏内许愿板 · 花园「${g.name}」· ${nick} 提交`;
    const post = issueFor(kind, title, detail, footer, typeof body.info === 'object' && body.info ? body.info : {});
    let wish: Wish;
    if (githubReady()) {
      const issue = await createGhIssue(post.title, post.body, post.labels);
      wish = {
        id: `gh${issue.number}`, title, body: detail, by: id, at: now, issueId: String(issue.number), identifier: `#${issue.number}`,
        url: issue.html_url, ...wishStateOf(issue), checkedAt: now, source: 'github', ...(kind === 'bug' ? { kind } : {}),
      };
    } else {
      const issue = await createIssue(post.title, post.body);
      wish = {
        id: issue.id.slice(0, 12), title, body: detail, by: id, at: now, issueId: issue.id, identifier: issue.identifier,
        url: issue.url, state: issue.state.name, stateType: issue.state.type, checkedAt: now, ...(kind === 'bug' ? { kind } : {}),
      };
    }
    const { g: g2 } = await update(sql, code, (x, now) => {
      normalize(x, now);
      x.wishes.push(wish);
      if (x.wishes.length > 500) x.wishes.splice(0, x.wishes.length - 500);
      if (kind === 'wish') x.log.push({ by: id, kind: 'wish', at: now }); // a bug report isn't news for the partner
    });
    return reply(g2);
  } catch (e) { return fail(e); }
}
