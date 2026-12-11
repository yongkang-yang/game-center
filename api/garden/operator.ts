// Read-only operator access to any garden, for support and bug checks. Every opened garden is recorded in two
// places: the garden itself (so both members are told, with the stated reason) and the
// garden_operator_access table (an audit trail the operator cannot edit from here).
//   GET /api/garden/operator?list=1                      -> { gardens: [{ code, name, members, updatedAt }] }
//   GET /api/garden/operator?code=XXXXXX&reason=...      -> { garden, now, viewAs }
//   POST /api/garden/operator { op: 'createTest', name, nick } (+ player headers) -> { code }
//        a test garden owned by the calling player, flagged `test`
//   POST /api/garden/operator { op: 'cheat', code, cheat }  -> { message } (test gardens only)
//   POST /api/garden/operator { op: 'deleteTest', code }    -> { ok } (creator only)
// Auth: header x-operator-token must equal GARDEN_OPERATOR_TOKEN (at least 24 characters). Without the
// variable the endpoint does not exist (404). Nothing the operator does in the page is ever written back.
import { gameDb, json, fail, HttpError, readPlayer, checkPlayer } from '../../lib/game-db.js';
import { tokensMatch } from '../../lib/api-auth.js';
import { update, normCode, unavailableGardenCode } from '../../lib/garden-store.js';
import { applyAll, normalize, recordOperatorView, newGarden, GardenError } from '../../games/garden/src/sim.js';
import { validateTestCheat } from '../../games/garden/src/test-garden.js';
import { inspectTestLedger, runTestCheat } from '../../lib/garden-test-tools.js';
import type { Sql } from '../../lib/garden-store.js';
import { gardenClientView, requireSupportedGardenSite } from '../../lib/garden-site-compatibility.js';

const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b & 31]).join('');

function authorize(req: Request) {
  const expected = process.env.GARDEN_OPERATOR_TOKEN ?? '';
  if (expected.length < 24) throw new HttpError(404, 'Not found');
  const given = req.headers.get('x-operator-token') ?? '';
  if (!tokensMatch(given, expected)) throw new HttpError(401, '运营口令不对');
}

export async function GET(req: Request) {
  try {
    authorize(req);
    const sql = gameDb('garden');
    const url = new URL(req.url);
    if (url.searchParams.has('list')) {
      // Listing shows only what is needed to pick a garden: no nicknames, notes or messages.
      const playerId = req.headers.get('x-player-id') ?? '';
      const rows = await sql`SELECT code, state->>'name' AS name, jsonb_array_length(state->'members') AS members,
          state->'test' = 'true'::jsonb AS test, state#>>'{members,0,id}' = ${playerId} AS owned, updated_at
        FROM gardens WHERE state->'deletedTest' IS DISTINCT FROM 'true'::jsonb ORDER BY updated_at DESC LIMIT 200`;
      return json({ gardens: rows.map((r) => ({ code: r.code, name: r.name, members: r.members,
        test: !!r.test, canDelete: !!r.test && !!r.owned, updatedAt: new Date(r.updated_at).getTime() })) });
    }
    const code = normCode(url.searchParams.get('code'));
    const reason = String(url.searchParams.get('reason') ?? '').trim();
    if ([...reason].length < 2 || [...reason].length > 80) throw new HttpError(400, '请写明查看原因（2-80 字），玩家会看到这条原因');
    const at = Date.now(), id = crypto.randomUUID();
    const supportedSites = req.headers.get('x-garden-sites');
    // Tell the members first (404 for an unknown code): the visit goes into the garden itself, the only
    // change this endpoint makes to a garden. Then the audit row, before any garden content is returned.
    const { g } = await update(sql, code, (x, now) => {
      requireSupportedGardenSite(x, supportedSites, at);
      normalize(x, now);
      recordOperatorView(x, id, now, reason);
    });
    await sql`CREATE TABLE IF NOT EXISTS garden_operator_access (id uuid PRIMARY KEY, code text NOT NULL, reason text NOT NULL, at timestamptz NOT NULL DEFAULT now())`;
    await sql`INSERT INTO garden_operator_access (id, code, reason) VALUES (${id}, ${code}, ${reason})`;
    const viewAs = g.members[0]?.id;
    if (!viewAs) throw new HttpError(404, '这个花园还没有成员');
    applyAll(g, [], viewAs, at); // settle to now in memory only
    return json({ garden: gardenClientView(g, viewAs, supportedSites, at), now: at, viewAs });
  } catch (e) { return fail(e); }
}

export async function operatorPOST(req: Request, database: () => Sql) {
  try {
    authorize(req);
    const text = await req.text();
    if (text.length > 4000) throw new HttpError(413, '请求太大');
    let body: { op?: string; code?: string; name?: string; nick?: string; cheat?: unknown };
    try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, '请求格式不对');
    if (body.op === 'cheat') validateTestCheat(body.cheat);
    if (!['createTest', 'cheat', 'inspectTest', 'deleteTest'].includes(body.op ?? '')) throw new HttpError(400, '未知操作');
    if (body.op === 'deleteTest') {
      if (typeof body.code !== 'string' || !/^[0-9A-Z]{6}$/.test(body.code)) {
        throw new HttpError(400, '测试花园配对码无效');
      }
      const { id, secret } = readPlayer(req);
      const sql = database();
      if (!await checkPlayer(sql, id, secret, false, req)) throw new HttpError(401, '缺少有效的玩家凭证');
      // Remove the playable state and reserve its code while retaining the economy archive's foreign key.
      // Increment the version so in-flight gameplay writes cannot restore the removed state.
      const rows = await sql`UPDATE gardens SET state = '{"deletedTest":true}'::jsonb,
          version = version + 1, updated_at = now()
        WHERE code = ${body.code} AND state->'test' = 'true'::jsonb AND state#>>'{members,0,id}' = ${id}
        RETURNING code`;
      if (!rows.length) throw unavailableGardenCode();
      return json({ ok: true });
    }
    const sql = database();
    if (body.op === 'createTest') {
      // The operator's own player identity owns the test garden, so it is played like any other garden.
      const { id, secret } = readPlayer(req);
      await checkPlayer(sql, id, secret, true);
      const now = Date.now();
      const g = newGarden(String(body.name ?? '').trim() || '测试花园', { id, nick: String(body.nick ?? '').trim() || '测试' }, now);
      g.test = true;
      for (let k = 0; k < 5; k++) {
        const code = newCode();
        const rows = await sql`INSERT INTO gardens (code, state, version) VALUES (${code}, ${JSON.stringify(g)}::jsonb, 1) ON CONFLICT (code) DO NOTHING RETURNING code`;
        if (rows.length) return json({ code });
      }
      throw new HttpError(500, '生成配对码失败，请再试一次');
    }
    if (body.op === 'cheat') {
      const code = normCode(body.code);
      let message = '';
      await update(sql, code, (g, now) => { message = runTestCheat(g, body.cheat, now); });
      return json({ message });
    }
    if (body.op === 'inspectTest') return json(await inspectTestLedger(sql, normCode(body.code)));
    throw new HttpError(400, '未知操作');
  } catch (e) { return fail(e instanceof GardenError ? new HttpError(400, e.message) : e); }
}

export const POST = (req: Request) => operatorPOST(req, () => gameDb('garden'));
