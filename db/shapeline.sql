-- Schema for the `shapeline` database (one Neon database per game).
CREATE TABLE IF NOT EXISTS players (
  id          uuid PRIMARY KEY,
  secret_hash text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saves (
  player_id  uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  slot       integer NOT NULL DEFAULT 0,
  data       jsonb NOT NULL,
  level      integer NOT NULL DEFAULT 0,
  saved_at   bigint NOT NULL,          -- client clock (ms) of the save, used for newest-wins
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, slot)
);
