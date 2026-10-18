-- BD-295. Apply after db/garden.sql, before deploying ledger-enabled handlers.
-- Run on an isolated Neon branch first. This migration never rewrites garden JSONB.
BEGIN;
ALTER TABLE gardens ADD COLUMN IF NOT EXISTS economy_id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS gardens_economy_id ON gardens(economy_id);

CREATE TABLE IF NOT EXISTS garden_economy_gardens (
  garden_id uuid PRIMARY KEY REFERENCES gardens(economy_id),
  started_at timestamptz NOT NULL,
  utc_offset_minutes integer NOT NULL CHECK (utc_offset_minutes BETWEEN -840 AND 840),
  last_version integer NOT NULL
);
-- Compact idempotency receipts outlive both the detail window and the archive.
CREATE TABLE IF NOT EXISTS garden_economy_event_keys (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  event_id text NOT NULL,
  payload_hash bytea NOT NULL,
  PRIMARY KEY (garden_id, event_id)
);
CREATE TABLE IF NOT EXISTS garden_economy_events (
  garden_id uuid NOT NULL,
  event_id text NOT NULL,
  transaction_version integer NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  local_day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('create','consume','transfer','convert-in','convert-out','donate','purchase','loss','overflow')),
  resource text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  unit text NOT NULL DEFAULT 'unit',
  from_account text,
  to_account text,
  actor text,
  reason text NOT NULL,
  ref jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (garden_id, event_id),
  FOREIGN KEY (garden_id, event_id) REFERENCES garden_economy_event_keys
);
CREATE INDEX IF NOT EXISTS garden_economy_events_time ON garden_economy_events(garden_id, occurred_at DESC, event_id DESC);
CREATE INDEX IF NOT EXISTS garden_economy_events_resource ON garden_economy_events(garden_id, resource, occurred_at DESC);
CREATE INDEX IF NOT EXISTS garden_economy_events_ref ON garden_economy_events USING gin(ref jsonb_path_ops);
CREATE INDEX IF NOT EXISTS garden_economy_events_retention ON garden_economy_events(recorded_at, garden_id);

CREATE TABLE IF NOT EXISTS garden_economy_accounts (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  account text NOT NULL,
  resource text NOT NULL,
  opening bigint NOT NULL,
  ledger_balance bigint NOT NULL,
  observed_balance bigint NOT NULL,
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (garden_id, account, resource)
);
CREATE TABLE IF NOT EXISTS garden_economy_daily (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  local_day date NOT NULL,
  account text NOT NULL,
  resource text NOT NULL,
  incoming bigint NOT NULL DEFAULT 0,
  outgoing bigint NOT NULL DEFAULT 0,
  created bigint NOT NULL DEFAULT 0,
  consumed bigint NOT NULL DEFAULT 0,
  lost bigint NOT NULL DEFAULT 0,
  transferred_in bigint NOT NULL DEFAULT 0,
  transferred_out bigint NOT NULL DEFAULT 0,
  overflow bigint NOT NULL DEFAULT 0,
  event_count bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (garden_id, account, resource, local_day)
);
-- Dimension-level flows retain enough information for long-term logistics/recipe queries.
CREATE TABLE IF NOT EXISTS garden_economy_daily_flows (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  local_day date NOT NULL,
  resource text NOT NULL,
  dimensions jsonb NOT NULL,
  amount bigint NOT NULL,
  event_count bigint NOT NULL,
  PRIMARY KEY (garden_id, local_day, resource, dimensions)
);
CREATE TABLE IF NOT EXISTS garden_economy_daily_observations (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  local_day date NOT NULL,
  account text NOT NULL,
  resource text NOT NULL,
  balance bigint NOT NULL,
  transaction_version integer NOT NULL,
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (garden_id, local_day, account, resource)
);
CREATE OR REPLACE VIEW garden_economy_daily_report AS
SELECT d.*, a.opening + coalesce(sum(d.incoming-d.outgoing) OVER w, 0) - (d.incoming-d.outgoing) AS opening,
  a.opening + sum(d.incoming-d.outgoing) OVER w AS closing
FROM garden_economy_daily d JOIN garden_economy_accounts a USING (garden_id, account, resource)
WINDOW w AS (PARTITION BY d.garden_id,d.account,d.resource ORDER BY d.local_day ROWS UNBOUNDED PRECEDING);

