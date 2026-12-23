import assert from 'node:assert/strict';
import { newGarden, normalize, applyAll, join, HOUR, type Garden } from '../src/sim';
import { FACILITIES, PRODUCERS, RESOURCES, VOLCANO, VOLCANO_LINE, MOORING, PORT_ANCHOR, AIRSHIP_SP, MOORING_SP, LOCAL_SP, producerDepot, rates, CRUDE_YARD_SP } from '../src/volcano-island';
import { lampLit } from '../src/lighthouse';
import { advanceFreight } from '../src/freight-scheduler';
import { applyTestCheat, validateTestCheat } from '../src/test-garden';
import { freeSP, stockSP, reservedSP, SP } from '../src/materials';
import { withLedger, type LedgerEvent } from '../src/economy';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { availableProjects } from '../src/expansion';
const t0 = Date.UTC(2026, 9, 20, 12), MIN = 60000;
export function fixture(level: 1 | 2 | 3 = 1) {
  const g = newGarden('Volcano acceptance', { id: 'a', nick: 'A' }, t0); g.test = true;
  applyTestCheat(g, { kind: 'volcano', level }, t0); g.loc = null;
  g.warehouse.capacitySP = 100000; return g;
}
function totals(g: Garden, id: typeof RESOURCES[number]) {
  return (g.railway.trip?.cargo[id] ?? 0) + (g.railway.outgoing[id] ?? 0) + (g.warehouse.stock[id] ?? 0) + (g.railway.depot.stock[id] ?? 0) + Object.values(g.freight.depots).reduce((n, w) => n + (w.stock[id] ?? 0), 0)
    + g.freight.voyages.reduce((n, v) => n + (v.cargo[id] ?? 0) + (v.accident?.lost[id] ?? 0), 0);
}
{
  const g = newGarden('Legacy', { id: 'a', nick: 'A' }, t0); delete (g as Partial<Garden>).volcanoIsland;
  g.warehouse.stock.wood = 15; normalize(g, t0);
  assert.equal(g.warehouse.stock.wood, 15); assert.deepEqual(g.freight.depots, {});
  assert.throws(() => applyAll(g, [{ op: 'buildVolcanoFacility', facility: 'oil', expected: 0 }], 'a', t0));
  assert(!availableProjects(g).some(p => p.id === VOLCANO));
  for (const project of ['factory', 'resource-beach', 'sawmill', 'brick_kiln', 'factory_2', 'volcano_anchor'] as const) g.expansion.built.push({ project, at: t0, by: ['a'], names: ['A'] });
  assert(availableProjects(g).some(p => p.id === VOLCANO));
  assert.throws(() => applyTestCheat(g, { kind: 'volcano', level: 3 }, t0), /测试花园/);
  assert.throws(() => validateTestCheat({ kind: 'volcano', level: 4 }));
}
for (const level of [1, 2, 3] as const) {
  const online = fixture(level), offline = structuredClone(online), irregular = structuredClone(online);
  const events: LedgerEvent[][] = [[], [], []], runs = [online, offline, irregular], end = t0 + 7 * 24 * HOUR;
  for (const [i, g] of runs.entries()) withLedger(e => events[i].push(e), () => {
    if (i === 0) for (let t = t0; t < end; t += MIN) advanceFreight(g, t);
    if (i === 2) for (let t = t0 + 38123; t < end; t += 1934567) advanceFreight(g, t);
    advanceFreight(g, end);
  });
  for (const g of runs.slice(1)) { assert.deepEqual(g.volcanoIsland, online.volcanoIsland); assert.deepEqual(g.freight, online.freight); assert.deepEqual(g.warehouse, online.warehouse); }
  assert.deepEqual(events[0], events[1]); assert.deepEqual(events[0], events[2]);
  assert.equal(new Set(events[1].map(e => e.id)).size, events[1].length);
  for (const id of RESOURCES) assert.equal(totals(offline, id), offline.volcanoIsland.produced[id], `V${level} ${id}: every output is accounted for`);
  for (const id of PRODUCERS) assert(offline.volcanoIsland.facilities[id].produced > 0 && offline.volcanoIsland.facilities[id].produced <= rates[id][level - 1] * 168);
  assert(offline.freight.voyages.every(v => stockSP(v.loaded) <= AIRSHIP_SP[level - 1]));
  assert(offline.freight.voyages.length <= 32);
  const before = structuredClone(offline); const replay: LedgerEvent[] = [];
  withLedger(e => replay.push(e), () => advanceFreight(offline, end)); assert.deepEqual(offline, before); assert.deepEqual(replay, []);
}
{
  const g = fixture(); g.petals = 10000;
  applyAll(g, [{ op: 'buildVolcanoFacility', facility: 'oil', expected: 1 }], 'a', t0);
  applyAll(g, [], 'a', t0 + 2 * HOUR);
  assert.equal(g.volcanoIsland.facilities.oil.level, 2);
  assert.equal(g.freight.depots[producerDepot('oil')].capacitySP, LOCAL_SP.oil[1]);
  assert.equal(g.volcanoIsland.facilities.airship.level, 1); assert.equal(g.volcanoIsland.facilities.mooring.level, 1);
  assert.equal(g.freight.lines![VOLCANO_LINE].legs[0].capacitySP, 18);
  applyAll(g, [{ op: 'buildVolcanoFacility', facility: 'oil', expected: 2 }], 'a', t0 + 2 * HOUR);
  applyAll(g, [], 'a', t0 + 6 * HOUR); assert.equal(g.volcanoIsland.facilities.oil.level, 3);
  normalize(g, t0 + 6 * HOUR); assert.equal(g.islands.find(i => i.id === 'factory')!.level, 2);
  assert.equal(g.freight.depots[producerDepot('oil')].capacitySP, LOCAL_SP.oil[2]);
}
{
  const g = fixture(3); g.freight.depots[PORT_ANCHOR].stock = { sand: MOORING_SP[2] }; g.railway.depot.stock = { sand: 160 };
  advanceFreight(g, t0 + 30 * 24 * HOUR); const before = structuredClone(g.freight.depots), produced = { ...g.volcanoIsland.produced };
  advanceFreight(g, t0 + 60 * 24 * HOUR); assert.deepEqual(g.freight.depots, before); assert.deepEqual(g.volcanoIsland.produced, produced);
  assert.equal(g.freight.voyages.length, 0); assert.equal(freeSP(g.freight.depots[PORT_ANCHOR]), 0);
  for (const id of PRODUCERS) assert(stockSP(g.freight.depots[producerDepot(id)].stock) <= LOCAL_SP[id][2]);
  assert(stockSP(g.freight.depots[MOORING].stock) <= MOORING_SP[2]);
  g.freight.depots[PORT_ANCHOR].stock.sand! -= 2; g.lighthouse.fuel = 100;
  advanceFreight(g, t0 + 60 * 24 * HOUR); assert.equal(stockSP(g.freight.voyages[0].cargo), 2); assert.equal(reservedSP(g.freight.depots[PORT_ANCHOR]), 2);
}
{
  const g = fixture(); advanceFreight(g, t0 + HOUR);
  const v = g.freight.voyages.find(v => v.settledAt === undefined)!; assert(v);
  const destination = v.route.to;
  g.lighthouse.fuel = .0001; advanceFreight(g, t0 + 3 * HOUR);
  assert(v.settledAt); assert.equal(v.route.to, destination); assert.equal(g.freight.lines![VOLCANO_LINE].waiting, 'fuel');
  const n = g.freight.nextVoyage;
  applyAll(g, [{ op: 'refuelLighthouse', source: 'emergency', n: 1, id: 'volcano-refuel-001' }], 'a', t0 + 3 * HOUR);
  assert(g.freight.nextVoyage > n);
}
// Production -> island station -> airship -> industrial anchor -> factory input -> refining -> train -> manor.
{
  const g = fixture(); const e: LedgerEvent[] = [];
  withLedger(x => e.push(x), () => advanceFreight(g, t0 + 4 * HOUR));
  assert((g.railway.depot.stock.crude ?? 0) >= 2); assert(!g.warehouse.stock.fuel); assert(!g.warehouse.stock.crude);
  assert.throws(() => applyAll(g, [{ op: 'queueFactory', factory: 'refinery', recipe: 'fuel' }], 'a', t0 + 4 * HOUR), /火车/);
  withLedger(x => e.push(x), () => {
    applyAll(g, [{ op: 'enableRailway' }, { op: 'queueFactory', factory: 'refinery', recipe: 'fuel' }], 'a', t0 + 4 * HOUR);
    assert(!g.warehouse.stock.fuel);
    applyAll(g, [], 'a', t0 + 6 * HOUR);
  });
  assert.equal(g.warehouse.stock.fuel, 1); assert.equal(g.railway.delivered.fuel, 1);
  const refinery = e.filter(x => x.ref?.factory === 'refinery');
  assert(refinery.some(x => x.kind === 'convert-in' && x.resource === 'crude' && x.amount === 2));
  assert(refinery.some(x => x.kind === 'convert-out' && x.resource === 'fuel' && x.amount === 1));
  assert(e.some(x => x.resource === 'crude' && x.reason === 'freight-arrive' && x.to === 'shared:depot:volcano-anchor'));
  assert(e.some(x => x.resource === 'crude' && x.reason === 'volcano-port-handling' && x.to === 'shared:depot:rail-factory'));
  assert(!e.some(x => x.resource === 'crude' && x.to === 'shared:warehouse'));
}

