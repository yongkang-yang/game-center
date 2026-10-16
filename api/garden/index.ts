// Duet Garden API. One row per garden; both members' actions are applied here with the shared rules,
// using optimistic concurrency (version column) so two people acting at once never overwrite each other.
//   GET  /api/garden?code=XXXXXX           -> { garden, now }
//   POST /api/garden { op: 'create', name, nick }       -> { code, garden, now }
//   POST /api/garden { op: 'join', code, nick }         -> { code, garden, now }
//   POST /api/garden { op: 'act', code, actions: [] }   -> { garden, now, observations }
import { applyStoryRequest } from '../../lib/garden-stories.js';
import type { Observation } from '../../games/garden/src/stories.js';
import { memberView } from '../../games/garden/src/mysteries.js';
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { load, update, normCode } from '../../lib/garden-store.js';
import { Garden, Action, applyAll, newGarden, join, normalize, GardenError, validGarden, applyWeather, Weather } from '../../games/garden/src/sim.js';
import { weatherFrom } from '../../games/garden/src/weather.js';
import { buienradarFeed } from '../../lib/buienradar.js';

const WEATHER_TTL = 10 * 60_000;
const weatherStale = (g: Garden, now: number) => !!g.loc && (!g.weather || now - g.weather.at > WEATHER_TTL);
/** Current weather for the garden's place, or null (feed down / weather off). Never throws. */
async function freshWeather(g: Garden, now: number): Promise<Weather | null> {
  if (!weatherStale(g, now)) return null;
  try { const feed = await buienradarFeed(); return feed && g.loc ? weatherFrom(feed, g.loc.lat, g.loc.lon, now) : null; }
  catch { return null; }
}

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b & 31]).join('');

export async function GET(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const sql = gameDb('garden');
    await checkPlayer(sql, id, secret, true);
    const code = normCode(new URL(req.url).searchParams.get('code'));
    const { g } = await load(sql, code);
    if (!g.members.some((m) => m.id === id)) throw new HttpError(403, '你还不是这个花园的成员');
    normalize(g, Date.now());
    const w = await freshWeather(g, Date.now());
    if (w) {
      // weather changed: store it (and let rain water the garden) — a normal read-modify-write
      const { g: g2, now } = await update(sql, code, (x, now) => { applyAll(x, [], id, now); if (weatherStale(x, now)) applyWeather(x, { ...w, at: now }, now); });
      return json({ garden: memberView(g2, id), now });
    }
    return json({ garden: memberView(g, id), now: Date.now() });
  } catch (e) { return fail(e instanceof GardenError ? new HttpError(403, e.message) : e); }
}

export async function POST(req: Request) {
  try {
    const { id, secret } = readPlayer(req);
    const text = await req.text();
    if (text.length > 20_000) throw new HttpError(413, '请求太大');
    let body: { op?: string; code?: string; name?: string; nick?: string; tz?: number; actions?: Action[]; requestId?: string };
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
        if (rows.length) return json({ code, garden: memberView(g, id), now });
      }
      throw new HttpError(500, '生成配对码失败，请再试一次');
    }

    const code = normCode(body.code);
    if (body.op === 'join') {
      const { g, now } = await update(sql, code, (g, now) => { normalize(g, now); join(g, { id, nick }, now); });
      return json({ code, garden: memberView(g, id), now });
    }
    if (body.op === 'act') {
      const actions = Array.isArray(body.actions) ? body.actions.slice(0, 40) : [];
      let observations: Observation[] = [];
      const { g, now } = await update(sql, code, (g, now) => {
        if (!validGarden(g)) throw new HttpError(500, '花园数据损坏');
        observations = applyStoryRequest(g, actions, id, String(body.requestId ?? ''), now);
      });
      return json({ garden: memberView(g, id), now, observations });
    }
    throw new HttpError(400, '未知操作');
  } catch (e) { return fail(e instanceof GardenError ? new HttpError(403, e.message) : e); }
}
