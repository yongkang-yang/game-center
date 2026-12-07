import assert from 'node:assert/strict';
import { neonConfig } from '@neondatabase/serverless';
import { GET as gardenGET, POST as gardenPOST } from '../../../api/garden/index.js';
import { GET as gardenHealth } from '../../../api/garden/health.js';
import { GET as wishesGET, POST as wishesPOST } from '../../../api/garden/wishes.js';
import { GET as shapelineGET, PUT as shapelinePUT } from '../../../api/shapeline/save.js';
import { GET as woodslideGET, POST as woodslidePOST } from '../../../api/woodslide/save.js';
import { API_LIMITS } from '../../../lib/api-rate-limits.js';
import { setIdentityStoreForTests, sha256 } from '../../../lib/game-db.js';
import { MemoryStore } from '../../../lib/identity-memory-store.js';
import { join, newGarden, type Garden } from '../src/sim.js';

type Bucket = { key: string; max: number; windowMs: number };
type Query = { query: string; params: string[] };

let now = Date.now();
const admin = 'ledger-admin-test-token-000000000000';
const databases = new Map(['garden', 'shapeline', 'woodslide', 'identity'].map((name) => [name, {
  name, players: new Map<string, string>(), gardens: new Map<string, { state: Garden; version: number }>(),
  saves: new Map<string, number>(), limits: new Map<string, { key: string; expiry: number }[]>(),
}]));
type Db = NonNullable<ReturnType<typeof databases.get>>;
const gardenDb = databases.get('garden')!;
let probes = 0, issues = 0, queries = 0;

function execute(db: Db, { query, params }: Query) {
  const [a, b, c, d, e] = params;
  if (query.startsWith('SELECT pg_advisory_xact_lock')) return [];
  if (query.startsWith('DELETE FROM api_rate_limits')) {
    if (params.length) db.limits.delete(a);
    else for (const [id, rows] of db.limits) if (rows.every((r) => r.expiry <= now)) db.limits.delete(id);
    return [];
  }
  if (query.startsWith('WITH buckets AS')) {
    const buckets = JSON.parse(a) as Bucket[];
    const rows = [...db.limits.values()].flat();
    if (buckets.some(({ key, max }) => rows.filter((r) => r.key === key && r.expiry > now).length >= max)) return [];
    db.limits.set(b, buckets.map(({ key, windowMs }) => ({ key, expiry: now + windowMs })));
    return buckets.map(() => ({ id: b }));
  }
  if (query.startsWith('SELECT current_database()')) {
    return [{ db: db.name, players: db.players.size, ...(db === gardenDb ? { gardens: db.gardens.size } : { saves: db.saves.size }) }];
  }
  if (query.startsWith('SELECT secret_hash')) return db.players.has(a) ? [{ secret_hash: db.players.get(a) }] : [];
  if (query.startsWith('INSERT INTO players')) {
    if (!db.players.has(a)) db.players.set(a, b);
    return [];
  }
  if (query.startsWith('SELECT code, state')) return []; // The registration test only checks status.
  if (query.startsWith('SELECT state, version')) return db.gardens.has(a) ? [db.gardens.get(a)!] : [];
  if (query.startsWith('INSERT INTO gardens')) {
    if (db.gardens.has(a)) return [];
    db.gardens.set(a, { state: JSON.parse(b), version: 1 });
    return [{ code: a }];
  }
  if (query.startsWith('UPDATE gardens')) {
    const row = db.gardens.get(b);
    if (!row || row.version !== Number(c)) return [];
    db.gardens.set(b, { state: JSON.parse(a), version: row.version + 1 });
    return [{ version: row.version + 1, ledger: { mismatches: 0 } }];
  }
  if (query.startsWith('SELECT 1 FROM saves')) return db.saves.has(`${a}:${b}`) ? [{ exists: 1 }] : [];
  if (query.startsWith('INSERT INTO saves')) {
    const key = `${a}:${b}`, previous = db.saves.get(key);
    if (previous !== undefined && previous > Number(e)) return [];
    db.saves.set(key, Number(e));
    return [{ saved_at: Number(e) }];
  }
  throw new Error(`Unexpected SQL: ${query}`);
}

