import assert from 'node:assert/strict';
import { gardenGET, gardenPOST } from '../../../api/garden/index.js';
import { setIdentityStoreForTests, sha256 } from '../../../lib/game-db.js';
import type { Sql } from '../../../lib/garden-store.js';
import { PARALLEL_SITE_CAPABILITY, PROJECTS } from '../src/expansion.js';
import { HOUR, newGarden, type Garden } from '../src/sim.js';
import { runTestCheat } from '../../../lib/garden-test-tools.js';
import { HOME } from '../src/islands.js';
import { api, ApiError } from '../src/net.js';

const now = Date.now();
const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const secret = 'test-player-credential-for-site-compatibility';
const hash = await sha256(secret);
const singleSiteClient = PROJECTS.map(p => p.id).join(',');
const clientSites = `${singleSiteClient},${PARALLEL_SITE_CAPABILITY}`;
const build = process.env.VERCEL_GIT_COMMIT_SHA;
process.env.VERCEL_GIT_COMMIT_SHA = 'new-garden-build';
setIdentityStoreForTests(null);

let saved = newGarden('Shared garden', { id: first, nick: 'A' }, now);
saved.loc = null;
saved.test = true;
runTestCheat(saved, { kind: 'homeStage', state: 'lv3complete' }, now);
// Keep the normal construction rules for both sites and prepare valid scenery through the existing test fixture.
const preview = structuredClone(saved);
runTestCheat(preview, { kind: 'homeStage', state: 'lv3amenities' }, now);
saved.cleared = preview.cleared;

let version = 1, writes = 0;
const queryDatabase = async (parts: TemplateStringsArray, ...args: unknown[]) => {
  const query = parts.join('?');
  if (query.startsWith('SELECT pg_advisory_xact_lock') || query.startsWith('DELETE FROM api_rate_limits')) return [];
  if (query.startsWith('WITH buckets AS')) return [{ id: args[1] }];
  if (query.startsWith('SELECT secret_hash')) return [{ secret_hash: hash }];
  if (query.startsWith('SELECT state')) return [{ state: structuredClone(saved), version }];
  if (query.startsWith('UPDATE gardens')) {
    assert.equal(args[2], version);
    saved = JSON.parse(String(args[0])) as Garden;
    writes++;
    return [{ version: ++version, ledger: { mismatches: 0 } }];
  }
  throw new Error(`Unexpected database request: ${query}`);
};
const database = () => Object.assign(queryDatabase, {
  transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
}) as unknown as Sql;

function request(id: string, supported?: string, body?: Record<string, unknown>) {
  const headers = new Headers({ 'x-player-id': id, 'x-player-secret': secret });
  if (supported !== undefined) headers.set('x-garden-sites', supported);
  return new Request('https://garden.test/api/garden?code=ABCDEF', {
    headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify({ code: 'ABCDEF', ...body }) : undefined,
  });
}
async function expectRefresh(response: Response) {
  assert.equal(response.status, 409);
  assert.equal(response.headers.get('x-build'), 'new-garden-build');
  const reply = await response.json();
  assert.equal(reply.code, 'refresh_required');
  assert.match(reply.error, /刷新/);
  assert.equal('garden' in reply, false);
}
const act = (project: string) => ({ op: 'act', actions: [{ op: 'layStone', project }] });

