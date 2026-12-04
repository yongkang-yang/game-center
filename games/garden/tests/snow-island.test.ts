import assert from 'node:assert/strict';
import { newGarden, normalize, applyAll, join, HOUR, type Garden } from '../src/sim';
import { SNOW, FACILITIES, SNOW_LINE, RESOURCES, MINE_DEPOT, STATION_DEPOT, PORT_DEPOT, CABLE_SP, MINE_SP, STATION_SP, MINE_RATE } from '../src/snow-island';
import { applyTestCheat, validateTestCheat } from '../src/test-garden';
import { advanceFreight } from '../src/freight-scheduler';
import { availableProjects, type ProjectId } from '../src/expansion';
import { withLedger, type LedgerEvent } from '../src/economy';
import { stockSP, freeSP, reservedSP, have, take, SP } from '../src/materials';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { homeNews } from '../src/home-news';
import { EMERGENCY_CATALOG, SELL_PRICE } from '../src/market';
import { Vector3 } from 'three';
import { snowCableCurve, snowCableYaw, snowRegionVisible } from '../src/scene/snow-island-scene';
import { SNOW_CABLE_FROM, SNOW_CABLE_TO, SNOW_PADS } from '../src/snow-island-assets';
import { ISLAND_DESIGN } from '../src/islands';

const t0 = Date.UTC(2026, 10, 17, 9), MIN = 60_000;
const build = (g: Garden, project: ProjectId) => g.expansion.built.push({ project, at: t0, by: ['a'], names: ['A'] });
const portProducers = ['factory', 'sawmill', 'brick_kiln', 'blacksmith', 'glass_workshop'] as const;
function make(level: 1 | 2 | 3 = 1) {
  const g = newGarden('Snow acceptance', { id: 'a', nick: 'A' }, t0); g.test = true;
  applyTestCheat(g, { kind: 'snow', level }, t0); g.loc = null; g.lighthouse.fuel = 0;
  for (const p of portProducers) if (!g.expansion.built.some(b => b.project === p)) build(g, p);
  g.warehouse.capacitySP = 100000; return g;
}
const totals = (g: Garden, id: typeof RESOURCES[number]) => (g.warehouse.stock[id] ?? 0) + (g.railway.depot.stock[id] ?? 0)
  + (g.railway.trip?.cargo[id] ?? 0) + (g.railway.outgoing[id] ?? 0)
  + Object.values(g.freight.depots).reduce((n, w) => n + (w.stock[id] ?? 0), 0)
  + g.freight.voyages.reduce((n, v) => n + (v.cargo[id] ?? 0), 0);

