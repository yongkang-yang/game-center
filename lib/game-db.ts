// Each game has its own Neon database. The connection string lives in <SLUG>_DATABASE_URL,
// so one game's API can never touch another game's tables.
import { neon, NeonQueryFunction } from '@neondatabase/serverless';

const cache = new Map<string, NeonQueryFunction<false, false>>();

export function gameDb(slug: string) {
  const key = `${slug.toUpperCase()}_DATABASE_URL`;
  const url = process.env[key];
  if (!url) throw new HttpError(503, `云存档还没配置（缺少 ${key}）`);
  let sql = cache.get(key);
  if (!sql) { sql = neon(url); cache.set(key, sql); }
  return sql;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-build': process.env.VERCEL_GIT_COMMIT_SHA || 'dev' } });

export function fail(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, e.status);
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

/** Returns true if the player exists with this secret, false if unknown; throws 401 on a wrong secret. */
export async function checkPlayer(sql: NeonQueryFunction<false, false>, id: string, secret: string, register: boolean) {
  const hash = await sha256(secret);
  const rows = await sql`SELECT secret_hash FROM players WHERE id = ${id}`;
  if (rows.length) {
    if (rows[0].secret_hash !== hash) throw new HttpError(401, '同步码不匹配');
    return true;
  }
  if (!register) return false;
  await sql`INSERT INTO players (id, secret_hash) VALUES (${id}, ${hash}) ON CONFLICT (id) DO NOTHING`;
  return true;
}
