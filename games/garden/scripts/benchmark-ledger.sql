-- Disposable PostgreSQL only. Run after db/garden.sql and db/garden-economy.sql.
-- Synthetic 44 KiB state, ten business events per mutation; no production rows are read.
-- Timings exclude client/network latency. This does not certify the Neon end-to-end P95 target.
BEGIN;
CREATE TEMP TABLE ledger_benchmark (daily_events integer,phase text,p50_ms numeric,p95_ms numeric,total_ms numeric,storage_bytes bigint);
DO $$
DECLARE scale integer; phase text; i integer; gid uuid; code_value text; payload jsonb; seed_state jsonb;
  balances jsonb; times double precision[]; elapsed double precision; started timestamptz; overall timestamptz;
  initial_bytes bigint; at_ms bigint := (extract(epoch FROM clock_timestamp())*1000)::bigint;
BEGIN
  SELECT jsonb_build_object('petals',30,'fixture',left(string_agg(md5(n::text),''),44*1024)) INTO seed_state FROM generate_series(1,1408) n;
  FOREACH scale IN ARRAY ARRAY[1000,5000,10000] LOOP
    FOREACH phase IN ARRAY ARRAY['baseline','ledger'] LOOP
      gid:=gen_random_uuid(); code_value:='benchmark-'||gid;
      INSERT INTO gardens(code,state,economy_id) VALUES(code_value,seed_state,gid);
      SELECT sum(pg_total_relation_size(oid)) INTO initial_bytes FROM pg_class WHERE relname LIKE 'garden_economy_%' AND relkind='r';
      times:='{}'; overall:=clock_timestamp();
      FOR i IN 1..scale/10 LOOP
        SELECT jsonb_agg(jsonb_build_object('id','benchmark:'||i||':'||n,'at',at_ms,'kind','create','resource','petals',
          'amount',1,'from','source:benchmark','to','shared:petals','actor',null,'reason','benchmark','ref',jsonb_build_object('route','route-'||(i%4))))
          INTO payload FROM generate_series(1,10) n;
        balances:=jsonb_build_array(jsonb_build_object('account','shared:petals','resource','petals','amount',30+(i-1)*10));
        started:=clock_timestamp();
        IF phase='baseline' THEN
          UPDATE gardens SET state=jsonb_set(seed_state,'{petals}',to_jsonb(30+i*10)),version=version+1 WHERE code=code_value AND version=i;
        ELSE
          UPDATE gardens SET state=jsonb_set(seed_state,'{petals}',to_jsonb(30+i*10)),version=version+1 WHERE code=code_value AND version=i
          RETURNING garden_record_economy(economy_id,version,payload,balances,
            jsonb_build_array(jsonb_build_object('account','shared:petals','resource','petals','amount',30+i*10)),at_ms,120) INTO payload;
        END IF;
        elapsed:=extract(epoch FROM clock_timestamp()-started)*1000; times:=array_append(times,elapsed);
      END LOOP;
      INSERT INTO ledger_benchmark SELECT scale,phase,
        round(percentile_cont(.5) WITHIN GROUP (ORDER BY x)::numeric,3),round(percentile_cont(.95) WITHIN GROUP (ORDER BY x)::numeric,3),
        round((extract(epoch FROM clock_timestamp()-overall)*1000)::numeric,3),
        (SELECT sum(pg_total_relation_size(oid))-initial_bytes FROM pg_class WHERE relname LIKE 'garden_economy_%' AND relkind='r') FROM unnest(times) x;
    END LOOP;
  END LOOP;
END $$;
SELECT * FROM ledger_benchmark ORDER BY daily_events,phase;
SELECT relname,pg_total_relation_size(oid) AS total_bytes,pg_indexes_size(oid) AS index_bytes
  FROM pg_class WHERE relname LIKE 'garden_economy_%' AND relkind='r' ORDER BY relname;
ROLLBACK;
