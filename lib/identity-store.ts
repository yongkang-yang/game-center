// Storage for the shared identity database (IDENTITY_DATABASE_URL): players, their devices, pairing codes
// and failed pairing attempts. Each mutation is atomic; pairing transactions serialize on the player row.
// Callers never need to coordinate a multi-statement transaction. Tests swap in an in-memory implementation of this interface.
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { MAX_DEVICES, PAIR_FAIL_LIMIT } from './identity.js';

export interface DeviceLookup {
  /** The player id has a row in identity_players. */
  playerExists: boolean;
  activeDeviceId: string | null;
  /** The non-revoked device of this player whose secret hash matches, if any. */
  device: { id: string; lastSeenAt: number } | null;
}

export interface IdentityStore {
  lookup(playerId: string, secretHash: string): Promise<DeviceLookup>;
  /** Creates the player with one device that is also the active one. False when the player already existed. */
  createPlayer(playerId: string, deviceId: string, secretHash: string, label: string): Promise<boolean>;
  /** Records that a device was seen now. */
  touch(deviceId: string): Promise<void>;
  /** Makes this (non-revoked) device of the player the active one. */
  setActive(playerId: string, deviceId: string): Promise<boolean>;
  /** Replaces the player's unused pairing codes with a new one. False on a code-hash collision (retry). */
  createPairCode(playerId: string, deviceId: string, codeHash: string, expiresAt: number): Promise<boolean>;
  /**
   * Consumes an unused, unexpired code, adds the new device, makes it active and caps live devices, in one transaction.
   * Returns the player id, or null when the code is unknown, used or expired.
   */
  redeemPairCode(codeHash: string, deviceId: string, secretHash: string, label: string): Promise<string | null>;
  /** Atomically reserves an attempt; pending requests count until successful attempts are cleared. */
  beginPairAttempt(key: string, attemptId: string, since: number): Promise<boolean>;
  clearPairAttempt(attemptId: string): Promise<void>;
}

type Sql = NeonQueryFunction<false, false>;
const ms = (v: unknown) => (v == null ? 0 : new Date(v as string).getTime());

