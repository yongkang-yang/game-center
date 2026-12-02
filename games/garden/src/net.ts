import { identityCall, IdentityError } from '../../../lib/identity-client';
// Talks to /api/garden as the game center's anonymous player (shared id + secret in localStorage).
import { applyAll, GardenError, type Garden, type Action, type Wish, type Weather } from './sim';
import { PARALLEL_SITE_CAPABILITY, PROJECTS } from './expansion';
import type { Station } from './weather';
import type { WishKind, BugInfo } from './feedback';

const PLAYER_KEY = 'gamecenter:player';
export interface Player { id: string; secret: string }

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function getPlayer(): Player {
  try {
    const s = localStorage.getItem(PLAYER_KEY);
    if (s) { const p = JSON.parse(s); if (p.id && p.secret) return p; }
  } catch { /* storage blocked */ }
  const p = { id: crypto.randomUUID(), secret: hex(crypto.getRandomValues(new Uint8Array(24))) };
  try {
    localStorage.setItem(PLAYER_KEY, JSON.stringify(p));
    // two tabs opened at once (e.g. a join link tapped twice) can race here: whoever wrote last wins,
    // and every tab must use that same identity
    const back = JSON.parse(localStorage.getItem(PLAYER_KEY) ?? 'null');
    if (back?.id && back?.secret) return back;
  } catch { /* storage blocked */ }
  return p;
}

declare const __BUILD__: string;
/** The commit this page was built from ('dev' locally). */
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const SITE_PROJECTS = [...PROJECTS.map(p => p.id), PARALLEL_SITE_CAPABILITY].join(',');
let staleSent = false;
/** The server runs a newer build than this page or requires support for a new construction site. */
function checkBuild(res: Response, code?: string) {
  if (staleSent) return;
  const server = res.headers.get('x-build');
  if (code !== 'refresh_required' && (!server || server === 'dev' || BUILD === 'dev' || server === BUILD)) return;
  staleSent = true;
  dispatchEvent(new CustomEvent('garden:stale'));
}

export class ApiError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }
let inactiveSent = false;
function deviceInactive(status: number, code?: string) {
  if (status !== 409 || code !== 'device_inactive' || inactiveSent) return;
  inactiveSent = true;
  dispatchEvent(new CustomEvent('garden:device-inactive'));
}
export const identityApi = {
  status: async () => {
    try { return await identityCall<{ enabled: boolean; active: boolean; revoked?: boolean }>('status', getPlayer()); }
    catch (e) {
      // 401 here means the identity database knows this player but not this device: it was removed
      if (!(e instanceof IdentityError) || e.status !== 401) throw e;
      return { enabled: true, active: false, revoked: true };
    }
  },
  start: async () => {
    try { return await identityCall<{ code: string; expiresAt: number; expiresIn: number }>('pair/start', getPlayer(), {}); }
    catch (e) { if (e instanceof IdentityError) deviceInactive(e.status, e.code); throw e; }
  },
  takeover: () => identityCall('takeover', getPlayer(), {}),
  redeem: async (code: string) => {
    // Check storage before consuming a single-use code. The replacement credential has the same size.
    try { localStorage.setItem(PLAYER_KEY, JSON.stringify(getPlayer())); }
    catch { throw new Error('浏览器无法保存登录信息，请允许本站使用本地存储后重试'); }
    const secret = hex(crypto.getRandomValues(new Uint8Array(24)));
    const { playerId } = await identityCall<{ playerId: string }>('pair/redeem', getPlayer(), { code, secret });
    // Persist before fetching a garden; the caller clears this browser's previous garden code.
    const player = { id: playerId, secret };
    localStorage.setItem(PLAYER_KEY, JSON.stringify(player));
    return player;
  },
};
export interface Reply { garden: Garden; now: number; code?: string; observations?: import('./stories').Observation[] }

