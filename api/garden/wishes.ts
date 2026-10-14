// The garden's wish board. Each wish is a GitHub issue (user-facing); the developer groups wishes into
// Linear issues by pasting the GitHub links into them. When such a Linear issue is scheduled or done, the
// next sync labels / comments on / closes the GitHub issues, and the board shows 收到了 · 计划中 · 做好了.
//   GET  /api/garden/wishes?code=XXXXXX            -> { wishes, linked }   (syncs states every few minutes)
//   POST /api/garden/wishes { code, title, body }  -> { wishes, linked }   (opens a GitHub issue)
// Older wishes were filed straight into Linear; those keep following their Linear issue.
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { load, update, normCode } from '../../lib/garden-store.js';
import { createIssue, issuesByIds, linearReady, linearStatesFor } from '../../lib/linear.js';
import { githubReady, createGhIssue, getGhIssue, commentGh, labelGh, closeGh, wishStateOf, GhIssue } from '../../lib/github.js';
import { normalize, Wish, Garden } from '../../games/garden/src/sim.js';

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

/** Push Linear progress onto one GitHub issue (once per step) and read back its state. */
async function syncGithub(w: Wish, linked: string[] | undefined): Promise<Partial<Wish>> {
  const n = Number(w.issueId);
  let issue: GhIssue = await getGhIssue(n);
  let pushed = w.pushed;
  if (linked?.length && issue.state === 'open') {
    const done = linked.every((t) => t === 'completed' || t === 'canceled') && linked.some((t) => t === 'completed');
    const planned = linked.some((t) => t === 'started' || t === 'unstarted' || t === 'completed');
    if (done && pushed !== 'done') {
      await commentGh(n, '这个愿望已经实现，上线啦 ✨ 去花园里看看吧。');
      issue = await closeGh(n, 'completed');
      pushed = 'done';
    } else if (planned && !pushed) {
      await labelGh(n, ['planned']);
      await commentGh(n, '这个愿望已经排进开发计划了 🌱');
      issue = await getGhIssue(n);
      pushed = 'planned';
    }
  }
  return { ...wishStateOf(issue), pushed, url: issue.html_url };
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
    let body: { code?: string; title?: string; body?: string };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
    const code = normCode(body.code);
    const { id, sql, g } = await member(req, code);
    const title = String(body.title ?? '').trim().slice(0, 80);
    const detail = String(body.body ?? '').trim().slice(0, 2000);
    if (!title) throw new HttpError(400, '写一下想要什么功能');
    const now = Date.now();
    const nick = g.members.find((m) => m.id === id)?.nick ?? '玩家';
    const footer = `来自 Duet Garden 游戏内许愿板 · 花园「${g.name}」· ${nick} 提交`;
    let wish: Wish;
    if (githubReady()) {
      const issue = await createGhIssue(title, [detail || '（没有补充说明）', '', '---', footer].join('\n'), ['wish', 'garden']);
      wish = {
        id: `gh${issue.number}`, title, body: detail, by: id, at: now, issueId: String(issue.number), identifier: `#${issue.number}`,
        url: issue.html_url, ...wishStateOf(issue), checkedAt: now, source: 'github',
      };
    } else {
      const issue = await createIssue(title, [detail || '（没有补充说明）', '', '---', footer].join('\n'));
      wish = {
        id: issue.id.slice(0, 12), title, body: detail, by: id, at: now, issueId: issue.id, identifier: issue.identifier,
        url: issue.url, state: issue.state.name, stateType: issue.state.type, checkedAt: now,
      };
    }
    const { g: g2 } = await update(sql, code, (x, now) => {
      normalize(x, now);
      x.wishes.push(wish);
      if (x.wishes.length > 500) x.wishes.splice(0, x.wishes.length - 500);
      x.log.push({ by: id, kind: 'wish', at: now });
    });
    return reply(g2);
  } catch (e) { return fail(e); }
}