export function neonIdentityStore(sql: Sql): IdentityStore {
  return {
    async lookup(playerId, secretHash) {
      const rows = await sql`SELECT p.active_device_id, d.device_id, d.last_seen_at
        FROM identity_players p
        LEFT JOIN player_devices d ON d.player_id = p.id AND d.secret_hash = ${secretHash} AND d.revoked_at IS NULL
        WHERE p.id = ${playerId}`;
      if (!rows.length) return { playerExists: false, activeDeviceId: null, device: null };
      const r = rows[0];
      return {
        playerExists: true,
        activeDeviceId: r.active_device_id ? String(r.active_device_id) : null,
        device: r.device_id ? { id: String(r.device_id), lastSeenAt: ms(r.last_seen_at) } : null,
      };
    },
    async createPlayer(playerId, deviceId, secretHash, label) {
      // Parent and child in one statement: a concurrent first request either loses the ON CONFLICT and
      // inserts nothing, or wins; there is never a second player or a second active device.
      const rows = await sql`WITH p AS (
          INSERT INTO identity_players (id, active_device_id) VALUES (${playerId}, ${deviceId})
          ON CONFLICT (id) DO NOTHING RETURNING id
        )
        INSERT INTO player_devices (device_id, player_id, secret_hash, label)
        SELECT ${deviceId}, id, ${secretHash}, ${label} FROM p
        RETURNING device_id`;
      return rows.length > 0;
    },
    async touch(deviceId) {
      await sql`UPDATE player_devices SET last_seen_at = now()
        WHERE device_id = ${deviceId} AND last_seen_at < now() - interval '5 minutes'`;
    },
    async setActive(playerId, deviceId) {
      const results = await sql.transaction([
        sql`SELECT id FROM identity_players WHERE id = ${playerId} FOR UPDATE`,
        sql`UPDATE identity_players SET active_device_id = ${deviceId}
          WHERE id = ${playerId}
            AND EXISTS (SELECT 1 FROM player_devices WHERE device_id = ${deviceId} AND player_id = ${playerId} AND revoked_at IS NULL)
          RETURNING id`,
      ]);
      return results[1].length > 0;
    },
    async createPairCode(playerId, deviceId, codeHash, expiresAt) {
      // Serialize starts with redeems/takeovers, then invalidate against a fresh transaction snapshot.
      const results = await sql.transaction([
        sql`SELECT id FROM identity_players WHERE id = ${playerId} FOR UPDATE`,
        sql`DELETE FROM pairing_codes
          WHERE player_id = ${playerId} AND (used_at IS NULL OR expires_at < now() - interval '1 day')
            AND EXISTS (SELECT 1 FROM identity_players WHERE id = ${playerId} AND active_device_id = ${deviceId})`,
        sql`INSERT INTO pairing_codes (code_hash, player_id, created_by_device, expires_at)
          SELECT ${codeHash}, id, ${deviceId}, ${new Date(expiresAt).toISOString()}::timestamptz
          FROM identity_players WHERE id = ${playerId} AND active_device_id = ${deviceId}
          ON CONFLICT (code_hash) DO NOTHING RETURNING code_hash`,
      ]);
      const rows = results[2];
      return rows.length > 0;
    },
    async redeemPairCode(codeHash, deviceId, secretHash, label) {
      // The conditional UPDATE is the lock: of two concurrent redeems, the second re-checks
      // `used_at IS NULL` after the first commits and matches nothing.
      const results = await sql.transaction([
        sql`SELECT p.id FROM identity_players p JOIN pairing_codes c ON c.player_id = p.id
          WHERE c.code_hash = ${codeHash} FOR UPDATE OF p`,
        sql`WITH c AS (
          UPDATE pairing_codes SET used_at = now()
          WHERE code_hash = ${codeHash} AND used_at IS NULL AND expires_at > now()
          RETURNING player_id
        ), d AS (
          INSERT INTO player_devices (device_id, player_id, secret_hash, label)
          SELECT ${deviceId}, player_id, ${secretHash}, ${label} FROM c
          RETURNING player_id
        ), p AS (
          UPDATE identity_players SET active_device_id = ${deviceId}
          WHERE id IN (SELECT player_id FROM d)
          RETURNING id
        )
        SELECT id FROM p`,
        // This statement sees the inserted device and active pointer from the preceding statement.
        sql`UPDATE player_devices SET revoked_at = now()
          WHERE device_id IN (
            SELECT d.device_id FROM player_devices d JOIN identity_players p ON p.id = d.player_id
            WHERE d.player_id = (SELECT player_id FROM pairing_codes WHERE code_hash = ${codeHash} AND used_at IS NOT NULL)
              AND d.revoked_at IS NULL AND d.device_id IS DISTINCT FROM p.active_device_id
            ORDER BY d.last_seen_at DESC, d.created_at DESC, d.device_id
            OFFSET ${MAX_DEVICES - 1}
          )`,
      ]);
      const rows = results[1];
      return rows.length ? String(rows[0].id) : null;
    },
    async beginPairAttempt(key, attemptId, since) {
      const results = await sql.transaction([
        // Serialize only this IP hash. A separate statement then counts a fresh committed snapshot.
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
        sql`DELETE FROM pairing_attempts WHERE at < now() - interval '1 day'`,
        sql`INSERT INTO pairing_attempts (id, key)
          SELECT ${attemptId}, ${key}
          WHERE (SELECT count(*) FROM pairing_attempts WHERE key = ${key} AND at > ${new Date(since).toISOString()}) < ${PAIR_FAIL_LIMIT}
          RETURNING id`,
      ]);
      return results[2].length > 0;
    },
    async clearPairAttempt(attemptId) {
      await sql`DELETE FROM pairing_attempts WHERE id = ${attemptId}`;
    },
  };
}