{
  const g = fixture(); const e: LedgerEvent[] = [];
  withLedger(x => e.push(x), () => applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'crude', n: 2 }], 'a', 'volcano-purchase-001', t0));
  assert.equal(g.warehouse.stock.crude, 2); assert(!g.warehouse.stock.fuel); assert.equal(e.length, 2);
  applyStoryRequest(g, [{ op: 'emergencyPurchase', item: 'crude', n: 2 }], 'a', 'volcano-purchase-001', t0 + HOUR);
  assert.equal(g.warehouse.stock.crude, 2);
  assert.throws(() => applyStoryRequest(g, [{ op: 'buildVolcanoFacility', facility: 'oil', expected: 1 }], 'a', '', t0 + HOUR));
}
// Surplus minerals leave on the existing train; even after prolonged oil backpressure,
// refining can consume real port stock and create space without discarding ordinary cargo.
{
  const g = fixture(); applyAll(g, [{ op: 'enableRailway' }], 'a', t0);
  advanceFreight(g, t0 + 7 * 24 * HOUR);
  assert((g.warehouse.stock.ore ?? 0) > 0); assert((g.railway.depot.stock.crude ?? 0) >= 2);
  const minerals = Object.fromEntries(RESOURCES.map(id => [id, totals(g, id)]));
  for (const id of RESOURCES) assert.equal(minerals[id], g.volcanoIsland.produced[id]);
  applyAll(g, [{ op: 'queueFactory', factory: 'refinery', recipe: 'fuel' }], 'a', t0 + 7 * 24 * HOUR);
  advanceFreight(g, t0 + 7 * 24 * HOUR + 2 * HOUR);
  assert.equal(g.warehouse.stock.fuel, 1); assert(!g.warehouse.stock.crude);
}
// Both sides of the port and the vessel are independent. No future departure can use an
// upgrade to increase the capacity of an already departed flight.
{
  const g = fixture(); advanceFreight(g, t0 + 20 * MIN);
  const v = g.freight.voyages.find(v => v.settledAt === undefined)!; assert(v);
  const original = structuredClone(v.loaded);
  applyAll(g, [{ op: 'buildVolcanoFacility', facility: 'anchor', expected: 1 }], 'a', t0 + 20 * MIN);
  advanceFreight(g, t0 + 3 * HOUR);
  assert.equal(g.volcanoIsland.facilities.anchor.level, 2);
  assert.equal(g.volcanoIsland.facilities.mooring.level, 1); assert.equal(g.volcanoIsland.facilities.airship.level, 1);
  assert.deepEqual(v.loaded, original); assert.equal(g.freight.depots[PORT_ANCHOR].capacitySP, MOORING_SP[1]);
}