CREATE OR REPLACE FUNCTION garden_record_economy(
  gid uuid, ver integer, events jsonb, before_balances jsonb, after_balances jsonb, at_ms bigint, offset_minutes integer
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE adopted boolean; tz integer; stamp timestamptz := to_timestamp(at_ms / 1000.0); n integer;
BEGIN
  INSERT INTO garden_economy_gardens VALUES (gid,stamp,offset_minutes,ver) ON CONFLICT DO NOTHING;
  adopted := FOUND;
  SELECT utc_offset_minutes INTO STRICT tz FROM garden_economy_gardens WHERE garden_id=gid;
  IF tz <> offset_minutes THEN RAISE EXCEPTION 'Economy timezone changed'; END IF;
  UPDATE garden_economy_gardens SET last_version=ver WHERE garden_id=gid;

  IF adopted THEN
    INSERT INTO garden_economy_accounts
    SELECT gid, b.account,b.resource,b.amount,b.amount,b.amount,stamp
    FROM jsonb_to_recordset(before_balances) AS b(account text,resource text,amount bigint);
  END IF;
  INSERT INTO garden_economy_accounts
  SELECT gid,b.account,b.resource,0,0,0,stamp
  FROM jsonb_to_recordset(after_balances) AS b(account text,resource text,amount bigint)
  ON CONFLICT DO NOTHING;

  -- Same key/same payload is replay; different payload is a contract bug, never silent loss.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(events) e
    JOIN garden_economy_event_keys k ON k.garden_id=gid AND k.event_id=e->>'id'
    WHERE k.payload_hash <> sha256(convert_to(e::text,'UTF8')))
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(events) e GROUP BY e->>'id' HAVING count(DISTINCT e)>1)
  THEN RAISE EXCEPTION 'Economy event key collision'; END IF;

  WITH payloads AS (SELECT DISTINCT e FROM jsonb_array_elements(events) e),
  keys AS (
    INSERT INTO garden_economy_event_keys
    SELECT gid,e->>'id',sha256(convert_to(e::text,'UTF8')) FROM payloads
    ON CONFLICT DO NOTHING RETURNING event_id
  ), inserted AS (
    INSERT INTO garden_economy_events (garden_id,event_id,transaction_version,occurred_at,local_day,
      kind,resource,amount,from_account,to_account,actor,reason,ref)
    SELECT gid,p.e->>'id',ver,to_timestamp((p.e->>'at')::bigint/1000.0),
      (to_timestamp((p.e->>'at')::bigint/1000.0) AT TIME ZONE 'UTC' + make_interval(mins=>tz))::date,
      p.e->>'kind',p.e->>'resource',(p.e->>'amount')::bigint,p.e->>'from',p.e->>'to',p.e->>'actor',p.e->>'reason',p.e->'ref'
    FROM payloads p JOIN keys k ON k.event_id=p.e->>'id' RETURNING *
  ), flows AS (
    INSERT INTO garden_economy_daily_flows
    SELECT gid,local_day,resource,jsonb_build_object('kind',kind,'from',from_account,'to',to_account,'actor',actor,'reason',reason,'ref',ref),sum(amount),count(*)
    FROM inserted GROUP BY local_day,resource,kind,from_account,to_account,actor,reason,ref
    ON CONFLICT (garden_id,local_day,resource,dimensions) DO UPDATE
    SET amount=garden_economy_daily_flows.amount+excluded.amount,event_count=garden_economy_daily_flows.event_count+excluded.event_count
  ), postings AS (
    SELECT i.*,p.account,p.direction FROM inserted i CROSS JOIN LATERAL
      (VALUES (i.from_account,-1),(i.to_account,1)) p(account,direction)
    WHERE (p.account LIKE 'shared:%' OR p.account LIKE 'personal:%')
      OR (i.kind='overflow' AND p.direction=1 AND p.account IS NULL)
  ), daily AS (
    INSERT INTO garden_economy_daily
    SELECT gid,local_day,coalesce(account,'info:overflow'),resource,
      sum(CASE WHEN direction=1 AND kind<>'overflow' THEN amount ELSE 0 END),
      sum(CASE WHEN direction=-1 AND kind<>'overflow' THEN amount ELSE 0 END),
      sum(CASE WHEN direction=1 AND kind IN ('create','convert-out','purchase') THEN amount ELSE 0 END),
      sum(CASE WHEN direction=-1 AND kind IN ('consume','convert-in','donate','purchase') THEN amount ELSE 0 END),
      sum(CASE WHEN direction=-1 AND kind='loss' THEN amount ELSE 0 END),
      sum(CASE WHEN direction=1 AND kind='transfer' THEN amount ELSE 0 END),
      sum(CASE WHEN direction=-1 AND kind='transfer' THEN amount ELSE 0 END),
      sum(CASE WHEN kind='overflow' THEN amount ELSE 0 END),count(*)
    FROM postings GROUP BY local_day,account,resource
    ON CONFLICT (garden_id,account,resource,local_day) DO UPDATE SET
      incoming=garden_economy_daily.incoming+excluded.incoming,outgoing=garden_economy_daily.outgoing+excluded.outgoing,
      created=garden_economy_daily.created+excluded.created,consumed=garden_economy_daily.consumed+excluded.consumed,
      lost=garden_economy_daily.lost+excluded.lost,transferred_in=garden_economy_daily.transferred_in+excluded.transferred_in,
      transferred_out=garden_economy_daily.transferred_out+excluded.transferred_out,overflow=garden_economy_daily.overflow+excluded.overflow,
      event_count=garden_economy_daily.event_count+excluded.event_count
    RETURNING account,resource
  ), balances AS (
    INSERT INTO garden_economy_accounts
    SELECT gid,coalesce(account,'info:overflow'),resource,0,
      sum(CASE WHEN kind='overflow' THEN 0 ELSE amount*direction END),0,stamp
    FROM postings GROUP BY account,resource
    ON CONFLICT (garden_id,account,resource) DO UPDATE
      SET ledger_balance=garden_economy_accounts.ledger_balance+excluded.ledger_balance
  ) SELECT count(*) INTO n FROM inserted;

  UPDATE garden_economy_accounts a SET observed_balance=b.amount,observed_at=stamp
  FROM jsonb_to_recordset(after_balances) AS b(account text,resource text,amount bigint)
  WHERE a.garden_id=gid AND a.account=b.account AND a.resource=b.resource;
  INSERT INTO garden_economy_daily_observations
  SELECT gid,(stamp AT TIME ZONE 'UTC' + make_interval(mins=>tz))::date,b.account,b.resource,b.amount,ver,stamp
  FROM jsonb_to_recordset(after_balances) AS b(account text,resource text,amount bigint)
  ON CONFLICT (garden_id,local_day,account,resource) DO UPDATE
    SET balance=excluded.balance,transaction_version=excluded.transaction_version,observed_at=excluded.observed_at;
  RETURN jsonb_build_object('inserted',n,'mismatches',(SELECT count(*) FROM garden_economy_accounts
    WHERE garden_id=gid AND account<>'info:overflow' AND ledger_balance<>observed_balance));