try {
  const initial = await gardenGET(request(first), database);
  assert.equal(initial.status, 200);
  assert.equal((await initial.json()).garden.expansion.site, null);

  const oldOpen = await gardenPOST(request(first, undefined, act('manor_fountain')), database);
  assert.equal(oldOpen.status, 200);
  assert.equal((await oldOpen.json()).garden.expansion.site.project, 'manor_fountain');
  assert.equal((await gardenGET(request(first), database)).status, 200);
  saved.expansion.site = null;

  const beforeOpen = writes;
  await expectRefresh(await gardenPOST(request(first, undefined, act('manor_observatory')), database));
  assert.equal(writes, beforeOpen);
  assert.equal(saved.expansion.site, null);
  const newOpen = await gardenPOST(request(first, clientSites, act('manor_observatory')), database);
  assert.equal(newOpen.status, 200);
  assert.equal((await newOpen.json()).garden.expansion.site.project, 'manor_observatory');
  const before = writes;
  await expectRefresh(await gardenPOST(request(second, undefined, { op: 'join', nick: 'B' }), database));
  assert.equal(writes, before);
  assert.equal(saved.members.length, 1);
  const joined = await gardenPOST(request(second, clientSites, { op: 'join', nick: 'B' }), database);
  assert.equal(joined.status, 200);
  assert.equal(saved.members.length, 2);

  await expectRefresh(await gardenGET(request(second), database));
  await expectRefresh(await gardenGET(request(second, 'farm,manor_fountain'), database));
  await expectRefresh(await gardenPOST(request(second, undefined, act('manor_fountain')), database));
  assert.equal(writes, before + 1);
  assert.equal(Object.hasOwn(saved.expansion.site!.stones, second), false);
  const current = await gardenGET(request(second, clientSites), database);
  assert.equal(current.status, 200);
  assert.equal((await current.json()).garden.expansion.site.project, 'manor_observatory');

  // Due sites can settle offline and old tabs may still view the resulting completion record.
  saved.expansion.site!.startedAt = now - 17 * HOUR;
  saved.expansion.site!.readyAt = now - HOUR;
  const settled = await gardenGET(request(second), database);
  assert.equal(settled.status, 200);
  const { garden } = await settled.json();
  assert.equal(garden.expansion.site, null);
  assert.ok(garden.expansion.built.some((record: { project: string }) => record.project === 'manor_observatory'));

  // A deployed page still reads the legacy island level to determine this footprint.
  saved.expansion.built = saved.expansion.built.filter(record => record.project !== 'home_final_land' && record.project !== 'home_landscape');
  const home = saved.islands.find(island => island.id === HOME)!;
  home.level = 2;
  home.terrainLevel = 3;
  for (const [supported, expectedLevel] of [[undefined, 3], [clientSites, 2]] as const) {
    const response = await gardenGET(request(second, supported), database);
    assert.equal(response.status, 200);
    const { garden }: { garden: Garden } = await response.json();
    const replyHome = garden.islands.find(island => island.id === HOME)!;
    assert.equal(replyHome.terrainLevel, 3);
    assert.equal(replyHome.level, expectedLevel);
  }
  assert.equal(saved.islands.find(island => island.id === HOME)!.level, 2);

  // An old tab cannot open a concurrent job or act on a garden with both jobs active.
  saved = newGarden('Parallel construction', { id: first, nick: 'A' }, now);
  saved.loc = null;
  saved.expansion.built.push(...(['farm', 'pigsty', 'barn'] as const).map(project => ({ project, at: now, by: [first], names: ['A'] })));
  assert.equal((await gardenPOST(request(first, singleSiteClient, act('factory')), database)).status, 200);
  const beforeParallel = writes;
  await expectRefresh(await gardenPOST(request(first, singleSiteClient, act('home_land')), database));
  assert.equal(writes, beforeParallel);
  assert.equal(saved.expansion.parallelSite, undefined);
  const concurrent = await gardenPOST(request(first, clientSites, act('home_land')), database);
  assert.equal(concurrent.status, 200);
  assert.equal((await concurrent.json()).garden.expansion.parallelSite.project, 'home_land');
  await expectRefresh(await gardenGET(request(first, singleSiteClient), database));
  await expectRefresh(await gardenPOST(request(first, singleSiteClient, act('home_pond')), database));

  // Current pages also show the refresh affordance when the server cannot use a commit SHA.
  const originalFetch = globalThis.fetch;
  let refreshEvents = 0;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify({ id: second, secret }) } });
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: (event: Event) => {
    assert.equal(event.type, 'garden:stale');
    refreshEvents++;
  } });
  globalThis.fetch = async (_url, options) => {
    assert.equal(new Headers(options?.headers).get('x-garden-sites'), clientSites);
    return Response.json({ error: '请刷新页面', code: 'refresh_required' }, { status: 409 });
  };
  try {
    for (let i = 0; i < 2; i++) {
      await assert.rejects(api.get('ABCDEF'), error => error instanceof ApiError && error.code === 'refresh_required');
    }
    assert.equal(refreshEvents, 1);
  } finally {
    globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, 'localStorage');
    Reflect.deleteProperty(globalThis, 'dispatchEvent');
  }
} finally {
  setIdentityStoreForTests(undefined);
  if (build === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
  else process.env.VERCEL_GIT_COMMIT_SHA = build;
}
console.log('Garden site compatibility: old polling, joins and actions prompt refresh before receiving unsupported sites');
