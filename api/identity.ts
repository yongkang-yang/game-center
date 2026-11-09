// Cross-game identity: sign a new device into an existing player with a short pairing code, and keep only
// one device playing at a time. One function (Vercel Hobby allows 12); vercel.json rewrites the paths below
// to /api/identity?action=... and the handler also understands the original paths.
//   GET  /api/identity/status        (player headers, inactive allowed) -> { enabled, active }
//   POST /api/identity/pair/start    (player headers, active device)    -> { code: 'XXXX-XXXX', expiresAt, expiresIn }
//   POST /api/identity/pair/redeem   { code, secret } (no headers)      -> { playerId }
//   POST /api/identity/takeover      (player headers, inactive allowed) -> { ok: true }
// Requires IDENTITY_DATABASE_URL (db/identity.sql); without it, status says enabled: false and the rest 503.
// Codes and secrets are never logged; only their SHA-256 hashes are stored.
import { json, fail, readPlayer, sha256, HttpError, identityStore, requireDevice } from '../lib/game-db.js';
import type { IdentityStore } from '../lib/identity-store.js';
import {
  newPairCode, normalizePairCode, formatPairCode, clientIp,
  PAIR_LENGTH, PAIR_TTL_MS, PAIR_FAIL_WINDOW_MS,
} from '../lib/identity.js';

const SECRET = /^[0-9a-f]{48}$/;
const BAD_CODE = '配对码不对或已过期，请在原来的设备上重新生成';

function action(req: Request) {
  const url = new URL(req.url);
  const given = url.searchParams.get('action') ?? url.pathname.replace(/^\/api\/identity\/?/, '').replace(/\/$/, '');
  return given.replace('/', '-');
}

function requireStore() {
  const store = identityStore();
  if (!store) throw new HttpError(503, '配对登录还没有开启');
  return store;
}

/** The calling device of a player already known to the identity database. */
async function device(req: Request, store: IdentityStore, allowInactive: boolean) {
  const { id, secret } = readPlayer(req);
  const found = await store.lookup(id, await sha256(secret));
  if (!found.playerExists) throw new HttpError(401, '这台设备还没有登录记录，请先进入一次游戏');
  return { id, ...(await requireDevice(store, found, allowInactive)) };
}

export async function GET(req: Request) {
  try {
    if (action(req) !== 'status') throw new HttpError(404, 'Not found');
    const { id, secret } = readPlayer(req);
    const store = identityStore();
    if (!store) return json({ enabled: false, active: true });
    const found = await store.lookup(id, await sha256(secret));
    // Not migrated yet (first request of a game will do it): nothing can be blocking this device.
    if (!found.playerExists) return json({ enabled: true, active: true });
    const { active } = await requireDevice(store, found, true);
    return json({ enabled: true, active });
  } catch (e) { return fail(e); }
}

async function pairStart(req: Request) {
  const store = requireStore();
  const { id, deviceId } = await device(req, store, false);
  const expiresAt = Date.now() + PAIR_TTL_MS;
  for (let k = 0; k < 5; k++) {
    const code = newPairCode();
    if (await store.createPairCode(id, deviceId, await sha256(code), expiresAt)) return json({ code: formatPairCode(code), expiresAt, expiresIn: PAIR_TTL_MS });
    await device(req, store, false); // a concurrent takeover may have made this device inactive
  }
  throw new HttpError(500, '生成配对码失败，请再试一次');
}

async function pairRedeem(req: Request) {
  const store = requireStore();
  const text = await req.text();
  if (text.length > 1000) throw new HttpError(413, '请求太大');
  let body: { code?: unknown; secret?: unknown };
  try { body = JSON.parse(text); } catch { throw new HttpError(400, '请求格式不对'); }
  if (!body || typeof body !== 'object') throw new HttpError(400, '请求格式不对');
  const secret = String(body.secret ?? '');
  if (!SECRET.test(secret)) throw new HttpError(400, '请求格式不对');
  const key = await sha256(`pair-redeem:${clientIp(req)}`);
  const attemptId = crypto.randomUUID();
  if (!await store.beginPairAttempt(key, attemptId, Date.now() - PAIR_FAIL_WINDOW_MS)) {
    throw new HttpError(429, '尝试次数太多了，请过 15 分钟再试');
  }
  const code = normalizePairCode(body.code);
  let playerId: string | null = null;
  if (code.length === PAIR_LENGTH) {
    try { playerId = await store.redeemPairCode(await sha256(code), crypto.randomUUID(), await sha256(secret), 'paired'); }
    catch (e) {
      // a reused secret collides with an existing device (unique secret_hash): same answer as a bad code
      if ((e as { code?: string })?.code !== '23505') throw e;
    }
  }
  if (!playerId) {
    throw new HttpError(400, BAD_CODE);
  }
  // A cleanup outage must not turn a successfully consumed code into an apparent failed login.
  await store.clearPairAttempt(attemptId).catch(() => {});
  return json({ playerId });
}

async function takeover(req: Request) {
  const store = requireStore();
  const { id, deviceId } = await device(req, store, true);
  if (!await store.setActive(id, deviceId)) throw new HttpError(401, '同步码不匹配');
  return json({ ok: true });
}

export async function POST(req: Request) {
  try {
    const a = action(req);
    if (a === 'pair-start') return await pairStart(req);
    if (a === 'pair-redeem') return await pairRedeem(req);
    if (a === 'takeover') return await takeover(req);
    throw new HttpError(404, 'Not found');
  } catch (e) { return fail(e); }
}