async function call<T = Reply>(method: 'GET' | 'POST', body?: unknown, query = '', path = ''): Promise<T> {
  const p = getPlayer();
  let res: Response;
  try {
    res = await fetch('/api/garden' + path + query, {
      method, cache: 'no-store',
      headers: { 'x-player-id': p.id, 'x-player-secret': p.secret, 'content-type': 'application/json', 'x-garden-sites': SITE_PROJECTS },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, '连不上服务器，检查一下网络'); }
  const data = await res.json().catch(() => ({}));
  checkBuild(res, data.code);
  deviceInactive(res.status, data.code);
  if (!res.ok) throw new ApiError(res.status, data.error ?? `出错了（${res.status}）`, data.code);
  if (getPlayer().id !== p.id || getPlayer().secret !== p.secret) throw new ApiError(409, '玩家已切换，请重新加载花园');
  return data;
}

// ---------- operator view (?operator) ----------
// A support operator opens any garden read-only. The server records every visit in the garden (both members
// are told, with the reason) and in an audit table. In the page, the operator's actions run in a local copy
// only and are never sent: nothing they do is saved.
const OPERATOR_TOKEN_KEY = 'garden:operator-token';
export const operator = {
  active: typeof location !== 'undefined' && new URLSearchParams(location.search).has('operator'),
  /** The member the snapshot is seen as (the garden's first member); actions apply locally as them. */
  viewAs: '',
  code: '',
  sandbox: null as Garden | null,
};
function operatorToken() {
  let t = '';
  try { t = localStorage.getItem(OPERATOR_TOKEN_KEY) ?? ''; } catch { /* storage blocked */ }
  if (!t) { t = (prompt('运营口令') ?? '').trim(); try { if (t) localStorage.setItem(OPERATOR_TOKEN_KEY, t); } catch { /* ignore */ } }
  return t;
}
async function operatorCall<T>(query: string, body?: unknown): Promise<T> {
  let res: Response;
  const p = getPlayer();
  try {
    res = await fetch('/api/garden/operator' + query, {
      method: body ? 'POST' : 'GET', cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
      headers: { 'x-operator-token': operatorToken(), 'x-player-id': p.id, 'x-player-secret': p.secret, 'content-type': 'application/json', 'x-garden-sites': SITE_PROJECTS },
    });
  }
  catch { throw new ApiError(0, '连不上服务器，检查一下网络'); }
  const data = await res.json().catch(() => ({}));
  checkBuild(res, data.code);
  if (res.status === 401) { try { localStorage.removeItem(OPERATOR_TOKEN_KEY); } catch { /* ignore */ } }
  deviceInactive(res.status, data.code);
  if (!res.ok) throw new ApiError(res.status, data.error ?? `出错了（${res.status}）`, data.code);
  return data;
}
export interface OperatorListing { code: string; name: string; members: number; test?: boolean; canDelete?: boolean; updatedAt: number }
export const operatorApi = {
  list: () => operatorCall<{ gardens: OperatorListing[] }>('?list=1'),
  /** A new test garden owned by this browser's player; open it like any garden (no operator mode). */
  createTest: (name: string, nick: string) => operatorCall<{ code: string }>('', { op: 'createTest', name, nick }),
  deleteTest: (code: string) => operatorCall<{ ok: boolean }>('', { op: 'deleteTest', code }),
  /** Skip a limit in a test garden (refused for any other garden). */
  cheat: (code: string, cheat: import('./test-garden').TestCheat) => operatorCall<{ message: string }>('', { op: 'cheat', code, cheat }),
  inspectTest: (code: string) => operatorCall<{ balances: unknown[]; events: unknown[] }>('', { op: 'inspectTest', code }),
  /** Opens a garden (recorded and shown to its members) and keeps the snapshot as the local sandbox. */
  open: async (code: string, reason: string) => {
    const r = await operatorCall<Reply & { viewAs: string }>(`?code=${encodeURIComponent(code)}&reason=${encodeURIComponent(reason)}`);
    operator.viewAs = r.viewAs; operator.code = code; operator.sandbox = r.garden;
    return { ...r, code };
  },
};
const readOnly = () => Promise.reject(new ApiError(403, '运营只读查看中，不能这样做'));
/** The normal API, routed to the local sandbox while viewing as operator. */
const sandbox = {
  get: async (code: string): Promise<Reply> => {
    if (!operator.sandbox || code !== operator.code) throw new ApiError(404, '先从运营列表里打开一个花园');
    return { garden: structuredClone(operator.sandbox), now: Date.now() };
  },
  act: async (code: string, actions: Action[]): Promise<Reply> => {
    if (!operator.sandbox || code !== operator.code) throw new ApiError(404, '先从运营列表里打开一个花园');
    const copy = structuredClone(operator.sandbox);
    try { applyAll(copy, actions, operator.viewAs, Date.now()); }
    catch (e) { throw new ApiError(400, e instanceof GardenError ? e.message : '这个操作没有成功'); }
    operator.sandbox = copy;
    return { garden: structuredClone(copy), now: Date.now(), observations: [] };
  },
};

export const api = {
  mine: (regularOnly = false) => call<{ gardens: { code: string; name: string }[] }>(
    'GET', undefined, regularOnly ? '?mine=1&regular=1' : '?mine=1',
  ),
  get: (code: string) => operator.active ? sandbox.get(code) : call('GET', undefined, `?code=${encodeURIComponent(code)}`),
  create: (name: string, nick: string) => operator.active ? readOnly() : call('POST', { op: 'create', name, nick, tz: -new Date().getTimezoneOffset() }),
  join: (code: string, nick: string) => operator.active ? readOnly() : call('POST', { op: 'join', code, nick }),
  act: (code: string, actions: Action[]) => operator.active ? sandbox.act(code, actions) : call('POST', { op: 'act', code, actions, requestId: crypto.randomUUID() }),
  stations: () => call<{ stations: Station[] }>('GET', undefined, '', '/weather'),
  preview: (lat: number, lon: number) => call<{ weather: Weather | null }>('GET', undefined, `?lat=${lat}&lon=${lon}`, '/weather'),
  wishes: (code: string) => operator.active ? readOnly() as never : call<{ wishes: Wish[]; linked: boolean }>('GET', undefined, `?code=${encodeURIComponent(code)}`, '/wishes'),
  wish: (code: string, title: string, body: string, kind: WishKind = 'wish', info?: BugInfo) => operator.active ? readOnly() :
    call<{ wishes: Wish[]; linked: boolean }>('POST', { code, title, body, kind, info }, '', '/wishes'),
};
