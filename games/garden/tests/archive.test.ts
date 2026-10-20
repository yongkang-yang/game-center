import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { ARCHIVE_PREFIX, archiveKey, assertArchiveKey, decryptArchive, digest, encryptArchive,
  inspectLines, MAX_PLAIN_BYTES, readKeyring } from '../../../lib/garden-archive-codec.js';
import { readStorageConfig, R2ArchiveStorage } from '../../../lib/garden-archive-storage.js';
import { putAndVerify } from '../../../lib/garden-archive.js';
import { authorizeArchive, GET } from '../../../api/garden/archive.js';
import { GET as economyGET } from '../../../api/garden/economy.js';
const healthGET = (req: Request) => economyGET(new Request(req.url + (req.url.includes('?') ? '&' : '?') + 'view=archive-health', { headers: req.headers }));
import { MemoryArchiveStorage } from './archive-fixture.js';

const garden = '12345678-1234-1234-1234-123456789abc', id = 'abcdefab-abcd-abcd-abcd-abcdefabcdef';
const key = archiveKey(garden, '2026-01-01', id, { day: '2025-12-31', number: 1 });
const keyring = { current: 'v2', keys: { v1: randomBytes(32), v2: randomBytes(32) } };
const line = `{"garden_id":"${garden}","event_id":"事件:1","amount":9007199254740993,"occurred_at":"2025-12-31T23:59:59.123456+00:00"}`;
const plain = Buffer.from(line + '\n');
const encrypted = encryptArchive(plain, key, keyring, 'v1');
assert.equal(encrypted.header.algorithm, 'AES-256-GCM');
assert.equal(encrypted.header.keyVersion, 'v1');
assert.ok(!encrypted.body.includes(Buffer.from('9007199254740993')));
assert.ok(!encrypted.body.includes(Buffer.from('事件:1')));
assert.ok(!encrypted.body.includes(Buffer.from(garden)));
assert.deepEqual(decryptArchive(encrypted.body, key, keyring).plain, plain);
assert.notEqual(encryptArchive(plain, key, keyring).header.nonce, encryptArchive(plain, key, keyring).header.nonce);
assert.equal(inspectLines(plain).lines[0], line);
assert.equal(inspectLines(plain).datasetSha256, digest(`事件:1:${digest(line)}`));
assert.throws(() => decryptArchive(encrypted.body, key.replace('000001', '000002'), keyring));
assert.throws(() => decryptArchive(encrypted.body, key, { current: 'v1', keys: { v1: randomBytes(32) } }));
for (const position of [0, 4, 9, encrypted.body.length - 17, encrypted.body.length - 1]) {
  const broken = Buffer.from(encrypted.body); broken[position] ^= 1;
  assert.throws(() => decryptArchive(broken, key, keyring));
}
assert.throws(() => encryptArchive(Buffer.alloc(MAX_PLAIN_BYTES + 1), key, keyring));
assert.throws(() => inspectLines(Buffer.from(line)));
assert.throws(() => inspectLines(Buffer.from(`${line}\n${line}\n`)));
for (const bad of ['screenshots/a.png', `${ARCHIVE_PREFIX}../a`, `${ARCHIVE_PREFIX}v1/PAIR12/a`, key.replace('/v1/', '/v2/'), key + '?download=1']) assert.throws(() => assertArchiveKey(bad));
const env = { GARDEN_ARCHIVE_PREFIX: ARCHIVE_PREFIX, R2_ACCOUNT_ID: 'a'.repeat(32), R2_BUCKET_NAME: 'existing-image-bucket',
  R2_ACCESS_KEY_ID: 'dummy-test-id', R2_SECRET_ACCESS_KEY: 'dummy-test-secret' };