{
  const g = newGarden('Legacy', { id: 'a', nick: 'A' }, t0);
  delete (g as Partial<Garden>).snowIsland; g.warehouse.stock.wood = 12; normalize(g, t0);
  assert.equal(g.warehouse.stock.wood, 12); assert.deepEqual(g.freight.depots, {});
  assert(!homeNews(g, 'a').some(e => /冰雪|缆车/.test(e.title)));
  assert.throws(() => applyAll(g, [{ op: 'buildSnowFacility', facility: 'mine', expected: 0 }], 'a', t0));
  assert.throws(() => applyTestCheat(g, { kind: 'snow', level: 1 }, t0), /测试花园/);
  assert.throws(() => validateTestCheat({ kind: 'snow', level: 4 }));
  for (const p of [...portProducers, 'resource-volcano', 'factory_2', 'cable_platform_1'] as const) build(g, p);
  g.petals = 10000;
  applyAll(g, [{ op: 'emergencyPurchase', item: 'ice', n: 5 }], 'a', t0);
  assert(!availableProjects(g).some(p => p.id === SNOW), 'purchases do not replace actual volcano unloading');
  g.freight.deliveredRoutes!['real-volcano'] = 'lava-airship';
  assert(availableProjects(g).some(p => p.id === SNOW));
  assert(!availableProjects(g).some(p => p.id === 'factory_3'), 'bought ice cannot replace real cable delivery');
}
{
  const g = newGarden('Shared snow construction', { id: 'a', nick: 'A' }, t0);
  join(g, { id: 'b', nick: 'B' }, t0);
  for (const p of [...portProducers, 'resource-volcano', 'factory_2', 'cable_platform_1'] as const) build(g, p);
  g.freight.deliveredRoutes!['real-volcano'] = 'lava-airship';
  g.petals = 1000; g.warehouse.stock = { plank: 12, brick: 12, metal: 6 };
  applyAll(g, [{ op: 'layStone', project: SNOW }], 'a', t0);
  applyAll(g, [
    { op: 'deliver', project: SNOW, what: 'plank', n: 12 }, { op: 'deliver', project: SNOW, what: 'brick', n: 12 },
    { op: 'deliver', project: SNOW, what: 'metal', n: 6 }, { op: 'deliver', project: SNOW, what: 'petals', n: 260 },
  ], 'a', t0);
  assert.equal(g.expansion.site!.readyAt, null, 'both members can lay their stones asynchronously');
  applyAll(g, [{ op: 'layStone', project: SNOW }], 'b', t0 + HOUR);
  applyAll(g, [], 'b', t0 + 13 * HOUR);
  assert.equal(g.expansion.site, null);
  assert(g.islands.some(i => i.id === SNOW));
  assert(homeNews(g, 'b').some(e => e.title === '扩建完成：冰雪矿产岛'));
  applyAll(g, [], 'a', t0 + 14 * HOUR);
  assert.equal(g.expansion.built.filter(b => b.project === SNOW).length, 1);
}
for (const level of [1, 2, 3] as const) {
  const a = make(level), b = structuredClone(a), c = structuredClone(a), events: LedgerEvent[][] = [[], [], []];
  const end = t0 + 7 * 24 * HOUR;
  [a, b, c].forEach((g, i) => withLedger(e => events[i].push(e), () => {
    if (i === 0) for (let t = t0; t < end; t += MIN) advanceFreight(g, t);
    if (i === 2) for (let t = t0 + 24123; t < end; t += 1934567) advanceFreight(g, t);
    advanceFreight(g, end);
  }));
  for (const g of [b, c]) {
    assert.deepEqual(g.snowIsland, a.snowIsland); assert.deepEqual(g.freight, a.freight);
    assert.deepEqual(g.warehouse, a.warehouse); assert.deepEqual(g.railway, a.railway);
  }
  assert.deepEqual(events[0], events[1]); assert.deepEqual(events[0], events[2]);
  assert.equal(new Set(events[1].map(e => e.id)).size, events[1].length);
  for (const id of RESOURCES) assert.equal(totals(b, id), b.snowIsland.produced[id]);
  assert(b.snowIsland.facilities.mine.produced <= MINE_RATE[level - 1] * 168);
  assert(have(b.warehouse, 'ice') > 0, 'real cable → port → train → central storage');
  assert(b.freight.voyages.every(v => stockSP(v.loaded) <= CABLE_SP[level - 1] && !v.accident));
  assert.equal(b.freight.deliveredRoutes![SNOW_LINE], 'cable-car');
  assert(availableProjects(b).some(p => p.id === 'factory_3'));
  const before = structuredClone(b), replay: LedgerEvent[] = [];
  withLedger(e => replay.push(e), () => advanceFreight(b, end));
  assert.deepEqual(b, before); assert.deepEqual(replay, []);
  assert(b.freight.voyages.length <= 32);
}
{
  const g = make(); g.petals = 10000;
  const paid = g.petals;
  applyStoryRequest(g, [{ op: 'buildSnowFacility', facility: 'mine', expected: 1 }], 'a', 'snow-build-retry-001', t0);
  applyStoryRequest(g, [{ op: 'buildSnowFacility', facility: 'mine', expected: 1 }], 'a', 'snow-build-retry-001', t0);
  assert.equal(g.petals, paid - 160);
  advanceFreight(g, t0 + 2 * HOUR);
  assert.equal(g.snowIsland.facilities.mine.level, 2);
  assert.equal(g.freight.depots[MINE_DEPOT].capacitySP, MINE_SP[1]);
  assert.equal(g.snowIsland.facilities.cable.level, 1);
  assert.equal(g.freight.lines![SNOW_LINE].legs[0].capacitySP, 12);
  assert.equal(g.freight.depots[STATION_DEPOT].capacitySP, STATION_SP[0]);
  const order = structuredClone(g.snowIsland); applyTestCheat(g, { kind: 'snow', level: 1 }, t0 + 2 * HOUR);
  assert.deepEqual(g.snowIsland, order, 'repeated lower-tier test setup never resets production');
}
{
  const g = make(3); g.railway.enabled = false;
  g.freight.depots[PORT_DEPOT].stock = { sand: 30 };
  advanceFreight(g, t0 + 30 * 24 * HOUR);
  const before = structuredClone(g.freight.depots), produced = structuredClone(g.snowIsland.produced);
  advanceFreight(g, t0 + 60 * 24 * HOUR);
  assert.deepEqual(g.freight.depots, before); assert.deepEqual(g.snowIsland.produced, produced);
  assert.equal(freeSP(g.freight.depots[PORT_DEPOT]), 0);
  assert(stockSP(g.freight.depots[MINE_DEPOT].stock) <= MINE_SP[2]);
  assert(stockSP(g.freight.depots[STATION_DEPOT].stock) <= STATION_SP[2]);
  take(g.freight.depots[PORT_DEPOT], 'cold_ore', 1);
  advanceFreight(g, t0 + 60 * 24 * HOUR);
  // A shuttle waiting at the receiving port must physically return before loading again.
  advanceFreight(g, t0 + 60 * 24 * HOUR + 30 * MIN);
  assert.equal(reservedSP(g.freight.depots[PORT_DEPOT]), 2);
  assert.equal(g.freight.voyages.filter(v => v.settledAt === undefined).length, 1, 'the sole shuttle resumes even with no lighthouse fuel');
}
{
  const g = make(); g.petals = 1000; g.warehouse.stock = {};
  for (const id of RESOURCES) {
    assert(EMERGENCY_CATALOG[id] >= SELL_PRICE[id]! * 10);
    applyAll(g, [{ op: 'emergencyPurchase', item: id, n: 1 }], 'a', t0);
  }
  assert.equal(g.warehouse.stock.ice, 1);
  g.warehouse.stock = { sand: 100000 };
  const petals = g.petals;
  assert.throws(() => applyAll(g, [{ op: 'emergencyPurchase', item: 'ice', n: 1 }], 'a', t0), /空间/);
  assert.equal(g.petals, petals);
}
// Exercise the real garden-store optimistic retry with a single available purchase balance.
{
  const g = make(); g.petals = 100; g.warehouse.stock = {}; g.snowIsland.facilities.mine.level = 0;
  let state = structuredClone(g), version = 1, reads = 0, unlock!: () => void;
  const gate = new Promise<void>(resolve => { unlock = resolve; });
  const sql = (async (parts: TemplateStringsArray, ...v: unknown[]) => {
    if (parts[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else unlock(); return [row]; }
    if (v[2] !== version) return []; state = JSON.parse(v[0] as string); return [{ version: ++version }];
  }) as unknown as Sql;
  const results = await Promise.allSettled(['purchase-a-001', 'purchase-b-001'].map(id => update(sql, 'SNOW12', (copy, t) => applyStoryRequest(copy, [{ op: 'emergencyPurchase', item: 'ice', n: 1 }], 'a', id, t))));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(state.petals, 0); assert.equal(state.warehouse.stock.ice, 1);
}
{
  assert(!snowRegionVisible(new Vector3(0, 0, 0), new Vector3(12, 9, 17)), 'snow proxies stay out of the manor close view');
  const snowAt = ISLAND_DESIGN[SNOW].at;
  assert(snowRegionVisible(new Vector3(snowAt.x, snowAt.y, snowAt.z), new Vector3(snowAt.x + 15, 15, snowAt.z + 15)));
  const curve = snowCableCurve(), a = curve.getPointAt(0), b = curve.getPointAt(1);
  const direction = curve.getTangentAt(.5).setY(0).normalize();
  const rail = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), snowCableYaw(direction));
  assert(rail.dot(direction) > .999999, 'the supplied local-X hanger rail follows the fixed cable');
  assert(a.toArray().every((n, i) => Math.abs(n - [SNOW_CABLE_FROM.x, SNOW_CABLE_FROM.y, SNOW_CABLE_FROM.z][i]) < 1e-8));
  assert(b.toArray().every((n, i) => Math.abs(n - [SNOW_CABLE_TO.x, SNOW_CABLE_TO.y, SNOW_CABLE_TO.z][i]) < 1e-8));
  // The island landing (2 × 1.3 m deck, portal feet ±0.98 m) stays clear of the sunk station and its drift ring.
  const at = ISLAND_DESIGN[SNOW].at, pad = SNOW_PADS.station, along = curve.getTangentAt(0).setY(0).normalize();
  const side = new Vector3(-along.z, 0, along.x), centre = new Vector3(at.x + pad.x, 0, at.z + pad.z);
  for (const [a, s] of [[-1, -.65], [-1, .65], [1, -.65], [1, .65], [0, -1.25], [0, 1.25]]) {
    const p = new Vector3(SNOW_CABLE_FROM.x, 0, SNOW_CABLE_FROM.z).addScaledVector(along, a).addScaledVector(side, s).sub(centre);
    assert((p.x / 2.46) ** 2 + (p.z / 2.26) ** 2 > 1, 'cable landing stands outside the station drifts');
  }
}
console.log('snow: tiers, migration, seven-day clock/ledger parity, cable outage independence, reservations, upgrades, purchases and CAS passed');