{ // the refinery opens long before the oil well, the tank is dry and the manor is full: fuel must still come
  const DAY = 24 * HOUR, start = () => {
    const g = newGarden('Refinery first', { id: 'a', nick: 'A' }, t0); g.loc = null; g.petals = 500;
    for (const project of ['farm', 'factory', 'resource-beach', 'sawmill', 'brick_kiln', 'factory_2', 'volcano_anchor', VOLCANO] as const) g.expansion.built.push({ project, at: t0, by: ['a'], names: ['A'] });
    normalize(g, t0); g.railway.enabled = true; g.lighthouse.fuel = 0;
    for (const f of ['mine', 'mooring', 'airship'] as const) g.volcanoIsland.facilities[f].construction = { target: 1, startedAt: t0, readyAt: t0, by: 'a' };
    g.expansion.built.push({ project: 'refinery', at: t0 + DAY, by: ['a'], names: ['A'] });
    g.volcanoIsland.facilities.oil.construction = { target: 1, startedAt: t0, readyAt: t0 + 3 * DAY, by: 'a' };
    return g;
  };
  const g = start(), depotCrude = (x: Garden) => x.railway.depot.stock.crude ?? 0;
  applyAll(g, [], 'a', t0 + 3 * DAY - HOUR);
  assert.equal(g.lighthouse.fuel, 0); assert(lampLit(g), 'the harbour keeps the lamp until the well stands');
  assert(freeSP(g.railway.depot) >= CRUDE_YARD_SP, 'minerals leave the crude shelves free');
  applyAll(g, [], 'a', t0 + 4 * DAY);
  assert(g.lighthouse.handed && Math.abs(g.lighthouse.fuel - 50) < 1e-6, 'a full tank at the handover, then the garden burns its own');
  assert(depotCrude(g) >= 2, 'crude reaches the refinery although the manor and the port are full of minerals');
  applyAll(g, [{ op: 'queueFactory', factory: 'refinery', recipe: 'fuel' } as never], 'a', t0 + 4 * DAY);
  applyAll(g, [], 'a', t0 + 5 * DAY);
  assert((g.warehouse.stock.fuel ?? 0) >= 1, 'the first batch comes home');
  g.lighthouse.fuel = 0; applyAll(g, [], 'a', t0 + 6 * DAY); assert.equal(g.lighthouse.fuel, 0, 'the tank is only filled once');
  const batch = start(), polled = start(); applyAll(batch, [], 'a', t0 + 4 * DAY);
  for (let h = 5; h <= 96; h += 7) applyAll(polled, [], 'a', t0 + h * HOUR); applyAll(polled, [], 'a', t0 + 4 * DAY);
  assert(Math.abs(batch.lighthouse.fuel - polled.lighthouse.fuel) < 1e-6); assert.equal(depotCrude(batch), depotCrude(polled));
}