assert.equal(readStorageConfig(env).endpoint, `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`);
assert.equal(readStorageConfig({ ...env, R2_S3_ENDPOINT: `https://${'a'.repeat(32)}.eu.r2.cloudflarestorage.com` }).bucket, env.R2_BUCKET_NAME);
for (const bad of [{ GARDEN_ARCHIVE_PREFIX: 'images/' }, { R2_S3_ENDPOINT: 'https://public.example.test' },
  { R2_S3_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com/path` }, { R2_ACCESS_KEY_ID: '' }]) assert.throws(() => readStorageConfig({ ...env, ...bad }));
const ring = readKeyring({ GARDEN_ARCHIVE_ENCRYPTION_KEY: keyring.keys.v2.toString('base64'), GARDEN_ARCHIVE_KEY_VERSION: 'v2',
  GARDEN_ARCHIVE_DECRYPTION_KEYS: JSON.stringify({ v1: keyring.keys.v1.toString('base64') }) });
assert.deepEqual(ring.keys.v1, keyring.keys.v1);
assert.throws(() => readKeyring({ GARDEN_ARCHIVE_ENCRYPTION_KEY: 'bad' }));
const storage = new MemoryArchiveStorage();
const verified = await putAndVerify(storage, ring, key, plain, 'v1', AbortSignal.timeout(1000));
assert.equal(inspectLines(verified.plain).count, 1);
const firstBody = Buffer.from(storage.objects.get(key)!);
await putAndVerify(storage, ring, key, plain, 'v1', AbortSignal.timeout(1000));
assert.deepEqual(storage.objects.get(key), firstBody, 'retry keeps the original ciphertext/nonce');
storage.corruptGet = true;
await assert.rejects(putAndVerify(storage, ring, key, plain, 'v1', AbortSignal.timeout(1000)), /verification/);
storage.corruptGet = false;
await assert.rejects(putAndVerify(storage, ring, key, Buffer.from('changed\n'), 'v1', AbortSignal.timeout(1000)), /verification/);
assert.equal(storage.objects.get('screenshots/keep.png')!.toString(), 'original screenshot');

// Exercise real SDK serialization, retry middleware, bucket and conditional PUT against an in-process handler.
const requests: { method: string; path: string; headers: Record<string, string> }[] = [];
let wireBody = Buffer.alloc(0), tries = 0;
const sdk = new S3Client({ endpoint: 'https://r2.test', region: 'auto', forcePathStyle: true, credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' }, maxAttempts: 2,
  requestHandler: { handle: async request => {
    requests.push({ method: request.method, path: request.path, headers: request.headers });
    if (request.method === 'PUT' && ++tries === 1) return { response: { statusCode: 503, headers: {}, body: Buffer.from('<Error><Code>SlowDown</Code></Error>') } };
    if (request.method === 'PUT' && wireBody.length) return { response: { statusCode: 412, headers: {}, body: Readable.from([Buffer.from('<Error><Code>PreconditionFailed</Code></Error>')]) } };
    if (request.method === 'PUT') wireBody = Buffer.from(request.body as Uint8Array);
    return { response: { statusCode: 200, headers: { 'content-length': String(wireBody.length) }, body: Readable.from([request.method === 'GET' ? wireBody : Buffer.alloc(0)]) } };
  } } });
const r2 = new R2ArchiveStorage(env.R2_BUCKET_NAME, sdk);
await r2.put(key, encrypted.body, AbortSignal.timeout(5000));
assert.deepEqual(await r2.get(key, AbortSignal.timeout(5000)), encrypted.body);
assert.deepEqual(r2.attempts, { put: 2, get: 1 });
await r2.put(key, Buffer.from('replacement must not be written'), AbortSignal.timeout(5000));
assert.deepEqual(await r2.get(key, AbortSignal.timeout(5000)), encrypted.body, 'SDK 412 recovery keeps original object');
assert.ok(requests.every(r => r.path === `/${env.R2_BUCKET_NAME}/${key}`));
assert.ok(requests.filter(r => r.method === 'PUT').every(r => r.headers['if-none-match'] === '*' && r.headers['content-type'] === 'application/octet-stream'));
assert.ok(requests.every(r => !('x-amz-acl' in r.headers) && !('content-encoding' in r.headers)));
await assert.rejects(r2.put('screenshots/keep.png', encrypted.body, AbortSignal.timeout(1000)));
await assert.rejects(r2.get('screenshots/keep.png', AbortSignal.timeout(1000)));
sdk.destroy();

const previous = { CRON_SECRET: process.env.CRON_SECRET, GARDEN_ARCHIVE_ENABLED: process.env.GARDEN_ARCHIVE_ENABLED,
  VERCEL_ENV: process.env.VERCEL_ENV, GARDEN_LEDGER_ADMIN_TOKEN: process.env.GARDEN_LEDGER_ADMIN_TOKEN };
process.env.CRON_SECRET = 'c'.repeat(40); process.env.GARDEN_LEDGER_ADMIN_TOKEN = 'a'.repeat(40);
const request = (token = 'c'.repeat(40), query = '') => new Request(`https://garden.test/api/garden/archive${query}`, { headers: { authorization: `Bearer ${token}` } });
try {
  delete process.env.GARDEN_ARCHIVE_ENABLED;
  process.env.VERCEL_ENV = 'production';
  assert.throws(() => authorizeArchive(request()), /disabled/);
  assert.equal((await GET(request())).status, 503);
  process.env.GARDEN_ARCHIVE_ENABLED = 'true'; process.env.VERCEL_ENV = 'preview';
  assert.throws(() => authorizeArchive(request()), /disabled/);
  process.env.VERCEL_ENV = 'production';
  authorizeArchive(request());
  assert.throws(() => authorizeArchive(request('player-secret')));
  assert.throws(() => authorizeArchive(request('a'.repeat(40))));
  assert.throws(() => authorizeArchive(request('c'.repeat(40), '?prefix=images/')));
  assert.equal((await GET(request('bad'))).status, 403);
  assert.equal((await healthGET(request())).status, 403, 'cron token grants no administrator health access');
  delete process.env.CRON_SECRET;
  assert.equal((await GET(request())).status, 503);
} finally {
  for (const [name, value] of Object.entries(previous)) { if (value == null) delete process.env[name]; else process.env[name] = value; }
}
console.info('archive: encryption, rotation, corruption, lossless rows, namespace, SDK retry/conditional PUT and authorization passed');
