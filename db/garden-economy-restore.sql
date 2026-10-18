-- Opt-in marker and staging table for an EMPTY disposable restore database only.
-- Apply garden.sql, garden-economy.sql and garden-economy-archive.sql first.
BEGIN;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM gardens) OR EXISTS(SELECT 1 FROM garden_economy_events)
    THEN RAISE EXCEPTION 'Restore database must not contain live gardens or detail'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS garden_economy_restore_target (
  label text PRIMARY KEY CHECK (label='disposable-garden-archive-restore')
);
INSERT INTO garden_economy_restore_target VALUES('disposable-garden-archive-restore') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS garden_economy_restore_events (LIKE garden_economy_events INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES);
CREATE OR REPLACE FUNCTION garden_archive_restored_snapshot(gid uuid,bucket date)
RETURNS TABLE(n integer,checksum text) LANGUAGE sql STABLE
SET timezone='UTC' SET datestyle='ISO, YMD' AS $$
  SELECT count(*)::int,encode(sha256(convert_to(string_agg(e.event_id || ':' ||
    encode(sha256(convert_to(to_jsonb(e)::text,'UTF8')),'hex'),E'\n' ORDER BY e.event_id COLLATE "C"),'UTF8')),'hex')
  FROM garden_economy_restore_events e WHERE garden_id=gid
    AND recorded_at>=bucket::timestamp AT TIME ZONE 'UTC'
    AND recorded_at<(bucket+1)::timestamp AT TIME ZONE 'UTC';
$$;
REVOKE ALL ON FUNCTION garden_archive_restored_snapshot(uuid,date) FROM PUBLIC;
COMMIT;
