-- BD-296. Apply after garden-economy.sql, first on a disposable database.
-- No schedule, bucket policy, public access, or game state changes.
BEGIN;
CREATE TABLE IF NOT EXISTS garden_economy_archive_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  owner uuid, lease_until timestamptz, next_run_at timestamptz,
  last_started_at timestamptz, last_finished_at timestamptz,
  last_error text, last_error_at timestamptz,
  put_attempts bigint NOT NULL DEFAULT 0, get_attempts bigint NOT NULL DEFAULT 0
);
INSERT INTO garden_economy_archive_control(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS garden_economy_archive_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  garden_id uuid NOT NULL REFERENCES garden_economy_gardens,
  recorded_day date NOT NULL,
  bucket_name text NOT NULL,
  key_version text NOT NULL,
  event_count bigint NOT NULL,
  dataset_sha256 text NOT NULL,
  cursor_day date, cursor_id text NOT NULL DEFAULT '',
  completed_count bigint NOT NULL DEFAULT 0,
  next_part integer NOT NULL DEFAULT 1 CHECK (next_part BETWEEN 1 AND 999999),
  failures integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text, created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE(garden_id,recorded_day)
);
CREATE TABLE IF NOT EXISTS garden_economy_archive_parts (
  job_id uuid NOT NULL REFERENCES garden_economy_archive_jobs,
  part_number integer NOT NULL,
  local_day date NOT NULL,
  first_id text NOT NULL, last_id text NOT NULL,
  event_count integer NOT NULL CHECK (event_count BETWEEN 1 AND 250),
  object_key text NOT NULL UNIQUE CHECK (object_key LIKE 'garden-economy-archive/v1/%'),
  plaintext_sha256 text NOT NULL CHECK (length(plaintext_sha256)=64),
  dataset_sha256 text NOT NULL CHECK (length(dataset_sha256)=64),
  ciphertext_sha256 text NOT NULL CHECK (length(ciphertext_sha256)=64),
  plain_bytes integer NOT NULL CHECK (plain_bytes BETWEEN 1 AND 1048576),
  object_bytes integer NOT NULL CHECK (object_bytes BETWEEN 1 AND 1052672),
  key_version text NOT NULL, nonce text NOT NULL,
  totals jsonb NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(job_id,part_number)
);
ALTER TABLE garden_economy_archives ADD COLUMN IF NOT EXISTS format_version integer;
ALTER TABLE garden_economy_archives ADD COLUMN IF NOT EXISTS manifest_sha256 text;
ALTER TABLE garden_economy_archives ADD COLUMN IF NOT EXISTS object_bytes integer;
ALTER TABLE garden_economy_archives ADD COLUMN IF NOT EXISTS key_version text;
ALTER TABLE garden_economy_archives ADD COLUMN IF NOT EXISTS nonce text;
CREATE INDEX IF NOT EXISTS garden_economy_archive_scan ON garden_economy_events(garden_id,recorded_at,local_day,event_id COLLATE "C");

