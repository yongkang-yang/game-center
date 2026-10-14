// The garden's wish board, mirrored into Linear (project Duet Garden).
//   GET  /api/garden/wishes?code=XXXXXX            -> { wishes, linked }   (refreshes states from Linear every few minutes)
//   POST /api/garden/wishes { code, title, body }  -> { wishes, linked }   (creates a Linear issue)
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { load, update, normCode } from '../../lib/garden-store.js';
import { createIssue, issuesByIds, linearReady } from '../../lib/linear.js';
import { normalize, Wish, Garden } from '../../games/garden/src/sim.js';

const CHECK_EVERY = 3 * 60_000;
const PER_DAY = 5;

async function member(req: Request, code: string) {
  const { id, secret } = readPlayer(req);
  const sql = gameDb('garden');
  await checkPlayer(sql, id, secret, true);
  const { g } = await load(sql, code);
  if (!g.members.some((m) => m.id === id)) throw new HttpError(403, '你还不是这个花园的成员');
  normalize(g, Date.now());
  return { id, sql, g };
}
const reply = (g: Garden) => json({ wishes: g.wishes, linked: linearReady() });

export async function GET(req: Request) {
  try {
    const code = normCode(new URL(req.url).searchParams.get('code'));
    const { sql, g } = await member(req, code);
    const now = Date.now();
    const stale = g.wishes.filter((w) => now - w.checkedAt > CHECK_EVERY && w.stateType !== 'completed' && w.stateType !== 'canceled');
    if (!stale.length || !linearReady()) return reply(g);
    let found;
    try { found = await issuesByIds(stale.map((w) => w.issueId)); } catch { return reply(g); }
    const byId = new Map(found.map((i) => [i.id, i]));
    const { g: g2 } = await update(sql, code, (x, now) => {
      normalize(x, now);
      for (const w of x.wishes) {
        const i = byId.get(w.issueId);
        if (!i) continue;
        w.state = i.state.name; w.stateType = i.state.type; w.identifier = i.identifier; w.url = i.url; w.checkedAt = now;
      }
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
    if (g.wishes.filter((w) => now - w.at < 24 * 3600_000).length >= PER_DAY) throw new HttpError(429, `一天最多许 ${PER_DAY} 个愿望`);
    const nick = g.members.find((m) => m.id === id)?.nick ?? '玩家';
    const issue = await createIssue(title, [
      detail || '（没有补充说明）', '', '---',
      `来自 Duet Garden 游戏内许愿板 · 花园「${g.name}」· ${nick} 提交`,
    ].join('\n'));
    const wish: Wish = {
      id: issue.id.slice(0, 12), title, body: detail, by: id, at: now, issueId: issue.id, identifier: issue.identifier,
      url: issue.url, state: issue.state.name, stateType: issue.state.type, checkedAt: now,
    };
    const { g: g2 } = await update(sql, code, (x, now) => {
      normalize(x, now);
      x.wishes.push(wish);
      if (x.wishes.length > 100) x.wishes.splice(0, x.wishes.length - 100);
      x.log.push({ by: id, kind: 'wish', at: now });
    });
    return reply(g2);
  } catch (e) { return fail(e); }
}