function neonResult(rows: Record<string, unknown>[]) {
  const keys = Object.keys(rows[0] ?? {});
  const typeId = (v: unknown) => typeof v === 'number' ? 23 : typeof v === 'object' ? 3802 : 25;
  return {
    fields: keys.map((name) => ({ name, dataTypeID: typeId(rows[0][name]) })),
    rows: rows.map((row) => keys.map((key) => typeof row[key] === 'object' ? JSON.stringify(row[key]) : String(row[key]))),
  };
}

const vars = ['GARDEN_DATABASE_URL', 'SHAPELINE_DATABASE_URL', 'WOODSLIDE_DATABASE_URL', 'IDENTITY_DATABASE_URL', 'GARDEN_LEDGER_ADMIN_TOKEN', 'GITHUB_TOKEN'];
const env = new Map(vars.map((key) => [key, process.env[key]]));
const originals = { fetch, neonFetch: neonConfig.fetchFunction, info: console.info };
const player = () => ({ id: crypto.randomUUID(), secret: crypto.randomUUID() });
type Player = ReturnType<typeof player>;
const owner = player(), partner = player(), outsider = player();
const makeRequest = (path: string, who: Player, ip: string, body?: unknown, method = body ? 'POST' : 'GET') =>
  new Request(`https://garden.test${path}`, {
    method, headers: { 'x-player-id': who.id, 'x-player-secret': who.secret, 'x-forwarded-for': ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function expect(response: Promise<Response>, status: number) {
  const res = await response, body = await res.json();
  assert.equal(res.status, status, JSON.stringify(body));
  return body;
}

try {
  for (const name of ['garden', 'shapeline', 'woodslide']) {
    process.env[`${name.toUpperCase()}_DATABASE_URL`] = `postgres://fixture:fake@localhost/${name}`;
  }
  setIdentityStoreForTests(null);
  process.env.GARDEN_LEDGER_ADMIN_TOKEN = admin;
  process.env.GITHUB_TOKEN = 'fixture-token';
  console.info = () => {}; // Suppress routine ledger timings for the fixture garden writes.
  neonConfig.fetchFunction = async (_url: string, init: RequestInit) => {
    const connection = new Headers(init.headers).get('neon-connection-string')!;
    const db = databases.get(new URL(connection).pathname.slice(1))!;
    const batch = JSON.parse(String(init.body)) as Query | { queries: Query[] };
    const run = (q: Query) => { queries++; return neonResult(execute(db, q)); };
    if (!('queries' in batch)) return Response.json(run(batch));
    const locks = batch.queries.filter((q) => q.query.startsWith('SELECT pg_advisory_xact_lock'));
    const buckets = JSON.parse(batch.queries.at(-1)!.params[0]) as Bucket[];
    assert.deepEqual(locks.map((q) => q.params[0]), buckets.map(({ key }) => key).sort());
    assert.ok(buckets.every(({ key }) => /^[0-9a-f]{64}$/.test(key)));
    assert.equal(new Headers(init.headers).get('neon-batch-isolation-level'), 'ReadCommitted');
    return Response.json({ results: batch.queries.map(run) });
  };
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.github\.com\/repos\/.+\/issues/);
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fixture-token');
    if (init?.method === 'POST') {
      const post = JSON.parse(String(init.body));
      if (post.title === '[问题] Test bug') {
        assert.deepEqual(post, {
          title: '[问题] Test bug', body: 'Test details\n\n---\n来自 Duet Garden 游戏内问题反馈', labels: ['bug', 'garden'],
        });
      } else {
        assert.deepEqual(post, {
          title: 'Test wish', body: '（没有补充说明）\n\n---\n来自 Duet Garden 游戏内许愿板', labels: ['wish', 'garden'],
        });
      }
      issues++;
      return Response.json({ number: issues, html_url: `https://github.test/issues/${issues}`, state: 'open', labels: [] });
    }
    probes++;
    return Response.json([]);
  };

  const healthRoutes = [
    [gardenHealth, '/api/garden/health', 'garden', 'gardens'],
    [shapelineGET, '/api/shapeline/health', 'shapeline', 'saves'],
    [shapelineGET, '/api/shapeline/save?view=health', 'shapeline', 'saves'],
    [woodslideGET, '/api/woodslide/health', 'woodslide', 'saves'],
    [woodslideGET, '/api/woodslide/save?view=health', 'woodslide', 'saves'],
  ] as const;
  for (const [handler, path, database, count] of healthRoutes) {
    const request = (token?: string) => new Request(`https://garden.test${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const before = { queries, probes };
    assert.deepEqual(await expect(handler(request()), 200), { ok: true });
    assert.deepEqual(await expect(handler(request(admin.slice(0, -1) + '1')), 200), { ok: true });
    assert.deepEqual({ queries, probes }, before);
    const details = await expect(handler(request(admin)), 200);
    assert.equal(details.database, database);
    assert.equal(details.players, 0);
    assert.equal(details[count], 0);
    if (database === 'garden') {
      assert.equal(details.github, 'ok');
      assert.equal('plane' in details, false);
      assert.equal('planeWebhook' in details, false);
    }
  }
  assert.equal(probes, 1);

  const code = 'ABCDEF', missing = 'ZZZZZZ', ip = '192.0.2.1';
  const garden = newGarden('API fixture', { id: owner.id, nick: 'Owner' }, now);
  garden.loc = null;
  join(garden, { id: partner.id, nick: 'Partner' }, now);
  gardenDb.gardens.set(code, { state: garden, version: 1 });
  const joinGarden = (code: string, who = outsider, from = ip) =>
    gardenPOST(makeRequest('/api/garden', who, from, { op: 'join', code }));
  const lookup = (code: string, who: Player, from = ip) =>
    gardenGET(makeRequest(`/api/garden?code=${code}`, who, from));
  const missingCode = await expect(joinGarden(missing), 404);
  assert.deepEqual(await expect(joinGarden(code), 404), missingCode);
  assert.deepEqual(await expect(lookup(code, outsider), 404), missingCode);
  assert.deepEqual(await expect(wishesGET(makeRequest(`/api/garden/wishes?code=${code}`, outsider, ip)), 404), missingCode);
  assert.deepEqual(await expect(gardenPOST(makeRequest('/api/garden', outsider, ip, { op: 'act', code })), 404), missingCode);
  for (let i = 0; i < API_LIMITS.gardenCode.max + 1; i++) await expect(joinGarden(code, owner), 200);
  // lookups by non-members never count; the two failed joins above do
  for (let i = 0; i < API_LIMITS.gardenCode.max; i++) await expect(lookup(missing, outsider), 404);
  for (let i = 2; i < API_LIMITS.gardenCode.max; i++) await expect(joinGarden(missing), 404);
  await expect(joinGarden(code, owner), 429);
  await expect(joinGarden(missing), 429);
  await expect(lookup(code, owner), 200); // members are never limited
  await expect(gardenPOST(makeRequest('/api/garden', owner, ip, { op: 'act', code })), 200);
  await expect(joinGarden(code, owner, '192.0.2.2'), 200);
  now += API_LIMITS.gardenCode.windowMs + 1;
  await expect(joinGarden(code, owner), 200);
  const burst = await Promise.all(Array.from({ length: API_LIMITS.gardenCode.max + 5 }, () => joinGarden(missing, outsider, '192.0.2.9')));
  assert.equal(burst.filter((r) => r.status === 404).length, API_LIMITS.gardenCode.max); // concurrent guesses cannot overshoot
  assert.equal(burst.filter((r) => r.status === 429).length, 5);

  const register = (who: Player) => gardenGET(makeRequest('/api/garden?mine=1', who, '192.0.2.3'));
  const registered = player();
  await expect(register(registered), 200);
  for (let i = 1; i < API_LIMITS.playerRegistration.max; i++) await expect(register(player()), 200);
  await expect(register(player()), 429);
  await expect(register(registered), 200);
  const create = () => gardenPOST(makeRequest('/api/garden', owner, '192.0.2.4', { op: 'create', name: 'Creation fixture' }));
  for (let i = 0; i < API_LIMITS.gardenCreation.max; i++) await expect(create(), 200);
  await expect(create(), 429);

  for (const [slug, handler, method] of [['woodslide', woodslidePOST, 'POST'], ['shapeline', shapelinePUT, 'PUT']] as const) {
    const write = (slot: number, savedAt = 10) => handler(makeRequest(`/api/${slug}/save`, owner, '192.0.2.5', {
      slot, savedAt, data: { v: 1, level: 2 },
    }, method));
    for (let i = 0; i < API_LIMITS.saveRegistration.max; i++) await expect(write(i), 200);
    await expect(write(API_LIMITS.saveRegistration.max), 429);
    assert.equal((await expect(write(0, 11), 200)).stored, true);
    assert.equal((await expect(write(0, 9), 200)).stored, false);
    assert.equal(databases.get(slug)!.saves.size, API_LIMITS.saveRegistration.max);
  }

  const wish = (who: Player, code: string, from = '192.0.2.6') =>
    wishesPOST(makeRequest('/api/garden/wishes', who, from, { code, title: 'Test wish' }));
  await expect(wishesPOST(makeRequest('/api/garden/wishes', owner, ip, { code })), 400);
  // An older client can still send device details. The API only forwards the submitted title and body.
  await expect(wishesPOST(makeRequest('/api/garden/wishes', owner, ip, {
    code, kind: 'bug', title: 'Test bug', body: 'Test details',
    info: { build: 'abc123', ua: 'Example browser', screen: '1024×768', at: '2026-12-01T10:00:00Z' },
  })), 200);
  for (let i = 1; i < API_LIMITS.wishPlayer.max; i++) await expect(wish(owner, code), 200);
  await expect(wish(owner, code, '192.0.2.7'), 429);
  assert.equal(issues, API_LIMITS.wishPlayer.max);

  const remaining = API_LIMITS.wishGlobal.max - API_LIMITS.wishPlayer.max;
  const senders = Array.from({ length: remaining + 1 }, (_, i) => {
    const who = player(), code = `WISH${(i + 36).toString(36).toUpperCase()}`;
    gardenDb.gardens.set(code, { state: newGarden('Wish fixture', { id: who.id, nick: 'Sender' }, now), version: 1 });
    return { who, code, ip: `198.51.100.${i + 1}` };
  });
  const submitted = await Promise.all(senders.map(({ who, code, ip }) => wish(who, code, ip)));
  assert.equal(submitted.filter((r) => r.status === 200).length, remaining);
  assert.equal(submitted.filter((r) => r.status === 429).length, 1);
  assert.equal(issues, API_LIMITS.wishGlobal.max);
  now += API_LIMITS.wishGlobal.windowMs + 1;
  await expect(wish(owner, code), 200);

  process.env.IDENTITY_DATABASE_URL = 'postgres://fixture:fake@localhost/identity';
  setIdentityStoreForTests(new MemoryStore());
  for (let i = 0; i < API_LIMITS.playerRegistration.max; i++) await expect(register(player()), 200);
  const firstSave = (who: Player) => woodslidePOST(makeRequest('/api/woodslide/save', who, '192.0.2.3', { data: { v: 1 } }));
  await expect(firstSave(player()), 429);
  assert.equal(databases.get('woodslide')!.players.size, 1);
  assert.equal(gardenDb.players.get(registered.id), await sha256(registered.secret));
  await expect(firstSave(registered), 200); // A legacy player can migrate even after reaching the registration cap.

  // Legacy wishes without source='github' keep their saved state with no external call; GitHub wishes still sync.
  const wishRow = gardenDb.gardens.get(code)!;
  wishRow.state.wishes.unshift({
    id: 'legacy-1', title: 'Legacy wish', body: '', by: owner.id, at: 1, issueId: 'old-uuid', identifier: 'DUET-1',
    url: 'https://example.test/DUET-1', state: 'In Progress', stateType: 'started', checkedAt: 0,
  });
  const ghWish = wishRow.state.wishes.find((w) => w.source === 'github')!;
  ghWish.checkedAt = 0;
  const fetchedUrls: string[] = [];
  globalThis.fetch = async (url, init) => {
    fetchedUrls.push(String(url));
    assert.match(String(url), new RegExp(`/issues/${ghWish.issueId}$`));
    assert.equal(init?.method ?? 'GET', 'GET');
    return Response.json({ number: Number(ghWish.issueId), html_url: ghWish.url, state: 'open', state_reason: null, labels: [{ name: 'planned' }] });
  };
  const synced = await expect(wishesGET(makeRequest(`/api/garden/wishes?code=${code}`, owner, ip)), 200);
  assert.equal(fetchedUrls.length, 1);
  assert.equal(synced.wishes.find((w: { id: string }) => w.id === 'legacy-1').state, 'In Progress');
  assert.equal(synced.wishes.find((w: { id: string }) => w.id === ghWish.id).state, '计划中');

  console.log('API abuse limits: shared code failures, creation quotas, liveness, authenticated health and wish caps passed');
} finally {
  for (const [key, value] of env) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  globalThis.fetch = originals.fetch;
  neonConfig.fetchFunction = originals.neonFetch;
  console.info = originals.info;
  setIdentityStoreForTests(undefined);
}
