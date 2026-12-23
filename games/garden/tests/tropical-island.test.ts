import { ownRefinery } from './fixtures';
import assert from 'node:assert/strict';
import { newGarden, normalize, join, applyAll, applyWeather, HOUR, type Garden, type Action } from '../src/sim';
import { applyTestCheat, validateTestCheat } from '../src/test-garden';
import { advanceFreight } from '../src/freight-scheduler';
import { TROPICAL, TROPICAL_LINE, RESOURCES, FACILITIES, PLANE_SP, AIRPORT_CARGO, PORT_DEPOT, FREIGHTER_PRICE, FREIGHTER_MATERIALS, STATION_DEPOT, LEG_MS } from '../src/tropical-island';
import { withLedger, type LedgerEvent } from '../src/economy';
import { availableProjects, projectOf } from '../src/expansion';
import { have, stockSP, usedSP, reservedSP, capacity, SP } from '../src/materials';
import { accountBalances } from '../../../lib/garden-ledger';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { EMERGENCY_CATALOG, SELL_PRICE } from '../src/market';
import { passengerRunwayReadyAt, RUNWAY_WINDOW_MS } from '../src/airport-runway';
import { tropicalFlight } from '../src/tropical-flight';

const t0 = Date.UTC(2026, 10, 17), MIN = 60_000;
function make(level: 1 | 2 | 3 = 1) {
  const g = newGarden('Tropical test', { id: 'a', nick: 'A' }, t0); g.test = true; g.loc = null;
  applyTestCheat(g, { kind: 'tropical', level }, t0); g.warehouse.capacitySP = 100000; return ownRefinery(g);
}
function eligible() {
  const g = newGarden('Purchase test', { id: 'a', nick: 'A' }, t0); g.test = true; g.loc = null;
  applyTestCheat(g, { kind: 'airport', state: 'ready' }, t0);
  for (const project of ['sawmill', 'brick_kiln', 'blacksmith', 'blacksmith_2', 'resource-snow', 'factory_2', 'factory_3', 'airport_platform_1'] as const) g.expansion.built.push({ project, at: t0, by: ['a'], names: ['A'] });
  g.petals = FREIGHTER_PRICE; g.warehouse.stock = { ...FREIGHTER_MATERIALS }; return g;
}
function act(g: Garden, actions: Action[], at = t0, who = 'a') { applyAll(g, actions, who, at); }
const totals = (g: Garden, item: typeof RESOURCES[number]) => accountBalances(g).filter(r => r.resource === item).reduce((n, r) => n + r.amount, 0);
{
  const g = newGarden('Old save', { id: 'a', nick: 'A' }, t0); delete (g as Partial<Garden>).tropicalIsland;
  g.warehouse.stock.wood = 12; normalize(g, t0); assert.equal(g.warehouse.stock.wood, 12); assert.equal(g.tropicalIsland.purchasedAt, undefined);
  assert.deepEqual(g.freight.depots, {}); assert(!availableProjects(g).some(p => p.id === TROPICAL));
  assert.throws(() => applyTestCheat(g, { kind: 'tropical', level: 1 }, t0), /测试花园/);
  assert.throws(() => validateTestCheat({ kind: 'tropical', level: 4 }));
  g.petals = 10000; act(g, [{ op: 'emergencyPurchase', item: 'seed', n: 2 }]);
  assert.equal(have(g.warehouse, 'seed'), 2); assert(!availableProjects(g).some(p => p.id === TROPICAL));
  assert.throws(() => act(g, [{ op: 'buyFreighter' }]), /先完成/);
  assert.throws(() => act(g, [{ op: 'buildTropicalFacility', facility: 'seed', expected: 0 }]), /先完成/);
}
{
  const g = eligible(); assert(!availableProjects(g).some(p => p.id === TROPICAL), 'passenger service does not own a resource freighter');
  const events: LedgerEvent[] = [];
  withLedger(e => events.push(e), () => { act(g, [{ op: 'buyFreighter' }]); act(g, [{ op: 'buyFreighter' }]); });
  assert.equal(g.petals, 0); assert.deepEqual(g.warehouse.stock, {}); assert.equal(events.length, 4);
  assert(availableProjects(g).some(p => p.id === TROPICAL)); assert.equal(g.tropicalIsland.facilities.plane.level, 1);
  assert.equal(g.freight.lines?.[TROPICAL_LINE], undefined, 'purchase does not create an island or fake an installed route');
  join(g, { id: 'b', nick: 'B' }, t0); const p = projectOf(TROPICAL)!;
  g.petals = p.petals; g.warehouse.stock = { ...p.materials };
  act(g, [{ op: 'layStone', project: TROPICAL }]);
  for (const what of [...Object.keys(p.materials), 'petals']) act(g, [{ op: 'deliver', project: TROPICAL, what, n: 999 } as Action], t0, 'b');
  assert.equal(g.expansion.site!.readyAt, null); act(g, [{ op: 'layStone', project: TROPICAL }], t0, 'b');
  act(g, [], t0 + p.hours * HOUR); assert(g.expansion.built.some(p => p.project === TROPICAL));
}
// A fresh fixture creates every real warehouse before installing the aircraft line.
for (const level of [1, 2, 3] as const) {
  const g = make(level); assert(g.freight.depots[AIRPORT_CARGO]); assert(g.freight.depots[STATION_DEPOT]);
  assert.equal(g.freight.lines![TROPICAL_LINE].leg, 1); assert.equal(g.freight.lines![TROPICAL_LINE].legs[0].capacitySP, PLANE_SP[level - 1]);
  const events: LedgerEvent[] = [], offlineEvents: LedgerEvent[] = [], irregularEvents: LedgerEvent[] = [];
  const offline = structuredClone(g), irregular = structuredClone(g), end = t0 + 7 * 24 * HOUR;
  withLedger(e => events.push(e), () => { for (let t = t0 + MIN; t <= end; t += MIN) advanceFreight(g, t); });
  withLedger(e => offlineEvents.push(e), () => advanceFreight(offline, end));
  withLedger(e => irregularEvents.push(e), () => { for (let t = t0 + 1934567; t < end; t += 1934567) advanceFreight(irregular, t); advanceFreight(irregular, end); });
  for (const key of ['tropicalIsland', 'freight', 'warehouse', 'railway'] as const) { assert.deepEqual(g[key], offline[key]); assert.deepEqual(g[key], irregular[key]); }
  assert.deepEqual(events, offlineEvents); assert.deepEqual(events, irregularEvents);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  for (const item of RESOURCES) { assert.equal(totals(g, item), g.tropicalIsland.produced[item]); assert(have(g.warehouse, item) > 0); }
  assert.equal(g.freight.deliveredRoutes![TROPICAL_LINE], 'cargo-plane');
  const firstDeparture = events.find(e => e.reason === 'freight-depart');
  assert(firstDeparture?.from?.includes(STATION_DEPOT), 'only the loaded leg emits resource transfers');
  const bridgeDepart = events.find(e => e.reason === 'airport-bridge-depart')!;
  const bridgeArrive = events.find(e => e.reason === 'airport-bridge-arrive')!;
  assert(bridgeArrive.at > bridgeDepart.at); assert.equal(bridgeDepart.from, `shared:depot:${AIRPORT_CARGO}`); assert.equal(bridgeArrive.to, `shared:depot:${PORT_DEPOT}`);
  assert(events.some(e => e.reason === 'port-handling' && e.at > bridgeArrive.at));
  assert(g.freight.voyages.length <= 32);
  withLedger(e => { throw new Error(`Repeated settlement emitted ${e.id}`); }, () => advanceFreight(g, end));
  const saved = structuredClone(g.tropicalIsland); applyTestCheat(g, { kind: 'tropical', level: 1 }, end); assert.deepEqual(g.tropicalIsland, saved);
}
{
  const g = make(); g.lighthouse.fuel = 0; advanceFreight(g, t0 + HOUR); assert.equal(g.freight.voyages.length, 0);
  g.lighthouse.fuel = 20; advanceFreight(g, t0 + HOUR);
  const v = g.freight.voyages[0]; assert(v); assert.equal(v.route.from, AIRPORT_CARGO); assert.deepEqual(v.loaded, {});
  g.lighthouse.fuel = 0; advanceFreight(g, v.arrivesAt + MIN);
  assert(v.settledAt !== undefined); assert.equal(g.freight.voyages.length, 1); assert.equal(g.freight.lines![TROPICAL_LINE].waiting, 'fuel');
}
{
  const g = make(3); g.warehouse.stock = { sand: 100000 };
  advanceFreight(g, t0 + 30 * 24 * HOUR); const before = structuredClone(g.tropicalIsland.produced), depots = structuredClone(g.freight.depots);
  advanceFreight(g, t0 + 60 * 24 * HOUR); assert.deepEqual(g.tropicalIsland.produced, before); assert.deepEqual(g.freight.depots, depots);
  for (const w of Object.values(g.freight.depots)) assert(usedSP(w) + reservedSP(w) <= capacity(w));
  for (const item of RESOURCES) assert.equal(totals(g, item), g.tropicalIsland.produced[item] ?? 0);
}
// Only a trusted observation during an actual loaded flight can cause durable cargo loss.
{
  let affected: Garden | undefined, losses: LedgerEvent[] = [];
  for (let seed = 0; seed < 100 && !affected; seed++) {
    const g = make(); g.createdAt += seed;
    advanceFreight(g, t0 + 66 * MIN);
    const at = t0 + 66 * MIN, events: LedgerEvent[] = [];
    withLedger(e => events.push(e), () => {
      applyWeather(g, { kind: 'thunder', at, measured: new Date(at).toISOString(), station: 'Test station', desc: '', temp: 10, wind: 8, rain: 2 }, at);
      advanceFreight(g, t0 + 2 * HOUR);
    });
    if (events.some(e => e.kind === 'loss')) { affected = g; losses = events.filter(e => e.kind === 'loss'); }
  }
  assert(affected, 'a real tropical flight can lose ordinary resources during verified severe weather');
  const g = affected;
  for (const item of RESOURCES) {
    const lost = losses.filter(e => e.resource === item).reduce((n, e) => n + e.amount, 0);
    assert.equal(totals(g, item) + lost, g.tropicalIsland.produced[item] ?? 0);
  }
  assert.equal(new Set(losses.map(e => e.id)).size, losses.length);
  const saved = JSON.parse(JSON.stringify(g)) as Garden;
  withLedger(e => { throw new Error(`Loss replay emitted ${e.id}`); }, () => advanceFreight(saved, t0 + 2 * HOUR));
  assert.deepEqual(saved, JSON.parse(JSON.stringify(g)));
}
// Arrival and departure runway checks also apply immediately after a line changes legs.
for (const offset of [-MIN, -1, 0, 1, MIN]) {
  const g = make();
  g.airport.mission = { id: 1, kind: 'travel', destination: g.airport.destinations[0], cost: 30, by: 'a', departedAt: t0 - HOUR, arrivesAt: t0 + 95 * MIN + offset };
  advanceFreight(g, t0 + 5 * HOUR);
  const passengerAt = g.airport.mission.arrivesAt;
  for (const v of g.freight.voyages) {
    const at = v.route.from === AIRPORT_CARGO ? v.departedAt : v.arrivesAt;
    assert(at < passengerAt - RUNWAY_WINDOW_MS || at >= passengerAt + RUNWAY_WINDOW_MS, 'every committed cargo movement avoids passenger windows');
  }
  const active = make(); advanceFreight(active, t0 + 34 * MIN);
  assert(passengerRunwayReadyAt(active, t0 + 34 * MIN) > t0 + 34 * MIN);
  const paid = active.petals;
  assert.throws(() => act(active, [{ op: 'airportTravel', destination: 'rotterdam', expected: 1 }], t0 + 34 * MIN), /货机/); assert.equal(active.petals, paid);
}
{
  const g = make(); advanceFreight(g, t0 + 66 * MIN);
  const v = g.freight.voyages.find(v => v.route.to === AIRPORT_CARGO)!; assert(v);
  const loaded = structuredClone(v.loaded), reserved = structuredClone(v.reserved);
  g.petals = 10000;
  applyStoryRequest(g, [{ op: 'buildTropicalFacility', facility: 'plane', expected: 1 }], 'a', 'tropical-upgrade-retry-001', t0 + 66 * MIN);
  applyStoryRequest(g, [{ op: 'buildTropicalFacility', facility: 'plane', expected: 1 }], 'a', 'tropical-upgrade-retry-001', t0 + 66 * MIN);
  assert.equal(g.petals, 9840); assert.deepEqual(v.loaded, loaded); assert.deepEqual(v.reserved, reserved);
  advanceFreight(g, t0 + 66 * MIN + 2 * HOUR); assert.equal(g.tropicalIsland.facilities.plane.level, 2);
  assert.equal(g.tropicalIsland.facilities.seed.level, 1); assert.equal(g.freight.lines![TROPICAL_LINE].legs[0].capacitySP, 16);
  for (const item of RESOURCES) assert(EMERGENCY_CATALOG[item] >= SELL_PRICE[item]! * 10 && SP[item] > 0);
}
{
  const g = eligible(); join(g, { id: 'b', nick: 'B' }, t0);
  let state = structuredClone(g), version = 1, reads = 0, unlock!: () => void;
  const gate = new Promise<void>(resolve => { unlock = resolve; });
  const sql = (async (parts: TemplateStringsArray, ...v: unknown[]) => {
    if (parts[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else unlock(); return [row]; }
    if (v[2] !== version) return []; state = JSON.parse(v[0] as string); return [{ version: ++version }];
  }) as unknown as Sql;
  const outcomes = await Promise.allSettled(['a', 'b'].map(who => update(sql, 'TROP12', (copy, t) => applyStoryRequest(copy, [{ op: 'buyFreighter' }], who, `freighter-race-${who}-001`, t))));
  assert(outcomes.every(o => o.status === 'fulfilled')); assert.equal(state.petals, 0); assert.deepEqual(state.warehouse.stock, {}); assert.equal(state.tropicalIsland.facilities.plane.level, 1);
}
{
  const g = make(); advanceFreight(g, t0 + 66 * MIN); const v = g.freight.voyages.find(v => v.route.to === AIRPORT_CARGO)!;
  for (const seconds of [0, 40, 1740, 1800]) {
    const a = tropicalFlight(v, v.departedAt + seconds * 1000 - 1, false), b = tropicalFlight(v, v.departedAt + seconds * 1000, false);
    assert(a.at.distanceTo(b.at) < .01, 'flight phases meet continuously');
  }
  assert(tropicalFlight(v, v.departedAt + 600_000, false).at.toArray().every(Number.isFinite));
  const outbound = g.freight.voyages.find(v => v.route.to === STATION_DEPOT)!;
  assert(outbound);
  for (const flight of [tropicalFlight(outbound, outbound.arrivesAt - 100, false),
    tropicalFlight(outbound, outbound.arrivesAt, false), tropicalFlight(undefined, outbound.arrivesAt, false)]) {
    assert(flight.ahead.x > flight.at.x, 'the tropical approach and parked freighter both face east');
  }
  assert(tropicalFlight(outbound, outbound.arrivesAt, false).at.equals(tropicalFlight(undefined, outbound.arrivesAt, false).at));
  assert(stockSP(v.loaded) <= PLANE_SP[0]); assert(FACILITIES.length === 4);
}
console.log('tropical: purchase gates, three-tier seven-day ledger parity, bridge reservations, real repositioning, storage/fuel pause, runway interlock, upgrades and CAS passed');
