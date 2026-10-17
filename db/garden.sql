-- Schema for the `garden` database (Duet Garden).
CREATE TABLE IF NOT EXISTS players (
  id          uuid PRIMARY KEY,
  secret_hash text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One row per shared garden; `state` is the whole garden (members, plots, signs, log).
CREATE TABLE IF NOT EXISTS gardens (
  code       text PRIMARY KEY,           -- 6-character pairing code
  state      jsonb NOT NULL,
  version    integer NOT NULL DEFAULT 1, -- bumped on every write (optimistic concurrency)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Audit trail of read-only operator visits (api/garden/operator.ts). Each visit is also recorded in the
-- garden's own state so its members are told.
CREATE TABLE IF NOT EXISTS garden_operator_access (
  id     uuid PRIMARY KEY,
  code   text NOT NULL,
  reason text NOT NULL,
  at     timestamptz NOT NULL DEFAULT now()
);