function database(initial: Garden) {
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else release(); return [row]; }
    if (values[2] !== version) return []; state = JSON.parse(values[0] as string); version++; return [{ version }];
  }) as unknown as Sql;
  return { sql, read: () => state };
}
{
  const g = fixture(); join(g, { id: 'b', nick: 'B' }, t0); g.petals = 160;
  const db = database(g);
  const result = await Promise.allSettled(['a', 'b'].map(who => update(db.sql, 'VOLC01', (x) => applyStoryRequest(x, [{ op: 'buildVolcanoFacility', facility: 'oil', expected: 1 }], who, `volcano-build-race-${who}`, t0))));
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1); assert.equal(db.read().petals, 0);
}
{
  const g = fixture(); join(g, { id: 'b', nick: 'B' }, t0); const db = database(g);
  await Promise.all(['a', 'b'].map(who => update(db.sql, 'VOLC01', x => applyAll(x, [], who, t0 + HOUR))));
  const expected = fixture(); advanceFreight(expected, t0 + HOUR);
  assert.deepEqual(db.read().volcanoIsland.produced, expected.volcanoIsland.produced); assert.deepEqual(db.read().freight, expected.freight);
  await Promise.all(['a', 'b'].map(who => update(db.sql, 'VOLC01', x => applyAll(x, [], who, t0 + 2 * HOUR))));
  advanceFreight(expected, t0 + 2 * HOUR); assert.deepEqual(db.read().warehouse.stock, expected.warehouse.stock);
}
console.log('volcano: V1–3 independent facilities, seven-day offline/event parity, conservation, no-overflow loss, crude refinery chain, idempotent purchases and two-writer CAS');
