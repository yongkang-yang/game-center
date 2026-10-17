// Real PostgreSQL, disposable databases, in-memory R2. No production URL is consumed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Sql } from '../../../lib/garden-store.js';
import { archiveHealth, runArchive } from '../../../lib/garden-archive.js';
import { restoreArchive } from '../../../lib/garden-archive-restore.js';
import { archiveKey, decryptArchive, digest, encryptArchive } from '../../../lib/garden-archive-codec.js';
import { MemoryArchiveStorage } from './archive-fixture.js';

const container = process.env.GARDEN_LEDGER_TEST_CONTAINER;
if (!container || !/^[\w-]+$/.test(container)) throw new Error('Set GARDEN_LEDGER_TEST_CONTAINER to a disposable PostgreSQL container');
const literal = (value: unknown) => value == null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`;
function execute(database: string, statement: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', container!, 'psql', '-U', 'postgres', '-d', database, '-Atq', '-v', 'ON_ERROR_STOP=1']);
    let out = '', err = ''; child.stdout.on('data', x => out += x); child.stderr.on('data', x => err += x);
    child.on('error', reject); child.on('exit', code => code === 0 ? resolve(out.trim()) : reject(new Error(err.trim())));
    // Deliberately hostile session date settings; archive functions must canonicalize locally.
    child.stdin.end(`SET timezone='Pacific/Honolulu'; SET datestyle='SQL, DMY'; ${statement}`);
  });
}
function client(database: string) {
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    let statement = strings.reduce((s, part, i) => s + (i ? literal(values[i - 1]) : '') + part, '');
    if (/^\s*INSERT/i.test(statement) && !/RETURNING/i.test(statement)) statement += ' RETURNING 1';
    return JSON.parse(await execute(database, `WITH result AS (${statement}) SELECT coalesce(json_agg(result),'[]'::json) FROM result;`));
  }) as unknown as Sql;
}
const database = `archive_test_${Date.now()}`, recovery = `${database}_restore`;
for (const name of [database, recovery]) {
  await execute('postgres', `CREATE DATABASE ${name};`);
  for (const file of ['garden.sql', 'garden-economy.sql', 'garden-economy-archive.sql']) await execute(name, readFileSync(new URL(`../../../db/${file}`, import.meta.url), 'utf8'));
  await execute(name, readFileSync(new URL('../../../db/garden-economy-archive.sql', import.meta.url), 'utf8'));
}
await execute(recovery, readFileSync(new URL('../../../db/garden-economy-restore.sql', import.meta.url), 'utf8'));
const sql = client(database), target = client(recovery);
assert.equal((await sql`SELECT count(*)::int AS n FROM pg_proc p
  CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
  WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'garden_archive_%'
    AND acl.grantee=0 AND acl.privilege_type='EXECUTE'`)[0].n, 0, 'PUBLIC cannot execute archive functions');
const keyring = { current: 'v1', keys: { v1: randomBytes(32), v2: randomBytes(32) } };
const storage = new MemoryArchiveStorage();
let sequence = 0;
async function ready() {
  await execute(database, `UPDATE garden_economy_archive_control SET lease_until=NULL,owner=NULL,next_run_at=NULL;
    UPDATE garden_economy_archive_jobs SET next_attempt_at=now() WHERE failures<3;`);
}
async function make(n: number, days = 40, largeInteger = false, offset = 120) {
  const code = `A${String(++sequence).padStart(5, '0')}`;
  const [{ economy_id: id }] = await sql`INSERT INTO gardens(code,state) VALUES(${code},'{"equipment":["keep"],"orders":["in-flight"],"story":"keep","inventory":42}'::jsonb) RETURNING economy_id`;
  await execute(database, `SELECT garden_record_economy(${literal(id)}::uuid,2,
    (SELECT jsonb_agg(jsonb_build_object('id','event-' || lpad(i::text,6,'0'),
      'at', CASE WHEN i%2=0 THEN 1782855000000 ELSE 1782862200000 END,
      'kind',CASE WHEN i%4=0 THEN 'transfer' WHEN i%4=1 THEN 'create' WHEN i%4=2 THEN 'consume' ELSE 'loss' END,
      'resource','petals','amount',CASE WHEN i=1 AND ${largeInteger} THEN 9007199254740993 ELSE 1 END,
      'from',CASE WHEN i%4=1 THEN 'source:test' ELSE 'shared:warehouse' END,
      'to',CASE WHEN i%4=0 THEN 'personal:a:bag' WHEN i%4=1 THEN 'shared:warehouse' ELSE 'sink:test' END,
      'actor',NULL,'reason','fixture','ref','{}'::jsonb)) FROM generate_series(1,${n}) i),
    '[{"account":"shared:warehouse","resource":"petals","amount":100}]'::jsonb,
    '[{"account":"shared:warehouse","resource":"petals","amount":100}]'::jsonb,
    (extract(epoch FROM now())*1000)::bigint,${offset});
    UPDATE garden_economy_events SET recorded_at=((now() AT TIME ZONE 'UTC')::date-${days})::timestamp AT TIME ZONE 'UTC'
      + (substring(event_id from 7)::int * interval '0.000001 seconds') WHERE garden_id=${literal(id)}::uuid;`);
  const [{ day }] = await sql`SELECT to_char(min(recorded_at) AT TIME ZONE 'UTC','YYYY-MM-DD') AS day FROM garden_economy_events WHERE garden_id=${id}::uuid`;
  return { id: id as string, day: day as string, code };
}
async function count(id: string) { const [r] = await sql`SELECT count(*)::int AS n FROM garden_economy_events WHERE garden_id=${id}::uuid`; return r.n; }
async function receipts(id: string) { return sql`SELECT * FROM garden_economy_archives WHERE garden_id=${id}::uuid`; }

// Empty runs do not PUT an empty day; concurrent and repeated requests are throttled.
assert.equal((await runArchive(sql, storage, keyring)).status, 'empty');
assert.equal((await runArchive(sql, storage, keyring)).status, 'throttled');
await ready();
const [a, b] = await Promise.all([runArchive(sql, storage, keyring), runArchive(sql, storage, keyring)]);
assert.deepEqual([a.status, b.status].sort(), ['empty', 'throttled']);
const worker = randomUUID(); await ready();
await sql`SELECT garden_archive_acquire(${worker}::uuid)`;
await assert.rejects(sql`SELECT garden_archive_next(${randomUUID()}::uuid,'existing-image-bucket','v1')`);
await execute(database, `UPDATE garden_economy_archive_control SET lease_until=now()-interval '1 second';`);
await assert.rejects(sql`SELECT garden_archive_next(${worker}::uuid,'existing-image-bucket','v1')`);
await ready();

// A whole closed ingestion day spans business days and resumes beyond a Hobby-sized invocation.
const first = await make(1251, 40, true);
const [{ hash: originalState }] = await sql`SELECT md5(state::text) AS hash FROM gardens WHERE economy_id=${first.id}::uuid`;
const [{ n: originalDaily }] = await sql`SELECT count(*)::int AS n FROM garden_economy_daily WHERE garden_id=${first.id}::uuid`;
const firstRun = await runArchive(sql, storage, keyring, { maxParts: 1 });
assert.equal(firstRun.status, 'checkpoint'); assert.equal(firstRun.parts, 1);
assert.equal(await count(first.id), 1251); assert.equal((await receipts(first.id)).length, 0);
assert.equal(Number((await archiveHealth(sql)).pending_rows), 1251);
// A verified part cannot by itself open the source deletion gate.
await assert.rejects(sql`SELECT garden_prune_economy(${first.id}::uuid,${first.day}::date)`);
for (let i = 0; i < 10 && await count(first.id); i++) { await ready(); await runArchive(sql, storage, keyring, { maxParts: 1 }); }
assert.equal(await count(first.id), 0);
const [receipt] = await receipts(first.id);
assert.ok(receipt.pruned_at); assert.equal(receipt.format_version, 1);
assert.equal((await sql`SELECT md5(state::text) AS hash FROM gardens WHERE economy_id=${first.id}::uuid`)[0].hash, originalState);
assert.equal((await sql`SELECT count(*)::int AS n FROM garden_economy_daily WHERE garden_id=${first.id}::uuid`)[0].n, originalDaily);
assert.equal((await sql`SELECT count(*)::int AS n FROM garden_economy_event_keys WHERE garden_id=${first.id}::uuid`)[0].n, 1251);
assert.equal(storage.objects.get('screenshots/keep.png')!.toString(), 'original screenshot');
await ready(); assert.equal((await runArchive(sql, storage, keyring)).status, 'empty');
const restored = await restoreArchive(target, storage, keyring, receipt.object_key, receipt.manifest_sha256);
assert.equal(restored.rows, 1251);
await restoreArchive(target, storage, keyring, receipt.object_key, receipt.manifest_sha256); // repeat restore is lossless/idempotent
assert.equal((await target`SELECT amount::text FROM garden_economy_restore_events WHERE garden_id=${first.id}::uuid AND event_id='event-000001'`)[0].amount, '9007199254740993');
assert.ok((await target`SELECT recorded_at::text AS at FROM garden_economy_restore_events WHERE garden_id=${first.id}::uuid AND event_id='event-000001'`)[0].at.includes('.000001'));
// Rebuild the long-lived per-day dimension totals from restored facts and compare every dimension.
const expected = await sql`SELECT local_day::text AS day,resource,dimensions::text AS dimensions,amount::text,event_count::text
  FROM garden_economy_daily_flows WHERE garden_id=${first.id}::uuid ORDER BY local_day,resource,dimensions`;
const actual = await target`SELECT local_day::text AS day,resource,
  jsonb_build_object('kind',kind,'from',from_account,'to',to_account,'actor',actor,'reason',reason,'ref',ref)::text AS dimensions,
  sum(amount)::text AS amount,count(*)::text AS event_count FROM garden_economy_restore_events
  WHERE garden_id=${first.id}::uuid GROUP BY local_day,resource,kind,from_account,to_account,actor,reason,ref
  ORDER BY local_day,resource,jsonb_build_object('kind',kind,'from',from_account,'to',to_account,'actor',actor,'reason',reason,'ref',ref)`;
assert.deepEqual(actual, expected);
// Independently rebuild all daily posting counters and compare the retained report.
const expectedPostings = await sql`SELECT local_day::text,account,resource,incoming::text,outgoing::text,created::text,consumed::text,lost::text,
  transferred_in::text,transferred_out::text,overflow::text,event_count::text FROM garden_economy_daily
  WHERE garden_id=${first.id}::uuid ORDER BY local_day,account,resource`;
const actualPostings = await target`SELECT local_day::text,account,resource,
  sum(CASE WHEN direction=1 THEN amount ELSE 0 END)::text AS incoming,
  sum(CASE WHEN direction=-1 THEN amount ELSE 0 END)::text AS outgoing,
  sum(CASE WHEN direction=1 AND kind IN ('create','convert-out','purchase') THEN amount ELSE 0 END)::text AS created,
  sum(CASE WHEN direction=-1 AND kind IN ('consume','convert-in','donate','purchase') THEN amount ELSE 0 END)::text AS consumed,
  sum(CASE WHEN direction=-1 AND kind='loss' THEN amount ELSE 0 END)::text AS lost,
  sum(CASE WHEN direction=1 AND kind='transfer' THEN amount ELSE 0 END)::text AS transferred_in,
  sum(CASE WHEN direction=-1 AND kind='transfer' THEN amount ELSE 0 END)::text AS transferred_out,
  '0' AS overflow,count(*)::text AS event_count FROM garden_economy_restore_events e CROSS JOIN LATERAL
  (VALUES(e.from_account,-1),(e.to_account,1)) p(account,direction)
  WHERE e.garden_id=${first.id}::uuid AND (account LIKE 'shared:%' OR account LIKE 'personal:%')
  GROUP BY local_day,account,resource ORDER BY local_day,account,resource`;
assert.deepEqual(actualPostings, expectedPostings);
await assert.rejects(restoreArchive(sql, storage, keyring, receipt.object_key, receipt.manifest_sha256), /restore_target|does not exist/);
await assert.rejects(restoreArchive(target, storage, keyring, receipt.object_key, '0'.repeat(64)), /verification/);

// Upload failure, read failure and authenticated corruption each retain every source row.
for (const failure of ['failPut', 'failGet', 'corruptGet'] as const) {
  const fixture = await make(3); await ready(); storage[failure] = true;
  await assert.rejects(runArchive(sql, storage, keyring));
  assert.equal(await count(fixture.id), 3); assert.equal((await receipts(fixture.id)).length, 0);
  storage[failure] = false; await ready();
  assert.equal((await runArchive(sql, storage, keyring)).status, 'complete');
  assert.equal(await count(fixture.id), 0);
}
// Source mutation between upload and receipt refuses pruning, even after every part was verified.
const changed = await make(5); await ready();
let changedOnce = false;
storage.afterPut = async () => {
  if (changedOnce) return; changedOnce = true;
  await execute(database, `UPDATE garden_economy_events SET reason='changed' WHERE garden_id=${literal(changed.id)}::uuid;`);
};
await assert.rejects(runArchive(sql, storage, keyring));
assert.equal(await count(changed.id), 5); assert.equal((await receipts(changed.id)).length, 0);
storage.afterPut = undefined;
// Immutable object conflict makes automatic retries stop after three failures, with no overwrite.
for (let i = 0; i < 2; i++) { await ready(); await assert.rejects(runArchive(sql, storage, keyring)); }
assert.equal(Number((await archiveHealth(sql)).paused_jobs), 1);
await ready(); assert.equal((await runArchive(sql, storage, keyring)).status, 'empty');

// Only complete ingestion days older than 30 days qualify, including UTC boundaries.
const recent = await make(2, 29); await ready();
assert.equal((await runArchive(sql, storage, keyring)).status, 'empty'); assert.equal(await count(recent.id), 2);
await assert.rejects(sql`SELECT garden_prune_economy(${recent.id}::uuid,${recent.day}::date)`);
const boundary = await make(2, 30); await ready();
assert.equal((await runArchive(sql, storage, keyring)).status, 'empty'); assert.equal(await count(boundary.id), 2);
// Late offline facts retain their old business date but enter a new ingestion bucket.
const late = await make(2, 0); await ready(); assert.equal((await runArchive(sql, storage, keyring)).status, 'empty');
assert.equal(await count(late.id), 2);
const backfill = await make(2, 45); await ready(); assert.equal((await runArchive(sql, storage, keyring)).status, 'complete');
assert.equal(await count(backfill.id), 0); assert.equal(await count(recent.id), 2); assert.equal(await count(late.id), 2);
const negativeOffset = await make(3, 46, false, -720); await ready();
assert.equal((await runArchive(sql, storage, keyring)).status, 'complete');
const [negativeReceipt] = await receipts(negativeOffset.id);
const negativeManifest = JSON.parse(decryptArchive(storage.objects.get(negativeReceipt.object_key)!, negativeReceipt.object_key, keyring).plain.toString());
assert.deepEqual([...new Set(negativeManifest.parts.map((p: { local_day: string }) => p.local_day))], ['2026-06-30']);
// Byte-based partitioning precedes the row limit; an oversized single row cannot be uploaded/pruned.
const largeRows = await make(275, 47);
await execute(database, `UPDATE garden_economy_events SET reason=repeat('X',8192) WHERE garden_id=${literal(largeRows.id)}::uuid;`);
await ready(); assert.equal((await runArchive(sql, storage, keyring, { maxParts: 1 })).status, 'checkpoint');
assert.equal(await count(largeRows.id), 275);
while (await count(largeRows.id)) { await ready(); await runArchive(sql, storage, keyring); }
const [largeReceipt] = await receipts(largeRows.id);
const largeManifest = JSON.parse(decryptArchive(storage.objects.get(largeReceipt.object_key)!, largeReceipt.object_key, keyring).plain.toString());
assert.ok(largeManifest.parts.every((p: { plain_bytes: number; event_count: number }) => p.plain_bytes <= 1024*1024 && p.event_count<=250));
const oversized = await make(1, 48);
await execute(database, `UPDATE garden_economy_events SET reason=repeat('X',1048576) WHERE garden_id=${literal(oversized.id)}::uuid;`);
for (let i=0;i<3;i++) { await ready(); await assert.rejects(runArchive(sql, storage, keyring)); }
assert.equal(await count(oversized.id),1); assert.equal((await receipts(oversized.id)).length,0);
// A nearly exhausted time budget persists its checkpoint without any R2 calls.
const budgetFixture = await make(10, 50); await ready(); let tick = 0;
const putsBefore = storage.attempts.put;
assert.equal((await runArchive(sql, storage, keyring, { now: () => tick++ === 0 ? 0 : 39_000 })).status, 'checkpoint');
assert.equal(storage.attempts.put, putsBefore); assert.equal(await count(budgetFixture.id), 10);
// A rotated active key can resume the job pinned to v1, while new jobs use v2.
await ready(); assert.equal((await runArchive(sql, storage, { current: 'v2', keys: keyring.keys })).status, 'complete');

// The manifest itself is encrypted, round-trips, and covers all parts, counts and checksums.
const manifest = JSON.parse(decryptArchive(storage.objects.get(receipt.object_key)!, receipt.object_key, keyring).plain.toString());
assert.equal(manifest.parts.reduce((n: number, p: { event_count: number }) => n + p.event_count, 0), 1251);
assert.equal(manifest.parts.length, 6); assert.equal(new Set(manifest.parts.map((p: { local_day: string }) => p.local_day)).size, 2);
assert.ok(manifest.parts.every((p: { object_key: string }) => !p.object_key.includes(first.code)));
const wrongKey = archiveKey(first.id, first.day, manifest.id, { day: manifest.parts[0].local_day, number: 999 });
assert.throws(() => decryptArchive(storage.objects.get(manifest.parts[0].object_key)!, wrongKey, keyring));
const firstPart = manifest.parts[0], originalObject = storage.objects.get(firstPart.object_key)!;
storage.objects.set(firstPart.object_key, encryptArchive(Buffer.from('corrupted\n'), firstPart.object_key, keyring).body);
await assert.rejects(restoreArchive(target, storage, keyring, receipt.object_key, receipt.manifest_sha256), /verification/);
storage.objects.set(firstPart.object_key, originalObject);
assert.equal(digest(decryptArchive(storage.objects.get(receipt.object_key)!, receipt.object_key, keyring).plain), receipt.manifest_sha256);
console.info('archive DB: migration reruns, lease fencing, checkpoints, PUT/GET faults, corruption, pruning gates, backfill, key rotation and isolated restore/daily reconciliation passed');