END $$;

-- BD-296 writes a receipt only AFTER upload, checksum validation and a recovery check.
-- Buckets are UTC ingestion days, so late offline events cannot alter a verified closed bucket.
CREATE TABLE IF NOT EXISTS garden_economy_archives (
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  recorded_day date NOT NULL,
  object_key text NOT NULL,
  event_count bigint NOT NULL CHECK (event_count>0),
  sha256 bytea NOT NULL CHECK (octet_length(sha256)=32),
  verified_at timestamptz NOT NULL,
  pruned_at timestamptz,
  PRIMARY KEY (garden_id,recorded_day)
);
CREATE OR REPLACE FUNCTION garden_prune_economy(gid uuid, bucket date) RETURNS bigint LANGUAGE plpgsql
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
DECLARE manifest garden_economy_archives; n bigint; checksum bytea;
BEGIN
  -- Serialize against garden CAS writes, including old-business-time offline settlements.
  PERFORM 1 FROM gardens WHERE economy_id=gid FOR UPDATE;
  IF (bucket+1)::timestamp AT TIME ZONE 'UTC' > clock_timestamp()-interval '30 days'
    THEN RAISE EXCEPTION 'Economy detail is within the 30 day window'; END IF;
  SELECT * INTO STRICT manifest FROM garden_economy_archives WHERE garden_id=gid AND recorded_day=bucket;
  IF manifest.verified_at > clock_timestamp() THEN RAISE EXCEPTION 'Invalid archive verification time'; END IF;
  SELECT count(*),sha256(convert_to(string_agg(e.event_id || ':' || encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),E'\n' ORDER BY e.event_id COLLATE "C"),'UTF8'))
    INTO n,checksum FROM garden_economy_events e
    WHERE e.garden_id=gid AND e.recorded_at >= bucket::timestamp AT TIME ZONE 'UTC'
      AND e.recorded_at < (bucket+1)::timestamp AT TIME ZONE 'UTC';
  IF manifest.pruned_at IS NOT NULL AND n=0 THEN RETURN 0; END IF;
  IF n<>manifest.event_count OR checksum IS DISTINCT FROM manifest.sha256 THEN RAISE EXCEPTION 'Archive checksum/count mismatch'; END IF;
  DELETE FROM garden_economy_events WHERE garden_id=gid AND recorded_at >= bucket::timestamp AT TIME ZONE 'UTC'
    AND recorded_at < (bucket+1)::timestamp AT TIME ZONE 'UTC';
  UPDATE garden_economy_archives SET pruned_at=clock_timestamp() WHERE garden_id=gid AND recorded_day=bucket;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION garden_prune_economy(uuid,date) FROM PUBLIC;
COMMIT;
