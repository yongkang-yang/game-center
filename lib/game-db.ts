// Each game has its own Neon database. The connection string lives in <SLUG>_DATABASE_URL,
// so one game's API can never touch another game's tables.
import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { neonIdentityStore, type DeviceLookup, type IdentityStore } from './identity-store.js';

const cache = new Map<string, NeonQueryFunction<false, false>>();

export function gameDb(slug: string) {
  const key = `${slug.toUpperCase()}_DATABASE_URL`;
  const url = process.env[key];
  if (!url) throw new HttpError(503, `云存档还没配置（缺少 ${key}）`);
  let sql = cache.get(key);
  if (!sql) { sql = neon(url); cache.set(key, sql); }
  return sql;
}

/**
 * The shared identity database (players and their devices, across all games), or null when
 * IDENTITY_DATABASE_URL is unset: then every game checks players against its own table as before.
 */
export function identityDb() {
  const url = process.env.IDENTITY_DATABASE_URL;
  if (!url) return null;
  let sql = cache.get('IDENTITY_DATABASE_URL');
  if (!sql) { sql = neon(url); cache.set('IDENTITY_DATABASE_URL', sql); }
  return sql;
}

let storeOverride: IdentityStore | null | undefined;
let neonStore: { sql: NeonQueryFunction<false, false>; store: IdentityStore } | null = null;
/** Tests only: replace the identity store (null = disabled, undefined = back to IDENTITY_DATABASE_URL). */
export function setIdentityStoreForTests(store: IdentityStore | null | undefined) { storeOverride = store; }
export function identityStore(): IdentityStore | null {
  if (storeOverride !== undefined) return storeOverride;
  const sql = identityDb();
  if (!sql) return null;
  if (neonStore?.sql !== sql) neonStore = { sql, store: neonIdentityStore(sql) };
  return neonStore.store;
}

export class HttpError extends Error {
  /** `code` is a stable machine-readable reason clients may branch on (e.g. 'device_inactive'). */
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-build': process.env.VERCEL_GIT_COMMIT_SHA || 'dev' } });

export function fail(e: unknown) {
  if (e instanceof HttpError) return json(e.code ? { error: e.message, code: e.code } : { error: e.message }, e.status);
  console.error(e);
  return json({ error: '服务器出错了，请稍后再试' }, 500);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Anonymous player identity: a random id plus a secret only the player's browser knows. */
export function readPlayer(req: Request) {
  const id = req.headers.get('x-player-id') ?? '';
  const secret = req.headers.get('x-player-secret') ?? '';
  if (!UUID.test(id) || secret.length < 32 || secret.length > 128) throw new HttpError(401, '缺少有效的玩家凭证');
  return { id, secret };
}

export async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const DEVICE_INACTIVE = 'device_inactive';
const TOUCH_EVERY = 5 * 60_000;

/**
 * Checks a lookup result: the secret must belong to a live device of the player, and unless
 * `allowInactive`, that device must be the player's active one (only one device plays at a time).
 */
export async function requireDevice(store: IdentityStore, found: DeviceLookup, allowInactive = false) {
  const device = found.device;
  if (!found.playerExists || !device) throw new HttpError(401, '同步码不匹配');
  const active = found.activeDeviceId === device.id;
  if (!active && !allowInactive) throw new HttpError(409, '已在其他设备上登录', DEVICE_INACTIVE);
  if (Date.now() - device.lastSeenAt > TOUCH_EVERY) await store.touch(device.id);
  return { deviceId: device.id, active };
}

type GameSql = NeonQueryFunction<false, false>;
async function legacyHash(sql: GameSql, id: string) {
  const rows = await sql`SELECT secret_hash FROM players WHERE id = ${id}`;
  return rows.length ? String(rows[0].secret_hash) : null;
}
const insertLegacy = (sql: GameSql, id: string, hash: string) =>
  sql`INSERT INTO players (id, secret_hash) VALUES (${id}, ${hash}) ON CONFLICT (id) DO NOTHING`;

/**
 * Returns true if the player exists with this secret, false if unknown; throws 401 on a wrong secret.
 * With the identity database configured, the secret is a device credential instead: a device that is not
 * the player's active one gets 409 `device_inactive`. Players not yet in the identity database are
 * migrated lazily from this game's own players table. This game's players row is still kept, because
 * game tables reference it.
 */
export async function checkPlayer(sql: GameSql, id: string, secret: string, register: boolean) {
  const hash = await sha256(secret);
  const store = identityStore();
  if (!store) {
    const legacy = await legacyHash(sql, id);
    if (legacy !== null) {
      if (legacy !== hash) throw new HttpError(401, '同步码不匹配');
      return true;
    }
    if (!register) return false;
    await insertLegacy(sql, id, hash);
    return true;
  }

  let found = await store.lookup(id, hash);
  if (!found.playerExists) {
    // Not in the identity database yet: this game's own row decides (never consulted once the player exists).
    const legacy = await legacyHash(sql, id);
    if (legacy !== null && legacy !== hash) throw new HttpError(401, '同步码不匹配');
    if (legacy === null && !register) return false;
    const created = await store.createPlayer(id, crypto.randomUUID(), hash, legacy === null ? 'first' : 'legacy');
    if (created) {
      if (legacy === null) await insertLegacy(sql, id, hash);
      return true;
    }
    found = await store.lookup(id, hash); // a concurrent first request created the player
    await requireDevice(store, found);
    if (register && legacy === null) await insertLegacy(sql, id, hash);
    return true;
  }
  await requireDevice(store, found);
  // A device paired from another game may never have played this one: give it the row game tables expect.
  if (register && (await legacyHash(sql, id)) === null) await insertLegacy(sql, id, hash);
  return true;
}