CREATE OR REPLACE FUNCTION garden_archive_acquire(worker uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE garden_economy_archive_control SET owner=worker,lease_until=clock_timestamp()+interval '120 seconds',
    next_run_at=clock_timestamp()+interval '60 seconds',last_started_at=clock_timestamp()
  WHERE singleton AND (lease_until IS NULL OR lease_until<clock_timestamp())
    AND (next_run_at IS NULL OR next_run_at<=clock_timestamp());
  RETURN FOUND;
END $$;
CREATE OR REPLACE FUNCTION garden_archive_guard(worker uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM garden_economy_archive_control WHERE singleton AND owner=worker
    AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Archive lease lost'; END IF;
END $$;

CREATE OR REPLACE FUNCTION garden_archive_snapshot(gid uuid, bucket date)
RETURNS TABLE(n bigint, checksum text) LANGUAGE sql STABLE
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
  SELECT count(*),encode(sha256(convert_to(string_agg(
    e.event_id || ':' || encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),
    E'\n' ORDER BY e.event_id COLLATE "C"),'UTF8')),'hex')
  FROM garden_economy_events e WHERE e.garden_id=gid
    AND e.recorded_at>=bucket::timestamp AT TIME ZONE 'UTC'
    AND e.recorded_at<(bucket+1)::timestamp AT TIME ZONE 'UTC';
$$;

CREATE OR REPLACE FUNCTION garden_archive_next(worker uuid, bucket_name text, key_version text)
RETURNS jsonb LANGUAGE plpgsql SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
DECLARE j garden_economy_archive_jobs; candidate record; snapshot record;
BEGIN
  PERFORM garden_archive_guard(worker);
  SELECT * INTO j FROM garden_economy_archive_jobs WHERE finished_at IS NULL AND failures<3
    AND next_attempt_at<=clock_timestamp() ORDER BY recorded_day,created_at LIMIT 1 FOR UPDATE;
  IF FOUND THEN RETURN to_jsonb(j); END IF;
  SELECT e.garden_id,(e.recorded_at AT TIME ZONE 'UTC')::date AS day INTO candidate
    FROM garden_economy_events e
    WHERE e.recorded_at<date_trunc('day',clock_timestamp()-interval '30 days')
      AND NOT EXISTS (SELECT 1 FROM garden_economy_archive_jobs existing WHERE existing.garden_id=e.garden_id
        AND existing.recorded_day=(e.recorded_at AT TIME ZONE 'UTC')::date)
      AND NOT EXISTS (SELECT 1 FROM garden_economy_archives a WHERE a.garden_id=e.garden_id
        AND a.recorded_day=(e.recorded_at AT TIME ZONE 'UTC')::date)
    ORDER BY e.recorded_at,e.garden_id LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- The recorder uses the current ingestion clock, so closed buckets receive no new app writes.
  PERFORM 1 FROM gardens WHERE economy_id=candidate.garden_id FOR UPDATE;
  IF (SELECT count(*) FROM (SELECT 1 FROM garden_economy_events e WHERE e.garden_id=candidate.garden_id
      AND e.recorded_at>=candidate.day::timestamp AT TIME ZONE 'UTC'
      AND e.recorded_at<(candidate.day+1)::timestamp AT TIME ZONE 'UTC' LIMIT 100001) bounded)>100000 THEN
    INSERT INTO garden_economy_archive_jobs(garden_id,recorded_day,bucket_name,key_version,event_count,dataset_sha256,failures,last_error)
      VALUES(candidate.garden_id,candidate.day,bucket_name,key_version,100001,repeat('0',64),3,'limit');
    RETURN NULL;
  END IF;
  SELECT * INTO snapshot FROM garden_archive_snapshot(candidate.garden_id,candidate.day);
  INSERT INTO garden_economy_archive_jobs(garden_id,recorded_day,bucket_name,key_version,event_count,dataset_sha256)
    VALUES(candidate.garden_id,candidate.day,bucket_name,key_version,snapshot.n,snapshot.checksum) RETURNING * INTO j;
  RETURN to_jsonb(j);
END $$;

CREATE OR REPLACE FUNCTION garden_archive_page(worker uuid, job uuid) RETURNS jsonb LANGUAGE plpgsql
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
DECLARE j garden_economy_archive_jobs; day date; result jsonb;
BEGIN
  PERFORM garden_archive_guard(worker);
  SELECT * INTO STRICT j FROM garden_economy_archive_jobs WHERE id=job AND finished_at IS NULL;
  SELECT min(e.local_day) INTO day FROM garden_economy_events e WHERE e.garden_id=j.garden_id
    AND e.recorded_at>=j.recorded_day::timestamp AT TIME ZONE 'UTC'
    AND e.recorded_at<(j.recorded_day+1)::timestamp AT TIME ZONE 'UTC'
    AND (j.cursor_day IS NULL OR e.local_day>j.cursor_day OR (e.local_day=j.cursor_day AND e.event_id COLLATE "C">j.cursor_id COLLATE "C"));
  IF day IS NULL THEN RETURN NULL; END IF;
  WITH candidate AS MATERIALIZED (
    SELECT e.event_id,to_jsonb(e)::text AS line,e.resource,e.kind,e.amount FROM garden_economy_events e
    WHERE e.garden_id=j.garden_id AND e.local_day=day
      AND e.recorded_at>=j.recorded_day::timestamp AT TIME ZONE 'UTC'
      AND e.recorded_at<(j.recorded_day+1)::timestamp AT TIME ZONE 'UTC'
      AND (j.cursor_day IS DISTINCT FROM day OR e.event_id COLLATE "C">j.cursor_id COLLATE "C")
    ORDER BY e.event_id COLLATE "C" LIMIT 250
  ), sized AS (
    SELECT *,sum(octet_length(line)+1) OVER (ORDER BY event_id COLLATE "C") AS bytes FROM candidate
  ), page AS MATERIALIZED (SELECT * FROM sized WHERE bytes<=1048576), totals AS (
    SELECT resource,kind,sum(amount)::text AS amount,count(*)::int AS count FROM page GROUP BY resource,kind
  ) SELECT jsonb_build_object('day',day,'number',j.next_part,'lines',jsonb_agg(line ORDER BY event_id COLLATE "C"),
    'count',count(*),'first',min(event_id COLLATE "C"),'last',max(event_id COLLATE "C"),
    'datasetSha256',encode(sha256(convert_to(string_agg(event_id || ':' || encode(sha256(convert_to(line,'UTF8')),'hex'),E'\n' ORDER BY event_id COLLATE "C"),'UTF8')),'hex'),
    'totals',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY resource,kind),'[]') FROM totals t)) INTO result FROM page;
  IF (result->>'count')::int=0 THEN RAISE EXCEPTION 'Archive row exceeds size limit' USING ERRCODE='54000'; END IF;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION garden_archive_ack(worker uuid, job uuid, metadata jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE j garden_economy_archive_jobs; page jsonb; expected_key text; restored record;
BEGIN
  PERFORM garden_archive_guard(worker);
  SELECT * INTO STRICT j FROM garden_economy_archive_jobs WHERE id=job AND finished_at IS NULL FOR UPDATE;
  page:=garden_archive_page(worker,job);
  -- Exercise the typed PostgreSQL restore path on the actual decrypted row text, not JS numbers.
  SELECT * INTO restored FROM garden_archive_validate_rows(metadata->'restored_lines');
  expected_key:='garden-economy-archive/v1/' || j.garden_id || '/' || to_char(j.recorded_day,'YYYY/MM/DD') || '/' || j.id
    || '/' || (page->>'day') || '/part-' || lpad(j.next_part::text,6,'0') || '.jsonl.gz.enc';
  IF page IS NULL OR metadata->>'object_key' IS DISTINCT FROM expected_key
    OR metadata->>'dataset_sha256' IS DISTINCT FROM page->>'datasetSha256'
    OR (metadata->>'event_count')::int IS DISTINCT FROM (page->>'count')::int
    OR metadata->>'key_version' IS DISTINCT FROM j.key_version
    OR restored.n IS DISTINCT FROM (page->>'count')::bigint
    OR restored.checksum IS DISTINCT FROM page->>'datasetSha256'
    OR metadata->>'plaintext_sha256' IS DISTINCT FROM encode(sha256(convert_to(
      (SELECT string_agg(line,E'\n' ORDER BY ord) || E'\n' FROM jsonb_array_elements_text(page->'lines') WITH ORDINALITY AS l(line,ord)),'UTF8')),'hex')
  THEN RAISE EXCEPTION 'Archive page verification mismatch'; END IF;
  INSERT INTO garden_economy_archive_parts(job_id,part_number,local_day,first_id,last_id,event_count,object_key,
    plaintext_sha256,dataset_sha256,ciphertext_sha256,plain_bytes,object_bytes,key_version,nonce,totals)
    VALUES(job,j.next_part,(page->>'day')::date,page->>'first',page->>'last',(page->>'count')::int,expected_key,
      metadata->>'plaintext_sha256',metadata->>'dataset_sha256',metadata->>'ciphertext_sha256',
      (metadata->>'plain_bytes')::int,(metadata->>'object_bytes')::int,j.key_version,metadata->>'nonce',page->'totals');
  UPDATE garden_economy_archive_jobs SET cursor_day=(page->>'day')::date,cursor_id=page->>'last',
    completed_count=completed_count+(page->>'count')::int,next_part=next_part+1,failures=0 WHERE id=job;
END $$;

CREATE OR REPLACE FUNCTION garden_archive_validate_rows(lines jsonb)
RETURNS TABLE(n bigint,checksum text) LANGUAGE sql STABLE
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
  WITH restored AS (
    SELECT r.* FROM jsonb_array_elements_text(lines) l(line)
      CROSS JOIN LATERAL jsonb_populate_record(NULL::garden_economy_events,l.line::jsonb) r
  ) SELECT count(*),encode(sha256(convert_to(string_agg(event_id || ':' ||
    encode(sha256(convert_to(to_jsonb(r)::text,'UTF8')),'hex'),E'\n' ORDER BY event_id COLLATE "C"),'UTF8')),'hex') FROM restored r;
$$;

CREATE OR REPLACE FUNCTION garden_archive_manifest(worker uuid, job uuid) RETURNS jsonb LANGUAGE plpgsql
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
DECLARE j garden_economy_archive_jobs;
BEGIN
  PERFORM garden_archive_guard(worker);
  SELECT * INTO STRICT j FROM garden_economy_archive_jobs WHERE id=job AND finished_at IS NULL;
  IF j.completed_count<>j.event_count OR garden_archive_page(worker,job) IS NOT NULL THEN RAISE EXCEPTION 'Archive incomplete'; END IF;
  RETURN jsonb_build_object('version',1,'algorithm','AES-256-GCM','compression','gzip','id',j.id,
    'garden',j.garden_id,'recordedDay',j.recorded_day,'bucket',j.bucket_name,'count',j.event_count,
    'datasetSha256',j.dataset_sha256,'keyVersion',j.key_version,
    'parts',(SELECT jsonb_agg(to_jsonb(p) ORDER BY part_number) FROM garden_economy_archive_parts p WHERE job_id=job));
END $$;

CREATE OR REPLACE FUNCTION garden_archive_complete(worker uuid, job uuid, metadata jsonb) RETURNS bigint LANGUAGE plpgsql
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
DECLARE j garden_economy_archive_jobs; snapshot record; expected_key text; manifest jsonb; n bigint;
BEGIN
  PERFORM garden_archive_guard(worker);
  SELECT * INTO STRICT j FROM garden_economy_archive_jobs WHERE id=job AND finished_at IS NULL FOR UPDATE;
  PERFORM 1 FROM gardens WHERE economy_id=j.garden_id FOR UPDATE;
  manifest:=garden_archive_manifest(worker,job);
  expected_key:='garden-economy-archive/v1/' || j.garden_id || '/' || to_char(j.recorded_day,'YYYY/MM/DD') || '/' || j.id || '/manifest.jsonl.gz.enc';
  IF metadata->>'object_key' IS DISTINCT FROM expected_key
    OR metadata->>'key_version' IS DISTINCT FROM j.key_version
    OR metadata->>'plaintext_sha256' IS DISTINCT FROM encode(sha256(convert_to(manifest::text || E'\n','UTF8')),'hex')
  THEN RAISE EXCEPTION 'Archive manifest verification mismatch'; END IF;
  SELECT * INTO snapshot FROM garden_archive_snapshot(j.garden_id,j.recorded_day);
  IF snapshot.n<>j.event_count OR snapshot.checksum IS DISTINCT FROM j.dataset_sha256 THEN RAISE EXCEPTION 'Archive source changed'; END IF;
  INSERT INTO garden_economy_archives(garden_id,recorded_day,object_key,event_count,sha256,verified_at,
    format_version,manifest_sha256,object_bytes,key_version,nonce)
    VALUES(j.garden_id,j.recorded_day,expected_key,j.event_count,decode(j.dataset_sha256,'hex'),clock_timestamp(),
      1,metadata->>'plaintext_sha256',(metadata->>'object_bytes')::int,j.key_version,metadata->>'nonce');
  -- Receipt and pruning are one transaction; the BD-295 gate independently rechecks all rows.
  n:=garden_prune_economy(j.garden_id,j.recorded_day);
  UPDATE garden_economy_archive_jobs SET finished_at=clock_timestamp(),last_error=NULL,failures=0 WHERE id=job;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION garden_archive_finish(worker uuid, job uuid, error_code text, puts integer, gets integer)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM garden_archive_guard(worker);
  IF error_code IS NOT NULL AND error_code NOT IN ('storage','verification','database','configuration','limit','deadline') THEN RAISE EXCEPTION 'Invalid archive error code'; END IF;
  IF puts<0 OR gets<0 OR puts>32 OR gets>32 THEN RAISE EXCEPTION 'Invalid archive request counters'; END IF;
  IF error_code IS NOT NULL AND job IS NOT NULL THEN
    UPDATE garden_economy_archive_jobs SET failures=failures+1,last_error=error_code,
      next_attempt_at=clock_timestamp()+make_interval(mins=>least(1440,5*(2^failures)::int)) WHERE id=job AND finished_at IS NULL;
  END IF;
  UPDATE garden_economy_archive_control SET owner=NULL,lease_until=NULL,last_finished_at=clock_timestamp(),
    last_error=coalesce(error_code,last_error),last_error_at=CASE WHEN error_code IS NULL THEN last_error_at ELSE clock_timestamp() END,
    put_attempts=put_attempts+puts,get_attempts=get_attempts+gets WHERE singleton;
END $$;

-- All mutations are server-owner/explicit-grant only; player roles cannot forge archive receipts.
REVOKE ALL ON FUNCTION garden_archive_acquire(uuid),garden_archive_guard(uuid),garden_archive_snapshot(uuid,date),
  garden_archive_next(uuid,text,text),garden_archive_page(uuid,uuid),garden_archive_ack(uuid,uuid,jsonb),
  garden_archive_manifest(uuid,uuid),garden_archive_complete(uuid,uuid,jsonb),garden_archive_finish(uuid,uuid,text,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION garden_archive_validate_rows(jsonb) FROM PUBLIC;
COMMIT;
