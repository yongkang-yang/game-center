-- Apply to each game database and to the shared identity database when enabled.
-- In the identity database (owned by neondb_owner) also run: GRANT SELECT, INSERT, UPDATE, DELETE ON api_rate_limits TO identity_app;
CREATE TABLE IF NOT EXISTS api_rate_limits (
  id         uuid NOT NULL,
  key        text NOT NULL, -- SHA-256 of the policy namespace and subject
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (id, key)
);

CREATE INDEX IF NOT EXISTS api_rate_limits_key_expiry ON api_rate_limits (key, expires_at);
CREATE INDEX IF NOT EXISTS api_rate_limits_expiry ON api_rate_limits (expires_at);
