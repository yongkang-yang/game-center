-- Schema for the `identity` database (IDENTITY_DATABASE_URL): one player identity shared by every game,
-- the devices signed into it, and short-lived pairing codes for adding a device. See api/identity.ts.
-- Secrets and codes are stored only as SHA-256 hashes.
CREATE TABLE IF NOT EXISTS identity_players (
  id               uuid PRIMARY KEY,                 -- the player id every game already uses
  active_device_id uuid,                             -- the only device allowed to play right now
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_devices (
  device_id    uuid PRIMARY KEY,
  player_id    uuid NOT NULL REFERENCES identity_players(id) ON DELETE CASCADE,
  secret_hash  text NOT NULL UNIQUE,                 -- sha256 of the device's secret (x-player-secret)
  label        text,                                 -- 'legacy' (migrated), 'first' (new player) or 'paired'
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),   -- updated at most every 5 minutes
  revoked_at   timestamptz                           -- set when the player exceeds the device cap
);
CREATE INDEX IF NOT EXISTS player_devices_live ON player_devices (player_id, last_seen_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS pairing_codes (
  code_hash         text PRIMARY KEY,                -- sha256 of the 8-character code
  player_id         uuid NOT NULL REFERENCES identity_players(id) ON DELETE CASCADE,
  created_by_device uuid NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  used_at           timestamptz
);
CREATE INDEX IF NOT EXISTS pairing_codes_unused ON pairing_codes (player_id) WHERE used_at IS NULL;
CREATE INDEX IF NOT EXISTS pairing_codes_expiry ON pairing_codes (expires_at);

-- Pending/failed redeems, keyed by sha256 of the client IP. Successful reservations are removed.
-- Rows older than a day are pruned during attempt reservation.
CREATE TABLE IF NOT EXISTS pairing_attempts (
  id  uuid PRIMARY KEY,
  key text NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pairing_attempts_key_at ON pairing_attempts (key, at);
CREATE INDEX IF NOT EXISTS pairing_attempts_at ON pairing_attempts (at);
