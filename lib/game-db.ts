// Each game has its own Neon database. The connection string lives in <SLUG>_DATABASE_URL,
// so one game's API can never touch another game's tables.
import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { neonIdentityStore, type DeviceLookup, type IdentityStore } from './identity-store.js';
import { ipRateBucket, reserveRateLimit } from './api-rate-limits.js';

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
  // only the playing device counts as seen: an idle tab polling status must not keep a stale device alive
  if (active && Date.now() - device.lastSeenAt > TOUCH_EVERY) await store.touch(device.id);
  return { deviceId: device.id, active };
}

type GameSql = NeonQueryFunction<false, false>;
async function legacyHash(sql: GameSql, id: string) {
  const rows = await sql`SELECT secret_hash FROM players WHERE id = ${id}`;
  return rows.length ? String(rows[0].secret_hash) : null;
}
/** Every game database holding a players table; a player not yet migrated may exist in any of them. */
export const GAME_SLUGS = ['garden', 'shapeline', 'woodslide'] as const;
let legacyDbsOverride: GameSql[] | undefined;
/** Tests only: the game databases consulted for legacy credentials (undefined = configured env vars). */
export function setLegacyDbsForTests(dbs: GameSql[] | undefined) { legacyDbsOverride = dbs; }
function legacyDbs(current: GameSql) {
  const dbs = legacyDbsOverride ?? GAME_SLUGS.flatMap((slug) => {
    try { return [gameDb(slug)]; } catch { return []; } // a game without a configured database has no players
  });
  return dbs.includes(current) ? dbs : [current, ...dbs];
}
/**
 * The legacy secret hashes stored for this player across all game databases. Migration must look at every
 * game, not only the one being called: otherwise anyone who knows a player's id (garden members see each
 * other's) could register it first through a game that player never played, and take the account over.
 */
async function legacyHashes(current: GameSql, id: string) {
  const all = await Promise.all(legacyDbs(current).map((db) => legacyHash(db, id)));
  return all.filter((h): h is string => h !== null);
}
const insertLegacy = (sql: GameSql, id: string, hash: string) =>
  sql`INSERT INTO players (id, secret_hash) VALUES (${id}, ${hash}) ON CONFLICT (id) DO NOTHING`;

/**
 * Returns true if the player exists with this secret, false if unknown; throws 401 on a wrong secret.
 * With the identity database configured, the secret is a device credential instead: a device that is not
 * the player's active one gets 409 `device_inactive`. Players not yet in the identity database are
 * migrated lazily from the legacy players tables of all games. This game's players row is still kept, because
 * game tables reference it.
 */
export async function checkPlayer(sql: GameSql, id: string, secret: string, register: boolean, req?: Request) {
  // Public callers supply the request; operator and local tooling already have their own access checks.
  async function limitRegistration(db: GameSql) {
    if (req && !await reserveRateLimit(db, ipRateBucket('playerRegistration', req))) {
      throw new HttpError(429, '注册次数太多了，请过一会儿再试');
    }
  }
  const hash = await sha256(secret);
  const store = identityStore();
  if (!store) {
    const legacy = await legacyHash(sql, id);
    if (legacy !== null) {
      if (legacy !== hash) throw new HttpError(401, '同步码不匹配');
      return true;
    }
    if (!register) return false;
    await limitRegistration(sql);
    await insertLegacy(sql, id, hash);
    // A concurrent first request may have registered this id with a different secret.
    if (req && await legacyHash(sql, id) !== hash) throw new HttpError(401, '同步码不匹配');
    return true;
  }

  let found = await store.lookup(id, hash);
  if (!found.playerExists) {
    // Not in the identity database yet: the legacy rows in all games decide (never consulted once the player
    // exists). Any game's legacy secret is accepted, since an old reset may have left them different.
    const hashes = await legacyHashes(sql, id);
    if (hashes.length && !hashes.includes(hash)) throw new HttpError(401, '同步码不匹配');
    const legacy = hashes.length ? hash : null;
    if (legacy === null && !register) return false;
    if (legacy === null) await limitRegistration(identityDb() ?? sql);
    let created: boolean;
    try { created = await store.createPlayer(id, crypto.randomUUID(), hash, legacy === null ? 'first' : 'legacy'); }
    catch (e) {
      // this secret already belongs to another player's device (unique secret_hash): not this player's credential
      if ((e as { code?: string })?.code === '23505') throw new HttpError(401, '同步码不匹配');
      throw e;
    }
    if (created) {
      if (register && (await legacyHash(sql, id)) === null) await insertLegacy(sql, id, hash);
      return true;
    }
    found = await store.lookup(id, hash); // a concurrent first request created the player
    await requireDevice(store, found);
    if (register && (await legacyHash(sql, id)) === null) await insertLegacy(sql, id, hash);
    return true;
  }
  await requireDevice(store, found);
  // A device paired from another game may never have played this one: give it the row game tables expect.
  if (register && (await legacyHash(sql, id)) === null) await insertLegacy(sql, id, hash);
  return true;
}
