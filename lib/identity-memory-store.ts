// In-memory IdentityStore for tests and the local garden dev server (scripts/garden-dev-server.ts).
// Never used in production: api/identity.ts and checkPlayer use lib/identity-store.ts against Neon.
import type { IdentityStore, DeviceLookup } from './identity-store.js';
import { MAX_DEVICES, PAIR_FAIL_LIMIT } from './identity.js';

/** Mirrors lib/identity-store.ts: each method yields once, then runs its critical section without awaiting
 *  (like one SQL transaction), so concurrent calls interleave only between statements. */
export class MemoryStore implements IdentityStore {
  players = new Map<string, { active: string | null }>();
  devices = new Map<string, { player: string; hash: string; label: string; lastSeen: number; revoked: number | null }>();
  codes = new Map<string, { player: string; by: string; expires: number; used: number | null }>();
  attempts: { id: string; key: string; at: number }[] = [];
  touches = 0;
  private live(player: string) { return [...this.devices].filter(([, d]) => d.player === player && d.revoked === null); }
  private addDevice(id: string, player: string, hash: string, label: string) {
    if ([...this.devices.values()].some((d) => d.hash === hash)) throw Object.assign(new Error('duplicate key'), { code: '23505' });
    this.devices.set(id, { player, hash, label, lastSeen: Date.now(), revoked: null });
  }
  async lookup(playerId: string, secretHash: string): Promise<DeviceLookup> {
    await null;
    const p = this.players.get(playerId);
    if (!p) return { playerExists: false, activeDeviceId: null, device: null };
    const hit = this.live(playerId).find(([, d]) => d.hash === secretHash);
    return { playerExists: true, activeDeviceId: p.active, device: hit ? { id: hit[0], lastSeenAt: hit[1].lastSeen } : null };
  }
  async createPlayer(playerId: string, deviceId: string, secretHash: string, label: string) {
    await null;
    if (this.players.has(playerId)) return false;
    this.addDevice(deviceId, playerId, secretHash, label);
    this.players.set(playerId, { active: deviceId });
    return true;
  }
  async touch(deviceId: string) { await null; this.touches++; const d = this.devices.get(deviceId); if (d) d.lastSeen = Date.now(); }
  async setActive(playerId: string, deviceId: string) {
    await null;
    const d = this.devices.get(deviceId), p = this.players.get(playerId);
    if (!p || !d || d.player !== playerId || d.revoked !== null) return false;
    p.active = deviceId;
    return true;
  }
  async createPairCode(playerId: string, deviceId: string, codeHash: string, expiresAt: number) {
    await null;
    for (const [h, c] of this.codes) if ((c.player === playerId && c.used === null) || c.expires < Date.now() - 86_400_000) this.codes.delete(h);
    if (this.codes.has(codeHash)) return false;
    this.codes.set(codeHash, { player: playerId, by: deviceId, expires: expiresAt, used: null });
    return true;
  }
  async redeemPairCode(codeHash: string, deviceId: string, secretHash: string, label: string) {
    await null;
    const c = this.codes.get(codeHash);
    if (!c || c.used !== null || c.expires <= Date.now()) return null;
    this.addDevice(deviceId, c.player, secretHash, label);
    c.used = Date.now();
    this.players.get(c.player)!.active = deviceId;
    this.trimDevices(c.player, MAX_DEVICES);
    return c.player;
  }
  private trimDevices(playerId: string, max: number) {
    const active = this.players.get(playerId)?.active;
    const extra = this.live(playerId).filter(([id]) => id !== active).sort((a, b) => b[1].lastSeen - a[1].lastSeen).slice(Math.max(0, max - 1));
    for (const [, d] of extra) d.revoked = Date.now();
    return extra.length;
  }
  async beginPairAttempt(key: string, id: string, since: number) {
    await null;
    if (this.attempts.filter((a) => a.key === key && a.at > since).length >= PAIR_FAIL_LIMIT) return false;
    this.attempts.push({ id, key, at: Date.now() });
    return true;
  }
  async clearPairAttempt(id: string) { await null; this.attempts = this.attempts.filter((a) => a.id !== id); }
}
