// Duet Garden API. One row per garden; both members' actions are applied here with the shared rules,
// using optimistic concurrency (version column) so two people acting at once never overwrite each other.
//   GET  /api/garden?code=XXXXXX           -> { garden, now }
//   POST /api/garden { op: 'create', name, nick }       -> { code, garden, now }
//   POST /api/garden { op: 'join', code, nick }         -> { code, garden, now }
//   POST /api/garden { op: 'act', code, actions: [] }   -> { garden, now }
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { Garden, Action, applyAll, newGarden, join, normalize, GardenError, validGarden } from '../../games/garden/src/sim.js';

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b & 31]).join('');
const normCode = (c: unknown) => String(c ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);

type Sql = ReturnType<typeof gameDb>;

async function load(sql: Sql, code: string) {
  const rows = await sql`SELECT state, version FROM gardens WHERE code = ${code}`;
  if (!rows.length) throw new HttpError(404, '找不到这个花园，检查一下配对码');
  return { g: rows[0].state as Garden, version: rows[0].version as number };
}

/** Read-modify-write with retries; `fn` mutates the garden. */
async function update(sql: Sql, code: string, fn: (g: Garden, now: number) => void) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { g, version } = await load(sql, code);
    const now = Date.now();
    try { fn(g, now); } catch (e) { if (e instanceof GardenError) throw new HttpError(400, e.message); throw e; }
    const rows = await sql`UPDATE gardens SET state = ${JSON.stringify(g)}::jsonb, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${version} RETURNING version`;
    if (rows.length) return { g, now };
  }
  throw new HttpError(409, '花园正忙，请再试一次');
}

export async function GET(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const sql = gameDb('garden');
    await checkPlayer(sql, id, secret, true);
    const code = normCode(new URL(req.url).searchParams.get('code'));
    const { g } = await load(sql, code);
    if (!g.members.some((m) => m.id === id)) throw new HttpError(403, '你还不是这个花园的成员');
    return json({ garden: g, now: Date.now() });
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const text = await req.text();
    if (text.length > 20_000) throw new HttpError(413, '请求太大');
    let body: { op?: string; code?: string; name?: string; nick?: string; tz?: number; actions?: Action[] };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
    const sql = gameDb('garden');
    await checkPlayer(sql, id, secret, true);
    const nick = String(body.nick ?? '').trim();

    if (body.op === 'create') {
      const now = Date.now();
      const tz = Math.max(-840, Math.min(840, Math.round(Number(body.tz) || 0)));
      const g = newGarden(String(body.name ?? ''), { id, nick }, now, tz);
      for (let k = 0; k < 5; k++) {
        const code = newCode();
        const rows = await sql`INSERT INTO gardens (code, state, version) VALUES (${code}, ${JSON.stringify(g)}::jsonb, 1)
          ON CONFLICT (code) DO NOTHING RETURNING code`;
        if (rows.length) return json({ code, garden: g, now });
      }
      throw new HttpError(500, '生成配对码失败，请再试一次');
    }

    const code = normCode(body.code);
    if (body.op === 'join') {
      const { g, now } = await update(sql, code, (g, now) => { normalize(g, now); join(g, { id, nick }, now); });
      return json({ code, garden: g, now });
    }
    if (body.op === 'act') {
      const actions = Array.isArray(body.actions) ? body.actions.slice(0, 40) : [];
      const { g, now } = await update(sql, code, (g, now) => {
        if (!validGarden(g)) throw new HttpError(500, '花园数据损坏');
        applyAll(g, actions, id, now);
      });
      return json({ garden: g, now });
    }
    throw new HttpError(400, '未知操作');
  } catch (e) { return fail(e); }
}
