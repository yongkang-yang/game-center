// Exercise the real HTTP boundary and CAS writer against an isolated in-memory SQL adapter.
import assert from 'node:assert/strict';
import { operatorPOST } from '../../../api/garden/operator.js';
import { newGarden, applyAll, type Garden } from '../src/sim.js';
import { runTestCheat } from '../../../lib/garden-test-tools.js';
import { accountBalances } from '../../../lib/garden-ledger.js';
import { load, type Sql } from '../../../lib/garden-store.js';
import { setIdentityStoreForTests, sha256 } from '../../../lib/game-db.js';
import type { TestCheat } from '../src/test-garden.js';
import type { LedgerEvent } from '../src/economy.js';
import { capacity, usedSP, reservedSP, have } from '../src/materials.js';
import { settleFreight } from '../src/lighthouse-freight.js';
import { settleRailway } from '../src/railway.js';
import { availableProjects } from '../src/expansion.js';

const at = Date.UTC(2026, 9, 18, 12), token = 'operator-test-token-000000000000';
const saved = process.env.GARDEN_OPERATOR_TOKEN, realNow = Date.now;
Date.now = () => at;
let garden = newGarden('test', { id: 'a', nick: 'A' }, at), version = 1;
let queries = 0, writes = 0, conflict = false;
let committed: LedgerEvent[] = [];
const postings = new Map<string, number>();
const key = (account: string, resource: string) => JSON.stringify([account, resource]);
function reset(test: unknown = true) {
  garden = newGarden('test', { id: 'a', nick: 'A' }, at);
  if (test !== undefined) garden.test = test as boolean;
  version = 1; queries = 0; writes = 0; committed = []; postings.clear();
  for (const b of accountBalances(garden)) postings.set(key(b.account, b.resource), b.amount);
}
const sql = (async (parts: TemplateStringsArray, ...values: unknown[]) => {
  queries++;
  const text = parts.join('?');
  if (text.startsWith('SELECT state')) return values[0] === 'ABCDEF' ? [{ state: structuredClone(garden), version }] : [];
  if (text.startsWith('UPDATE gardens')) {
    writes++;
    if (conflict) { conflict = false; return []; }
    const next = JSON.parse(values[0] as string) as Garden;
    assert.equal(values[2], version);
    const events = JSON.parse(values[3] as string) as LedgerEvent[];
    const ids = new Set(committed.map((e) => e.id));
    for (const event of events) {
      assert(!ids.has(event.id), `duplicate committed event: ${event.id}`); ids.add(event.id);
      if (event.kind === 'overflow') continue;
      for (const [account, sign] of [[event.from, -1], [event.to, 1]] as const) {
        if (!account || account.startsWith('source:') || account.startsWith('sink:')) continue;
        const k = key(account, event.resource);
        postings.set(k, (postings.get(k) ?? 0) + sign * event.amount);
      }
    }
    const actual = new Map(accountBalances(next).map((b) => [key(b.account, b.resource), b.amount]));
    for (const k of new Set([...actual.keys(), ...postings.keys()]))
      assert.equal(postings.get(k) ?? 0, actual.get(k) ?? 0, `fixture and business events reconcile: ${k}`);
    committed.push(...events); garden = next; version++;
    return [{ version, ledger: { mismatches: 0 } }];
  }
  if (text.includes('garden_economy_accounts')) {
    assert(text.includes("g.state->'test'='true'::jsonb")); assert.deepEqual(values, ['ABCDEF']);
    return [{ account: 'shared:petals', resource: 'petals', discrepancy: 0 }];
  }
  if (text.includes('garden_economy_events')) {
    assert(text.includes("g.state->'test'='true'::jsonb")); assert.deepEqual(values, ['ABCDEF']);
    return [{ event_id: 'test-event' }];
  }
  throw new Error(`Unexpected SQL: ${text}`);
}) as unknown as Sql;
const req = (body: unknown, auth: string | null = token) => new Request('https://garden.test/api/garden/operator', {
  method: 'POST', body: JSON.stringify(body), headers: auth === null ? {} : { 'x-operator-token': auth },
});
async function post(body: unknown, auth: string | null = token) {
  return operatorPOST(req(body, auth), () => sql);
}
async function cheat(c: TestCheat) {
  const response = await post({ op: 'cheat', code: 'ABCDEF', cheat: c });
  const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
  return body.message as string;
}
try {
  reset();
  delete process.env.GARDEN_OPERATOR_TOKEN;
  assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: { kind: 'petals' } })).status, 404);
  process.env.GARDEN_OPERATOR_TOKEN = 'short';
  assert.equal((await post({ op: 'inspectTest', code: 'ABCDEF' })).status, 404);
  process.env.GARDEN_OPERATOR_TOKEN = token;
  for (const op of ['cheat', 'inspectTest']) for (const auth of [null, 'wrong'])
    assert.equal((await post({ op, code: 'ABCDEF', cheat: { kind: 'petals' } }, auth)).status, 401);
  assert.equal((await operatorPOST(new Request('https://garden.test', { method: 'POST',
    headers: { 'x-player-id': 'a', 'x-player-secret': 'p'.repeat(40) },
    body: JSON.stringify({ op: 'inspectTest', code: 'ABCDEF' }) }), () => sql)).status, 401);
  assert.equal(queries, 0, 'unauthorized requests never connect to a database');
  for (const body of [null, [], {}, { op: 'unknown' }, { op: 'cheat' }, { op: 'cheat', cheat: null },
    { op: 'cheat', cheat: { kind: 'unknown' } }, { op: 'cheat', cheat: { kind: 'weather', state: '__proto__' } },
    { op: 'cheat', cheat: { kind: 'skip', hours: '24' } }, { op: 'cheat', cheat: { kind: 'skip', hours: 1.2 } }])
    assert.equal((await post(body)).status, 400);
  assert.equal(queries, 0, 'malformed actions rejected before database access');
  assert.equal((await operatorPOST(new Request('https://garden.test', { method: 'POST', headers: { 'x-operator-token': token }, body: '{' }), () => sql)).status, 400);
  assert.equal((await post({ op: 'x', payload: 'a'.repeat(4001) })).status, 413);

  const lv3Preview = { op: 'cheat', code: 'ABCDEF', cheat: { kind: 'homeStage', state: 'lv3ready' } };
  assert.equal((await post(lv3Preview, null)).status, 401);
  assert.equal((await post(lv3Preview, 'wrong')).status, 401);
  assert.equal(queries, 0);

  // Deletion requires both credentials, the original creator, and a strict test flag.
  setIdentityStoreForTests(null);
  const creator = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const secret = 'fixture-player-secret'.repeat(2);
  const secretHash = await sha256(secret);
  let state: { test?: unknown; members?: { id: string }[]; deletedTest?: boolean } = {
    test: true, members: [{ id: creator }, { id: other }],
  };
  let deletions = 0;
  const deleteSql = (async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const query = parts.join('?');
    if (query.startsWith('SELECT secret_hash')) return [{ secret_hash: secretHash }];
    if (query.startsWith('SELECT state, version')) {
      assert.match(query, /state->'deletedTest' IS DISTINCT FROM 'true'::jsonb/);
      return state.deletedTest ? [] : [{ state, version: 1 }];
    }
    assert.match(query, /SET state = '{"deletedTest":true}'::jsonb,/);
    assert.match(query, /version = version \+ 1/);
    assert.match(query, /WHERE code = \? AND state->'test' = 'true'::jsonb AND state#>>'\{members,0,id\}' = \?/);
    if (values[0] !== 'ABCDEF' || state.test !== true || values[1] !== state.members?.[0]?.id) return [];
    state = { deletedTest: true };
    deletions++;
    return [{ code: 'ABCDEF' }];
  }) as unknown as Sql;
  const remove = (player = creator, playerSecret = secret, pairCode = 'ABCDEF', auth = token) =>
    operatorPOST(new Request('https://garden.test/api/garden/operator', {
      method: 'POST', body: JSON.stringify({ op: 'deleteTest', code: pairCode }),
      headers: { 'x-operator-token': auth, 'x-player-id': player, 'x-player-secret': playerSecret },
    }), () => deleteSql);
  try {
    assert.equal((await remove(creator, secret, 'ABCDEF', 'wrong')).status, 401);
    assert.equal((await remove(creator, 'wrong'.repeat(8))).status, 401);
    assert.equal((await remove(creator, secret, 'ABCDEF!')).status, 400);
    assert.equal((await remove(other)).status, 404);
    assert.equal((await remove(creator, secret, 'NOPQRS')).status, 404);
    for (const flag of [false, 'true', undefined]) {
      state.test = flag;
      assert.equal((await remove()).status, 404);
    }
    assert.equal(deletions, 0);
    state.test = true;
    assert.equal((await remove()).status, 200);
    assert.deepEqual(state, { deletedTest: true });
    await assert.rejects(load(deleteSql, 'ABCDEF'), { status: 404 });
    assert.equal((await remove()).status, 404);
    assert.equal(deletions, 1);
  } finally { setIdentityStoreForTests(undefined); }

  const actions: TestCheat[] = [
    ...(['lv3ready', 'lv3land', 'lv3complete', 'lv3amenities'] as const).map(state => ({ kind: 'homeStage' as const, state })),
    { kind: 'homeStage', state: 'land' }, { kind: 'homeStage', state: 'pond' }, { kind: 'homeStage', state: 'complete' },
    { kind: 'volcano', level: 1 }, { kind: 'volcano', level: 3 },
    { kind: 'petals' }, { kind: 'materials' }, { kind: 'buildNext' }, { kind: 'finishSite' }, { kind: 'maxLevels' },
    { kind: 'skip', hours: 24 }, { kind: 'advanceMinute' }, { kind: 'weather', state: 'thunder' },
    { kind: 'lighthouseFuel', state: 'empty' }, { kind: 'freight', state: 'storm' }, { kind: 'freight', state: 'outage' },
    { kind: 'railway', state: 'load' }, { kind: 'railway', state: 'produce' }, { kind: 'railway', state: 'advance' },
    { kind: 'warehouse', state: 'empty' }, { kind: 'warehouse', state: 'full' }, { kind: 'warehouse', state: 'delivery' },
  ];
  for (const flag of [undefined, false, 'true', 1]) {
    reset(flag ?? false); if (flag === undefined) delete garden.test; const before = structuredClone(garden);
    for (const action of actions) {
      assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: action })).status, 403);
      assert.deepEqual(garden, before);
    }
    assert.equal((await post({ op: 'inspectTest', code: 'ABCDEF' })).status, 403);
    assert.equal(writes, 0, 'ordinary gardens are refused before normalize or UPDATE');
  }
  reset();
  await cheat({ kind: 'homeStage', state: 'lv3ready' });
  assert.ok(availableProjects(garden).some(p => p.id === 'home_final_land'));
  assert.equal(garden.expansion.site, null);
  await cheat({ kind: 'homeStage', state: 'lv3land' });
  assert.ok(availableProjects(garden).some(p => p.id === 'home_landscape'));
  await cheat({ kind: 'homeStage', state: 'lv3complete' });
  assert.ok(availableProjects(garden).some(p => p.id === 'manor_observatory'));
  await cheat({ kind: 'homeStage', state: 'lv3amenities' });
  assert.ok(garden.expansion.built.some(b => b.project === 'manor_observatory'));

  reset();
  assert.equal((await post({ op: 'cheat', code: 'ZZZZZZ', cheat: { kind: 'petals' } })).status, 404);
  assert.equal((await post({ op: 'inspectTest', code: 'ZZZZZZ' })).status, 404);
  const before = structuredClone(garden);
  assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: { kind: 'railway', state: 'load' } })).status, 400);
  assert.deepEqual(garden, before); assert.equal(writes, 0);
  assert.throws(() => runTestCheat(garden, { kind: 'warehouse', state: 'bogus' }, at));
  assert.deepEqual(garden, before);
  // The normal player action API cannot invoke operator cheats.
  const playerCopy = structuredClone(garden);
  applyAll(playerCopy, [{ op: 'cheat', cheat: { kind: 'petals' } } as never], 'a', at);
  assert.equal(playerCopy.petals, garden.petals, 'player actions cannot mint test resources');

  // The losing optimistic attempt must discard its fixture and business event buffer.
  conflict = true; await cheat({ kind: 'petals' });
  assert.equal(writes, 2); assert.equal(committed.filter((e) => e.reason === 'operator-test-setup').length, 1);
  await cheat({ kind: 'petals' });
  await cheat({ kind: 'materials' }); await cheat({ kind: 'maxLevels' });
  for (const state of ['empty', 'low', 'full'] as const) {
    await cheat({ kind: 'lighthouseFuel', state }); await cheat({ kind: 'lighthouseFuel', state });
    assert.equal(garden.lighthouse.fuel, state === 'full' ? 100 : state === 'low' ? 1 : 0);
  }
  for (const state of ['clear', 'thunder'] as const) {
    await cheat({ kind: 'weather', state }); assert.equal(garden.weather!.kind, state);
    assert.equal(garden.lighthouse.weather!.station, 'operator-test');
  }
  for (let i = 0; i < 2; i++) {
    const result = await cheat({ kind: 'freight', state: 'storm' }); assert.match(result, /永久货损/);
    const v = garden.freight.voyages.at(-1)!;
    assert.equal((v.accident!.lost.wood ?? 0) + v.unloaded.wood!, 40);
    assert.equal(reservedSP(garden.freight.depots[v.route.to]), 0);
    const freight = JSON.stringify(garden.freight);
    settleFreight(garden, garden.lighthouse.settledAt); assert.equal(JSON.stringify(garden.freight), freight);
    await cheat({ kind: 'freight', state: 'outage' });
    assert.equal(garden.lighthouse.fuel, 0);
    assert.equal(garden.freight.voyages.at(-1)!.unloaded.wood, 40);
    assert.ok(committed.some((e) => e.kind === 'loss' && e.reason === 'freight-accident'));
  }
  await cheat({ kind: 'warehouse', state: 'empty' });
  await cheat({ kind: 'warehouse', state: 'delivery' }); assert.equal(reservedSP(garden.warehouse), 16);
  await cheat({ kind: 'warehouse', state: 'full' });
  assert.equal(usedSP(garden.warehouse) + reservedSP(garden.warehouse), capacity(garden.warehouse));
  await cheat({ kind: 'warehouse', state: 'full' });
  const full = structuredClone(garden), w = writes;
  assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: { kind: 'warehouse', state: 'delivery' } })).status, 400);
  assert.deepEqual(garden, full); assert.equal(writes, w);
  await cheat({ kind: 'warehouse', state: 'empty' }); assert.equal(reservedSP(garden.warehouse), 16);
  await cheat({ kind: 'advanceMinute' }); assert.equal(reservedSP(garden.warehouse), 0); assert.equal(have(garden.warehouse, 'wood'), 8);
  await cheat({ kind: 'advanceMinute' }); assert.equal(have(garden.warehouse, 'wood'), 8, 'no duplicate arrival');

  // The expansion order now includes the home and runway/harbor projects; build until the sawmill exists (bounded).
  for (let i = 0; i < 16 && !garden.expansion.built.some((b) => b.project === 'sawmill'); i++) await cheat({ kind: 'buildNext' });
  assert(garden.expansion.built.some((b) => b.project === 'sawmill'), 'sawmill built');
  for (let i = 0; i < 2; i++) {
    await cheat({ kind: 'railway', state: 'load' }); assert.equal(garden.railway.trip!.cargo.wood, 8);
    const inFlight = structuredClone(garden), previousWrites = writes;
    assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: { kind: 'railway', state: 'load' } })).status, 400);
    assert.deepEqual(garden, inFlight); assert.equal(writes, previousWrites);
    await cheat({ kind: 'railway', state: 'advance' });
    await cheat({ kind: 'railway', state: 'produce' });
    const queued = structuredClone(garden);
    assert.equal((await post({ op: 'cheat', code: 'ABCDEF', cheat: { kind: 'railway', state: 'produce' } })).status, 400);
    assert.deepEqual(garden, queued);
    await cheat({ kind: 'railway', state: 'advance' }); assert.equal(reservedSP(garden.warehouse), 2);
    await cheat({ kind: 'railway', state: 'advance' }); assert.equal(reservedSP(garden.warehouse), 0);
    assert.equal(garden.railway.delivered.plank, i + 1);
    const r = structuredClone(garden.railway);
    settleRailway(garden, garden.railway.cursor); assert.deepEqual(garden.railway, r);
  }
  assert.ok(committed.some((e) => e.kind === 'convert-out'));
  assert.ok(committed.some((e) => e.reason === 'rail-arrive'));
  await cheat({ kind: 'volcano', level: 1 }); await cheat({ kind: 'volcano', level: 1 });
  await cheat({ kind: 'volcano', level: 3 }); await cheat({ kind: 'volcano', level: 3 });
  assert.equal(garden.volcanoIsland.facilities.oil.level, 3);
  assert.equal(garden.volcanoIsland.facilities.anchor.level, 3);
  assert.equal('ledger' in garden, false, 'ledger history is not stored in garden JSONB');
  const inspected = await post({ op: 'inspectTest', code: 'ABCDEF' });
  assert.equal(inspected.status, 200); assert.equal((await inspected.json()).events.length, 1);
  console.log('operator test access: auth, strict flag, validation, atomic refusal, CAS retry, repeatable real transport and reconciled ledger');
} finally {
  Date.now = realNow;
  if (saved === undefined) delete process.env.GARDEN_OPERATOR_TOKEN;
  else process.env.GARDEN_OPERATOR_TOKEN = saved;
}
