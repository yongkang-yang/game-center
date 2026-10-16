// Talks to /api/garden as the game center's anonymous player (shared id + secret in localStorage).
import type { Garden, Action, Wish, Weather } from './sim';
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
let staleSent = false;
/** The server runs a newer build than this page: tell the page once (it offers a refresh). */
function checkBuild(res: Response) {
  const server = res.headers.get('x-build');
  if (staleSent || !server || server === 'dev' || BUILD === 'dev' || server === BUILD) return;
  staleSent = true;
  dispatchEvent(new CustomEvent('garden:stale'));
}

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export interface Reply { garden: Garden; now: number; code?: string; observations?: import('./stories').Observation[] }

async function call<T = Reply>(method: 'GET' | 'POST', body?: unknown, query = '', path = ''): Promise<T> {
  const p = getPlayer();
  let res: Response;
  try {
    res = await fetch('/api/garden' + path + query, {
      method, cache: 'no-store',
      headers: { 'x-player-id': p.id, 'x-player-secret': p.secret, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, '连不上服务器，检查一下网络'); }
  checkBuild(res);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? `出错了（${res.status}）`);
  if (getPlayer().id !== p.id || getPlayer().secret !== p.secret) throw new ApiError(409, '玩家已切换，请重新加载花园');
  return data;
}

export const api = {
  get: (code: string) => call('GET', undefined, `?code=${encodeURIComponent(code)}`),
  create: (name: string, nick: string) => call('POST', { op: 'create', name, nick, tz: -new Date().getTimezoneOffset() }),
  join: (code: string, nick: string) => call('POST', { op: 'join', code, nick }),
  act: (code: string, actions: Action[]) => call('POST', { op: 'act', code, actions, requestId: crypto.randomUUID() }),
  stations: () => call<{ stations: Station[] }>('GET', undefined, '', '/weather'),
  preview: (lat: number, lon: number) => call<{ weather: Weather | null }>('GET', undefined, `?lat=${lat}&lon=${lon}`, '/weather'),
  wishes: (code: string) => call<{ wishes: Wish[]; linked: boolean }>('GET', undefined, `?code=${encodeURIComponent(code)}`, '/wishes'),
  wish: (code: string, title: string, body: string, kind: WishKind = 'wish', info?: BugInfo) =>
    call<{ wishes: Wish[]; linked: boolean }>('POST', { code, title, body, kind, info }, '', '/wishes'),
};
