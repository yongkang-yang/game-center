// Duet Garden API. One row per garden; both members' actions are applied here with the shared rules,
// using optimistic concurrency (version column) so two people acting at once never overwrite each other.
//   GET  /api/garden?code=XXXXXX           -> { garden, now }
//   GET  /api/garden?mine=1                -> { gardens: [{ code, name }] }  (gardens this player belongs to,
//        newest first, test gardens last; used after signing in on a new device with a pairing code)
//   POST /api/garden { op: 'create', name, nick }       -> { code, garden, now }
//   POST /api/garden { op: 'join', code, nick }         -> { code, garden, now }
//   POST /api/garden { op: 'act', code, actions: [] }   -> { garden, now, observations }
import { applyStoryRequest } from '../../lib/garden-stories.js';
import type { Observation } from '../../games/garden/src/stories.js';
import { gameDb, json, fail, readPlayer, checkPlayer, HttpError } from '../../lib/game-db.js';
import { load, update, normCode, requireGardenMember, unavailableGardenCode, asGardenMiss, withJoinAttempt, type Sql } from '../../lib/garden-store.js';
import { ipRateBucket, reserveRateLimit } from '../../lib/api-rate-limits.js';
import { Garden, Action, applyAll, newGarden, join, normalize, GardenError, validGarden } from '../../games/garden/src/sim.js';
import { freshGardenWeather, commitGardenWeather } from '../../lib/garden-weather.js';
import { gardenClientView, requireSupportedGardenSite } from '../../lib/garden-site-compatibility.js';

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b & 31]).join('');

/** True when settling to now changed anything that must be persisted (not just clock-only fuel/navigation). */
function economicChange(before: Garden, after: Garden) {
  const strip = (g: Garden) => JSON.stringify({ warehouse: g.warehouse, freight: g.freight, industry: g.industry, railway: g.railway,
    petals: g.petals, expansion: g.expansion, lighthouse: g.lighthouse && { ...g.lighthouse, fuel: 0, settledAt: 0, burned: 0, navigation: [] } });
  return strip(before) !== strip(after);
}

export async function gardenGET(req: Request, database: () => Sql) {
  try {
    const { id, secret } = readPlayer(req);
    const sql = database();
    await checkPlayer(sql, id, secret, true, req);
    const params = new URL(req.url).searchParams;
    if (params.has('mine')) {
      const regularOnly = params.has('regular');
      const rows = await sql`SELECT code, state->>'name' AS name FROM gardens
        WHERE state->'members' @> ${JSON.stringify([{ id }])}::jsonb
          AND (NOT ${regularOnly}::boolean OR state->'test' IS DISTINCT FROM 'true'::jsonb)
        ORDER BY COALESCE((state->>'test') = 'true', false), updated_at DESC LIMIT 5`;
      return json({ gardens: rows.map((r) => ({ code: String(r.code), name: String(r.name ?? '') })) });
    }
    const code = normCode(params.get('code'));
    const g = await asGardenMiss(async () => {
      const { g } = await load(sql, code);
      requireGardenMember(g, id);
      return g;
    });
    const supportedSites = req.headers.get('x-garden-sites');
    const at = Date.now() + (g.testSkew ?? 0); // only operator test gardens carry a skew
    normalize(g, at);
    // Settlement is deterministic from the stored row and the clock, so a read only needs to write
    // when weather arrived or an economic event (arrival, departure, accident, unload) became due.
    // Clock-only fields (fuel level, navigation history) are recomputed on every read. Writing on
    // every 20 s poll would bump the row version and make real actions lose CAS races.
    const probe = structuredClone(g);
    applyAll(probe, [], id, at);
    requireSupportedGardenSite(probe, supportedSites);
    const w = await freshGardenWeather(g, at);
    if (!w && !economicChange(g, probe)) return json({ garden: gardenClientView(probe, id, supportedSites, at), now: at });
    const { g: current, now } = await update(sql, code, (x, now) => {
      applyAll(x, [], id, now);
      requireSupportedGardenSite(x, supportedSites);
      commitGardenWeather(x, w, now);
    });
    return json({ garden: gardenClientView(current, id, supportedSites, now), now });
  } catch (e) { return fail(e instanceof GardenError ? new HttpError(403, e.message) : e); }
}

export async function gardenPOST(req: Request, database: () => Sql) {
  try {
    const { id, secret } = readPlayer(req);
    const text = await req.text();
    if (text.length > 20_000) throw new HttpError(413, '请求太大');
    let body: { op?: string; code?: string; name?: string; nick?: string; tz?: number; actions?: Action[]; requestId?: string };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
    const sql = database();
    await checkPlayer(sql, id, secret, true, req);
    const nick = String(body.nick ?? '').trim();
    const supportedSites = req.headers.get('x-garden-sites');

    if (body.op === 'create') {
      const now = Date.now();
      const tz = Math.max(-840, Math.min(840, Math.round(Number(body.tz) || 0)));
      const g = newGarden(String(body.name ?? ''), { id, nick }, now, tz);
      if (!await reserveRateLimit(sql, ipRateBucket('gardenCreation', req))) {
        throw new HttpError(429, '创建花园太频繁了，请过一会儿再试');
      }
      for (let k = 0; k < 5; k++) {
        const code = newCode();
        const rows = await sql`INSERT INTO gardens (code, state, version) VALUES (${code}, ${JSON.stringify(g)}::jsonb, 1)
          ON CONFLICT (code) DO NOTHING RETURNING code`;
        if (rows.length) return json({ code, garden: gardenClientView(g, id, supportedSites, now), now });
      }
      throw new HttpError(500, '生成配对码失败，请再试一次');
    }

    const code = normCode(body.code);
    if (body.op === 'join') {
      const { g, now } = await withJoinAttempt(sql, req, () => update(sql, code, (g, now) => {
        normalize(g, now);
        if (g.members.length >= 2 && !g.members.some((m) => m.id === id)) throw unavailableGardenCode();
        join(g, { id, nick }, now);
        requireSupportedGardenSite(g, supportedSites);
      }));
      return json({ code, garden: gardenClientView(g, id, supportedSites, now), now });
    }
    if (body.op === 'act') {
      const actions = Array.isArray(body.actions) ? body.actions.slice(0, 40) : [];
      let observations: Observation[] = [];
      const { g, now } = await asGardenMiss(() => update(sql, code, (g, now) => {
        if (!validGarden(g)) throw new HttpError(500, '花园数据损坏');
        requireGardenMember(g, id);
        requireSupportedGardenSite(g, supportedSites, now);
        observations = applyStoryRequest(g, actions, id, String(body.requestId ?? ''), now);
        requireSupportedGardenSite(g, supportedSites);
      }));
      return json({ garden: gardenClientView(g, id, supportedSites, now), now, observations });
    }
    throw new HttpError(400, '未知操作');
  } catch (e) { return fail(e instanceof GardenError ? new HttpError(403, e.message) : e); }
}

export const GET = (req: Request) => gardenGET(req, () => gameDb('garden'));
export const POST = (req: Request) => gardenPOST(req, () => gameDb('garden'));
