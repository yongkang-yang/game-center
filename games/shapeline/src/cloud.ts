// Cloud save for the game center. A player is an anonymous id + secret kept in this browser and shared by
// every game on the same site. The "sync code" carries both so progress can follow you to another device.

const PLAYER_KEY = 'gamecenter:player';
const API = '/api/shapeline/save';

export interface Player { id: string; secret: string }
export interface CloudSave { data: unknown; savedAt: number; level: number }

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function newPlayer(): Player {
  const id = crypto.randomUUID();
  const secret = hex(crypto.getRandomValues(new Uint8Array(24)));
  return { id, secret };
}

export function getPlayer(): Player {
  try {
    const s = localStorage.getItem(PLAYER_KEY);
    if (s) { const p = JSON.parse(s); if (p.id && p.secret) return p; }
  } catch { /* storage unavailable */ }
  const p = newPlayer();
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify(p)); } catch { /* ignore */ }
  return p;
}

/** 80 hex chars, shown in groups of 4 so it can be read out or retyped. */
export function syncCode(p: Player) {
  return (p.id.replace(/-/g, '') + p.secret).match(/.{1,4}/g)!.join('-').toUpperCase();
}

export function playerFromCode(code: string): Player | null {
  const h = code.toLowerCase().replace(/[^0-9a-f]/g, '');
  if (h.length !== 80) return null;
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  return { id, secret: h.slice(32) };
}

export function setPlayer(p: Player) {
  try { localStorage.setItem(PLAYER_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

const headers = (p: Player) => ({ 'x-player-id': p.id, 'x-player-secret': p.secret, 'content-type': 'application/json' });

export type LoadResult = { ok: true; save: CloudSave | null } | { ok: false; error: string; offline: boolean; inactive?: boolean };

export async function cloudLoad(p: Player): Promise<LoadResult> {
  try {
    const res = await fetch(API, { headers: headers(p), cache: 'no-store' });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: body.error ?? `HTTP ${res.status}`, offline: res.status >= 500 || res.status === 404, inactive: res.status === 409 && body.code === 'device_inactive' };
    return { ok: true, save: body.save };
  } catch {
    return { ok: false, error: '连不上服务器', offline: true };
  }
}

export async function cloudSave(p: Player, data: unknown, savedAt: number, keepalive = false): Promise<boolean | 'device_inactive'> {
  try {
    const res = await fetch(API, { method: 'PUT', headers: headers(p), body: JSON.stringify({ slot: 0, data, savedAt }), keepalive });
    if (res.status === 409 && (await res.json().catch(() => ({}))).code === 'device_inactive') return 'device_inactive';
    return res.ok;
  } catch {
    return false;
  }
}
