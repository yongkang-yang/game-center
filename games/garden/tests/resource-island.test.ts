import assert from 'node:assert/strict';
import { newGarden, normalize, applyAll, applyWeather, HOUR, type Garden } from '../src/sim';
import { availableProjects, isBuilt } from '../src/expansion';
import { advanceFreight } from '../src/freight-scheduler';
import { stockSP, reservedSP, freeSP, SP } from '../src/materials';
import { withLedger, type LedgerEvent } from '../src/economy';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { FACILITIES, POINTS, POINT_INFO, LOCAL_SP, PORT_SP, BOAT_SP, PORT_DEPOT, RESOURCE_LINE, RESOURCE_ISLAND, ROUTE_DISTANCE, pointDepot } from '../src/resource-island';
import { PORT_PIER, freightAccount, freightStorage } from '../src/lighthouse-freight';
import { PORT_SAILBOAT_PIER, RESOURCE_PADS } from '../src/resource-island-assets';
import { ISLAND_DESIGN, WORLD_PLAN } from '../src/islands';

const t0 = Date.UTC(2026, 9, 17, 12), MIN = 60_000;
export function fixture(level = 1) {
  const g = newGarden('资源岛验收', { id: 'a', nick: '甲' }, t0);
  g.warehouse.level = 3; g.petals = 10000; g.loc = null;
  g.expansion.built = ['factory', RESOURCE_ISLAND].map((project) => ({ project: project as never, at: t0, by: ['a'], names: ['甲'] }));
  for (const id of FACILITIES) {
    const f = g.resourceIsland.facilities[id]; f.level = level;
    if (POINTS.includes(id as never)) {
      const p = id as typeof POINTS[number]; f.nextAt = t0 + HOUR / POINT_INFO[p].rates[level - 1];
      g.freight.depots[pointDepot(p)] = { level: 1, capacitySP: LOCAL_SP[level - 1], stock: {} };
    }
  }
  g.freight.depots[PORT_DEPOT] = { level: 1, capacitySP: PORT_SP[level - 1], stock: {} };
  return g;
}
function totals(g: Garden) {
  return Object.fromEntries(POINTS.map((p) => {
    const id = POINT_INFO[p].material;
    return [id, Object.values(g.freight.depots).reduce((n, w) => n + (w.stock[id] ?? 0), g.warehouse.stock[id] ?? 0)
      + g.freight.voyages.reduce((n, v) => n + (v.cargo[id] ?? 0) + (v.accident?.lost[id] ?? 0), 0)];
  }));
}
{
  const g = newGarden('旧存档', { id: 'a', nick: '甲' }, t0);
  delete (g as Partial<Garden>).resourceIsland; g.warehouse.stock.wood = 90;
  normalize(g, t0 + HOUR); assert.equal(g.warehouse.stock.wood, 90);
  assert.equal(Object.keys(g.freight.depots).length, 0); assert.equal(Object.keys(g.freight.lines!).length, 0);
  assert.throws(() => applyAll(g, [{ op: 'buildResourceFacility', facility: 'logging', expected: 0 }], 'a', t0), /先完成/);
  g.expansion.built.push({ project: 'factory', at: t0, by: ['a'], names: ['甲'] });
  assert(!availableProjects(g).some((p) => p.id === RESOURCE_ISLAND));
  g.expansion.built.push({ project: 'sailboat_platform_1', at: t0, by: ['a'], names: ['A'] });
  assert(availableProjects(g).some((p) => p.id === RESOURCE_ISLAND));
  assert(!availableProjects(g).some((p) => p.id === 'glass_workshop'));
}
{
  const g = fixture();
  for (const f of Object.values(g.resourceIsland.facilities)) f.level = 0;
  g.freight.depots = {};
  applyAll(g, [{ op: 'buildResourceFacility', facility: 'logging', expected: 0 }, { op: 'buildResourceFacility', facility: 'port', expected: 0 }], 'a', t0);
  assert.equal(g.petals, 9880); assert.equal(g.resourceIsland.facilities.logging.level, 0);
  assert.throws(() => applyAll(g, [{ op: 'buildResourceFacility', facility: 'sailboat', expected: 0 }], 'a', t0), /先建好/);
  applyAll(g, [], 'a', t0 + 30 * MIN);
  assert.equal(g.resourceIsland.facilities.logging.level, 1); assert.equal(g.freight.depots[pointDepot('logging')].capacitySP, 16);
  applyAll(g, [{ op: 'buildResourceFacility', facility: 'logging', expected: 1 }], 'a', t0 + 30 * MIN);
  applyAll(g, [], 'a', t0 + 3 * HOUR);
  assert.equal(g.resourceIsland.facilities.logging.level, 2); assert.equal(g.resourceIsland.facilities.port.level, 1);
  assert.equal(g.resourceIsland.facilities.sailboat.level, 0, 'point upgrades never require the port/boat to match');
}
for (const level of [1, 2, 3]) {
  const online = fixture(level), offline = structuredClone(online), a: LedgerEvent[] = [], b: LedgerEvent[] = [];
  withLedger((e) => a.push(e), () => { for (let t = t0; t <= t0 + 48 * HOUR; t += MIN) advanceFreight(online, t); });
  withLedger((e) => b.push(e), () => advanceFreight(offline, t0 + 48 * HOUR));
  assert.deepEqual(offline.resourceIsland, online.resourceIsland, `Lv${level}: discrete handling/production independent of polling`);
  assert.deepEqual(offline.freight, online.freight, `Lv${level}: actual voyages match offline`);
  assert.deepEqual(offline.warehouse.stock, online.warehouse.stock);
  assert.deepEqual(b, a, `Lv${level}: offline events keep exact business keys and times`);
  assert.equal(new Set(a.map((e) => e.id)).size, a.length);
  for (const v of offline.freight.voyages) assert(stockSP(v.loaded) <= BOAT_SP[level - 1]);
  for (const p of POINTS) {
    assert.equal(totals(offline)[POINT_INFO[p].material], offline.resourceIsland.facilities[p].produced, 'every produced item is stored, in transit, delivered or actually lost');
    assert(stockSP(offline.freight.depots[pointDepot(p)].stock) <= LOCAL_SP[level - 1]);
  }
  assert(stockSP(offline.freight.depots[PORT_DEPOT].stock) <= PORT_SP[level - 1]);
  const before = structuredClone(offline.freight); advanceFreight(offline, t0 + 48 * HOUR);
  assert.deepEqual(offline.freight, before, 'reload/replay does not duplicate arrivals');
}
// BD-298: exercise the real server/client entrypoint, including the competing railway.
function railCompetition() {
  const g = fixture();
  g.warehouse.stock = { wood: 199 }; // 398 / 400 SP: one plank or two sand fit.
  g.railway.enabled = true;
  g.railway.at = 'factory';
  g.industry.queues.sawmill = [{ id: 'competition-plank', recipe: 'plank', output: 'plank', amount: 1,
    by: 'a', orderedAt: t0, startedAt: t0, readyAt: t0 + 5 * MIN }];
  return g;
}
{
  const online = railCompetition(), offline = structuredClone(online);
  const a: LedgerEvent[] = [], b: LedgerEvent[] = [];
  withLedger((e) => a.push(e), () => {
    for (let t = t0; t <= t0 + HOUR; t += MIN) applyAll(online, [], 'a', t);
  });
  withLedger((e) => b.push(e), () => applyAll(offline, [], 'a', t0 + HOUR));
  assert.equal(online.warehouse.stock.plank, 1, 'the minute-5 train reserves the last 2 SP');
  assert.equal(offline.warehouse.stock.plank, 1, 'offline must not let the minute-19 boat jump the train');
  assert.deepEqual(offline.railway, online.railway);
  assert.deepEqual(offline.industry, online.industry);
  assert.deepEqual(offline.freight, online.freight);
  assert.deepEqual(offline.resourceIsland, online.resourceIsland);
  assert.deepEqual(offline.warehouse, online.warehouse);
  assert.deepEqual(b, a, 'business IDs and timestamps match, not only material totals');
  assert.equal(new Set(b.map((e) => e.id)).size, b.length);
  assert.equal(freeSP(offline.warehouse), 0);
  assert.equal(reservedSP(offline.warehouse), 0);
  assert.equal(offline.freight.lines![RESOURCE_LINE].waiting, 'storage');
  assert.deepEqual(totals(offline), totals(online));
  assert.equal((offline.warehouse.stock.plank ?? 0) + (offline.railway.trip?.cargo.plank ?? 0)
    + (offline.industry.queues.sawmill ?? []).reduce((n, o) => n + o.amount, 0), 1,
    'the single finished plank is neither lost nor duplicated');
  const before = structuredClone(offline), events = b.length;
  withLedger((e) => b.push(e), () => applyAll(offline, [], 'a', t0 + HOUR));
  assert.deepEqual(offline, before, 'same-time replay changes neither balances nor trips');
  assert.equal(b.length, events);
}
// Earlier boat, simultaneous readiness, repositioning and repeated multi-day trips must
// make the same decisions with minute polls, irregular requests and one offline catch-up.
for (const [level, ready, dock] of [[1, 25, 'factory'], [1, 19, 'factory'], [2, 5, 'home'], [3, 5, 'factory']] as const) {
  const base = fixture(level);
  base.warehouse.stock = { wood: level === 3 ? 100 : 199 };
  base.railway.enabled = true; base.railway.at = dock;
  if (dock === 'home') base.railway.outgoing = { wood: 8 };
  base.industry.queues.sawmill = Array.from({ length: 4 }, (_, i) => ({
    id: `competing-${i}`, recipe: 'plank', output: 'plank', amount: 1, by: 'a',
    orderedAt: t0, startedAt: t0, readyAt: t0 + (ready + i * 5) * MIN,
  }));
  const runs = [structuredClone(base), structuredClone(base), structuredClone(base)];
  const events: LedgerEvent[][] = [[], [], []];
  const until = t0 + 48 * HOUR;
  for (const [i, g] of runs.entries()) withLedger((e) => events[i].push(e), () => {
    if (i === 0) for (let t = t0; t < until; t += MIN) applyAll(g, [], 'a', t);
    if (i === 1) for (let t = t0 + 37_123; t < until; t += 1_234_567) applyAll(g, [], 'a', t);
    applyAll(g, [], 'a', until);
  });
  for (const g of runs.slice(1)) {
    assert.deepEqual(g.railway, runs[0].railway);
    assert.deepEqual(g.industry, runs[0].industry);
    assert.deepEqual(g.freight, runs[0].freight);
    assert.deepEqual(g.resourceIsland, runs[0].resourceIsland);
    assert.deepEqual(g.warehouse, runs[0].warehouse);
  }
  assert.deepEqual(events[1], events[0]); assert.deepEqual(events[2], events[0]);
}
// Seven-day discrete baseline with a consuming/roomy destination: actual production must sustain
// each quoted rate, and recurring traffic must not keep an unbounded safe-voyage journal.
for (const level of [1, 2, 3]) {
  const g = fixture(level); g.warehouse.capacitySP = 100_000; g.lighthouse.tank = 3; g.lighthouse.fuel = 100;
  advanceFreight(g, t0 + 7 * 24 * HOUR);
  for (const p of POINTS) {
    assert.equal(g.resourceIsland.facilities[p].produced, POINT_INFO[p].rates[level - 1] * 7 * 24);
    assert.equal(totals(g)[POINT_INFO[p].material], g.resourceIsland.facilities[p].produced);
  }
  assert(g.freight.nextVoyage > 100, 'simulate repeated loaded legs and empty positioning');
  assert(g.freight.voyages.length <= 32, 'safe history remains bounded, with active voyages retained');
}
{
  const g = fixture(3); g.warehouse.capacitySP = 100_000;
  g.resourceIsland.facilities.port.level = 1; g.freight.depots[PORT_DEPOT].capacitySP = 30;
  advanceFreight(g, t0 + 48 * HOUR);
  assert.equal(g.freight.lines![RESOURCE_LINE].legs[0].capacitySP, 80, 'Lv1 port does not shrink the Lv3 boat');
  assert(POINTS.some((p) => g.resourceIsland.facilities[p].produced < POINT_INFO[p].rates[2] * 48), 'low port throughput eventually pauses high-level production');
}
{
  const g = fixture(3); g.warehouse.stock.wood = 200;
  advanceFreight(g, t0 + 24 * 30 * HOUR);
  assert.equal(g.freight.voyages.length, 0, 'full warehouse only pauses');
  for (const p of POINTS) assert(stockSP(g.freight.depots[pointDepot(p)].stock) <= 80);
  const before = totals(g), stock = structuredClone(g.freight.depots);
  advanceFreight(g, t0 + 24 * 60 * HOUR);
  assert.deepEqual(g.freight.depots, stock, 'full local buffers do not accumulate hidden output');
  assert.deepEqual(totals(g), before);
  g.lighthouse.fuel = 10;
  g.warehouse.stock.wood!--; // two free SP, far below the Lv3 boat's 80 SP
  advanceFreight(g, t0 + 24 * 60 * HOUR);
  assert.equal(stockSP(g.freight.voyages[0].loaded), 2, 'partial load uses the remaining destination space');
  assert.equal(reservedSP(g.warehouse), 2);
  assert.equal(freeSP(g.warehouse), 0);
}
{
  const g = fixture(); advanceFreight(g, t0 + HOUR);
  const v = g.freight.voyages.find((v) => v.settledAt === undefined)!; assert(v);
  g.lighthouse.fuel = .0001;
  advanceFreight(g, t0 + 5 * HOUR);
  assert(v.settledAt); assert.equal(v.route.to, PORT_PIER);
  assert.equal(g.freight.lines![RESOURCE_LINE].waiting, 'fuel');
  const count = g.freight.voyages.length;
  applyAll(g, [{ op: 'refuelLighthouse', source: 'emergency', n: 1, id: 'resource-island-refuel-001' }], 'a', t0 + 5 * HOUR);
  assert(g.freight.voyages.length > count, 'refill resumes without manual dispatch');
}
{
  let affected: Garden | undefined;
  for (let seed = 0; seed < 100 && !affected; seed++) {
    const g = fixture(); g.createdAt += seed; g.loc = { lat: 52, lon: 4, name: '测试' };
    g.lighthouse.power = 3;
    advanceFreight(g, t0 + 20 * MIN);
    applyWeather(g, { kind: 'thunder', at: t0 + 20 * MIN, measured: new Date(t0 + 20 * MIN).toISOString(), station: 'test', desc: '', temp: 10, wind: 10, rain: 3 }, t0 + 20 * MIN);
    advanceFreight(g, t0 + 2 * HOUR);
    if (g.freight.voyages.some((v) => v.accident)) affected = g;
  }
  assert(affected, 'real resource route suffers deterministic weather loss');
  const v = affected.freight.voyages.find((v) => v.accident)!;
  for (const p of POINTS) { const id = POINT_INFO[p].material; assert.equal(v.loaded[id] ?? 0, (v.unloaded[id] ?? 0) + (v.cargo[id] ?? 0) + (v.accident!.lost[id] ?? 0)); }
  const snapshot = structuredClone(affected.freight); advanceFreight(affected, t0 + 2 * HOUR);
  assert.deepEqual(affected.freight, snapshot);
}
{
  const g = newGarden('应急', { id: 'a', nick: '甲' }, t0); g.petals = 1000;
  const events: LedgerEvent[] = [];
  withLedger((e) => events.push(e), () => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'sand', n: 3 }], 'a', 'purchase-beach-0001', t0));
  assert.equal(g.petals, 895); assert.equal(g.warehouse.stock.sand, 3); assert(!isBuilt(g, RESOURCE_ISLAND));
  assert.equal(events.length, 2); assert(events.every((e) => e.kind === 'purchase'));
  assert.equal(g.warehouse.central!.history.at(-1)!.reason, '高价应急采购');
  applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'sand', n: 3 }], 'a', 'purchase-beach-0001', t0 + HOUR);
  assert.equal(g.warehouse.stock.sand, 3);
  assert.throws(() => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'sand', n: 3 }], 'a', '', t0 + HOUR), /刷新/);
  g.warehouse.stock.wood = 48;
  const before = structuredClone(g);
  assert.throws(() => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'wood', n: 1 }], 'a', 'purchase-beach-0002', t0 + HOUR), /空间/);
  assert.deepEqual(g, before, 'rejected purchase is atomic');
  assert.throws(() => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'ore', n: 1 }], 'a', 'purchase-beach-0003', t0 + HOUR));
  assert.throws(() => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'sand', n: 6 }], 'a', 'purchase-beach-0004', t0 + HOUR));
}
// Layout D: the sailboat runs between the beach berth and the industrial port's sailboat pier, not the manor.
{
  assert.deepEqual([PORT_SAILBOAT_PIER.x, PORT_SAILBOAT_PIER.z], [WORLD_PLAN.beach.dock.x, WORLD_PLAN.beach.dock.z]);
  const light = { x: -34, z: -30 }, beach = ISLAND_DESIGN[RESOURCE_ISLAND].at, pad = RESOURCE_PADS.sailboat;
  const far = Math.max(Math.hypot(beach.x + pad.x - light.x, beach.z + pad.z - light.z), Math.hypot(PORT_SAILBOAT_PIER.x - light.x, PORT_SAILBOAT_PIER.z - light.z));
  assert(far <= ROUTE_DISTANCE && ROUTE_DISTANCE - far < 1.5, 'managed distance covers the farther end of the new lane');
  const g = fixture(); g.warehouse.capacitySP = 100_000;
  const events: LedgerEvent[] = [];
  withLedger((e) => events.push(e), () => advanceFreight(g, t0 + 6 * HOUR));
  const line = g.freight.lines![RESOURCE_LINE];
  assert.deepEqual(line.legs.map((l) => [l.route.from, l.route.to]), [[PORT_DEPOT, PORT_PIER], [PORT_PIER, PORT_DEPOT]], 'the boat docks at the port pier');
  assert(line.legs.every((l) => l.route.distance === ROUTE_DISTANCE));
  assert(!g.freight.voyages.some((v) => v.route.from === 'home' || v.route.to === 'home'), 'no voyage stops at the manor any more');
  assert.equal(freightStorage(g, PORT_PIER), g.warehouse, 'the pier unloads into the one central warehouse');
  assert.equal(freightAccount(PORT_PIER), 'shared:warehouse');
  const arrivals = events.filter((e) => e.reason === 'freight-arrive');
  assert(arrivals.length && arrivals.every((e) => e.to === 'shared:warehouse'), 'arrival credits the central warehouse, never a factory');
  assert(g.warehouse.central!.history.some((e) => e.reason === '资源岛船运 · 工业港码头卸货入库'));
  assert(!g.industry.queues.sawmill?.length && !Object.keys(g.railway.depot.stock).length, 'raw cargo does not bypass the warehouse');
}
// Older saves installed the line to the manor (`home`); normalize moves it to the port without touching balances.
{
  const g = fixture(); g.warehouse.capacitySP = 100_000;
  advanceFreight(g, t0 + HOUR);
  const line = g.freight.lines![RESOURCE_LINE];
  const flying = g.freight.voyages.find((v) => v.settledAt === undefined)!; assert(flying);
  for (const r of [...line.legs.map((l) => l.route), ...g.freight.voyages.map((v) => v.route)]) {
    if (r.to === PORT_PIER) r.to = 'home';
    if (r.from === PORT_PIER) r.from = 'home';
    r.distance = 80;
  }
  const legacy = structuredClone(g), current = structuredClone(g);
  for (const r of [...current.freight.lines![RESOURCE_LINE].legs.map((l) => l.route), ...current.freight.voyages.map((v) => v.route)]) {
    if (r.to === 'home') r.to = PORT_PIER;
    if (r.from === 'home') r.from = PORT_PIER;
  }
  normalize(legacy, t0 + HOUR);
  const moved = legacy.freight.lines![RESOURCE_LINE];
  assert.deepEqual(moved.legs.map((l) => [l.route.from, l.route.to, l.route.distance]), [[PORT_DEPOT, PORT_PIER, ROUTE_DISTANCE], [PORT_PIER, PORT_DEPOT, ROUTE_DISTANCE]]);
  const v = legacy.freight.voyages.find((x) => x.id === flying.id)!;
  assert(v.route.from !== 'home' && v.route.to !== 'home', 'in-flight voyage ends at the port pier');
  assert.equal(v.route.distance, 80, 'a voyage keeps the risk it departed with');
  assert.deepEqual(legacy.warehouse, g.warehouse, 'reservations stay in the central warehouse');
  assert.deepEqual(legacy.freight.depots, g.freight.depots);
  const a: LedgerEvent[] = [], b: LedgerEvent[] = [];
  withLedger((e) => a.push(e), () => advanceFreight(legacy, t0 + 6 * HOUR));
  withLedger((e) => b.push(e), () => advanceFreight(current, t0 + 6 * HOUR));
  assert.deepEqual(legacy.warehouse.stock, current.warehouse.stock, 'a migrated save settles like a new one');
  assert.deepEqual(a.map((e) => [e.id, e.amount, e.from, e.to]), b.map((e) => [e.id, e.amount, e.from, e.to]));
}
console.log('resource island: port pier lane, legacy line migration, levels, handling throughput, discrete offline voyages, capacity, fuel, weather loss, emergency purchase and conservation');
