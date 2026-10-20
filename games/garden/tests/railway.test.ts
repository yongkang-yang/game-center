import assert from 'node:assert/strict';
import { newGarden, normalize, applyAll, tick, HOUR, type Garden } from '../src/sim';
import { enableRailway, sendRailway, settleRailway, LEG_MS, TRAIN_SP, stockSP } from '../src/railway';
import { queueFactory, ordersFor, collectFactory } from '../src/industry';
import { have, store, inboundOf, SP } from '../src/materials';
import { withLedger, type LedgerEvent } from '../src/economy';

const t = 1800000000000;
function make() {
  const g = newGarden('rail', { id: 'a', nick: '甲' }, t);
  g.expansion.built = ['factory', 'sawmill'].map((project) => ({ project: project as never, at: t, by: ['a'], names: ['甲'] }));
  return g;
}
// Migration, allocation and trips in shared SP (wood = 2 SP: a Lv1 train carries 8 wood).
{
  const g = make(); delete (g as Partial<Garden>).railway; normalize(g, t);
  assert.equal(g.railway.enabled, false); assert.equal(g.railway.trip, null);
  assert.throws(() => enableRailway(newGarden('locked', { id: 'a', nick: '甲' }, t), t));
  enableRailway(g, t); enableRailway(g, t); assert.equal(g.railway.nextTrip, 1);
  store(g.warehouse, 'wood', 32); sendRailway(g, 'wood', 24, t);
  assert.equal(have(g.warehouse, 'wood'), 8);
  assert.equal(stockSP(g.railway.trip!.cargo), TRAIN_SP[0]); assert.equal(g.railway.trip!.cargo.wood, TRAIN_SP[0] / SP.wood);
  assert.equal(g.railway.outgoing.wood, 16);
  settleRailway(g, t + LEG_MS);
  assert.equal(have(g.railway.depot, 'wood'), 8); assert.equal(g.railway.trip?.to, 'home'); assert.deepEqual(g.railway.trip?.cargo, {});
  settleRailway(g, t + LEG_MS * 5);
  assert.equal(have(g.railway.depot, 'wood'), 24); assert.equal(g.railway.trip, null); assert.deepEqual(g.railway.outgoing, {});
  const snapshot = structuredClone(g.railway); settleRailway(g, t + 10000 * HOUR);
  assert.equal(have(g.railway.depot, 'wood'), 24); assert.equal(g.railway.nextTrip, snapshot.nextTrip);
  for (const n of [0, -1, NaN, Infinity, 1.5]) assert.throws(() => sendRailway(g, 'wood', n, t + 10000 * HOUR));
}
// Factory orders use the station stock; the train reserves manor space; arrival is the only credit.
{
  const g = make(); g.railway.level = 2; enableRailway(g, t); store(g.warehouse, 'wood', 16); sendRailway(g, 'wood', 16, t); settleRailway(g, t + LEG_MS);
  queueFactory(g, 'sawmill', 'plank', 'a', t + LEG_MS);
  assert.equal(have(g.railway.depot, 'wood'), 14); assert.equal(have(g.warehouse, 'wood'), 0);
  settleRailway(g, t + LEG_MS + 5 * 60000);
  assert.equal(g.railway.trip?.to, 'home'); assert.equal(g.railway.trip?.cargo.plank, 1);
  assert.equal(inboundOf(g.warehouse, 'plank'), 1); assert.equal(ordersFor(g, 'sawmill').length, 0);
  // Unrelated stock cannot take the reserved space (100 SP − 2 SP reserved = 49 planks).
  assert.equal(store(g.warehouse, 'plank', 80), 49);
  settleRailway(g, t + 2 * LEG_MS + 5 * 60000);
  assert.equal(have(g.warehouse, 'plank'), 50); assert.equal(inboundOf(g.warehouse, 'plank'), 0);
  tick(g, t + 1000 * HOUR); assert.equal(have(g.warehouse, 'plank'), 50);
  assert.throws(() => collectFactory(g, 'sawmill', 'missing', t + 1000 * HOUR));
}
// Full destination: no debit, disappearance or permanent loss. Free space resumes transport.
{
  const g = make(); assert.equal(store(g.warehouse, 'plank', 80), 50); // 100 SP full
  g.industry.queues.sawmill = [{ id: 'old', recipe: 'plank', output: 'plank', amount: 1, by: 'a', orderedAt: t, startedAt: t, readyAt: t + 60000 }];
  enableRailway(g, t); settleRailway(g, t + 20 * HOUR);
  assert.equal(ordersFor(g, 'sawmill').length, 1); assert.equal(g.railway.trip, null);
  g.warehouse.stock.plank = 49; settleRailway(g, t + 20 * HOUR);
  assert.equal(g.railway.trip?.to, 'factory');
  settleRailway(g, t + 21 * HOUR);
  assert.equal(have(g.warehouse, 'plank'), 50); assert.equal(ordersFor(g, 'sawmill').length, 0);
}
// Coarse offline settlement and small ticks produce identical accounts, trip IDs and complete ledger events.
{
  const base = make(); base.railway.level = 3; base.warehouse.level = 3; store(base.warehouse, 'wood', 64);
  enableRailway(base, t); sendRailway(base, 'wood', 64, t);
  base.industry.queues.sawmill = Array.from({ length: 4 }, (_, i) => ({ id: `o${i}`, recipe: 'plank', output: 'plank', amount: 1, by: 'a', orderedAt: t, startedAt: t, readyAt: t + (i + 1) * 5 * 60000 }));
  const a = structuredClone(base), b = structuredClone(base);
  const ea: LedgerEvent[] = [], eb: LedgerEvent[] = [];
  withLedger((e) => ea.push(e), () => settleRailway(a, t + 24 * HOUR));
  withLedger((e) => eb.push(e), () => { for (let k = 1; k <= 1440; k++) settleRailway(b, t + k * 60000); });
  assert.deepEqual(a.railway, b.railway); assert.deepEqual(a.warehouse, b.warehouse); assert.deepEqual(a.industry, b.industry);
  assert.deepEqual(ea.map((e) => e.id).sort(), eb.map((e) => e.id).sort());
  assert.deepEqual([...ea].sort((a, b) => a.id.localeCompare(b.id)), [...eb].sort((a, b) => a.id.localeCompare(b.id)),
    'offline settlement preserves every event timestamp and business day');
  assert.equal(new Set(ea.map((e) => e.id)).size, ea.length);
  // Four planks were produced once each; every other step is a transfer.
  assert.equal(ea.filter((e) => e.kind === 'convert-out').length, 4);
  assert.equal(ea.filter((e) => e.kind === 'create').length, 0);
  assert.equal(TRAIN_SP.length, 3);
}
// BD-297: an overnight replay credits the same home-arrival business time as an online tick.
{
  const base = make(), arrivesAt = t + LEG_MS;
  base.railway.enabled = true; base.railway.at = 'factory'; base.railway.nextTrip = 2;
  base.railway.trip = { id: 1, from: 'factory', to: 'home', departedAt: t, arrivesAt, cargo: { plank: 1 } };
  const online = structuredClone(base), offline = structuredClone(base);
  const a: LedgerEvent[] = [], b: LedgerEvent[] = [];
  withLedger((e) => a.push(e), () => settleRailway(online, arrivesAt));
  withLedger((e) => b.push(e), () => settleRailway(offline, t + 24 * HOUR));
  assert.equal(a.length, 1); assert.equal(a[0].at, arrivesAt);
  assert.deepEqual(b, a, 'same event ID, timestamp and business day after an overnight settlement');
  assert.deepEqual(offline.warehouse, online.warehouse);
  withLedger((e) => b.push(e), () => settleRailway(offline, t + 48 * HOUR));
  assert.equal(b.length, 1, 'a later retry cannot credit the arrival again');
}
// Construction needs are protected from allocation.
{
  const g = make(); enableRailway(g, t);
  g.expansion.site = { project: 'brick_kiln', openedAt: t, stones: {}, delivered: {}, startedAt: null, readyAt: null };
  store(g.warehouse, 'wood', 16); assert.throws(() => sendRailway(g, 'wood', 9, t));
  sendRailway(g, 'wood', 8, t); assert.equal(have(g.warehouse, 'wood'), 8);
}
// Upgrades, and with the railway on the 1-minute supply/dispatch shortcut is closed.
{
  const g = make(); g.petals = 500;
  applyAll(g, [{ op: 'enableRailway' }, { op: 'upgradeRailway' }, { op: 'upgradeRailway' }], 'a', t);
  assert.equal(g.railway.level, 3); assert.equal(g.petals, 260);
  assert.throws(() => applyAll(g, [{ op: 'upgradeRailway' }], 'a', t));
  store(g.warehouse, 'wood', 10);
  assert.throws(() => applyAll(g, [{ op: 'supplyFactory', factory: 'sawmill', recipe: 'plank' }], 'a', t), /小火车/);
}
console.log('railway: shared SP, keyed reservations, offline conservation and ledger ids, capacity pause, construction protection, upgrades');

// BD-231: real order demand, not a manual dispatch; unpaid requests hold no ledger stock.
{
  const g = make(); enableRailway(g, t); g.warehouse.stock.wood = 10;
  applyAll(g, [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }], 'a', t);
  const order = ordersFor(g, 'sawmill')[0];
  assert.deepEqual(order.awaitingInputs, { wood: 2 });
  assert.equal(g.railway.trip?.cargo.wood, 2, 'partial train departs without waiting for a full load');
  assert.equal(have(g.warehouse, 'wood'), 8, 'unrequested raw stock stays at the manor');
  assert.equal(have(g.railway.depot, 'wood'), 0);
  assert.equal(inboundOf(g.railway.depot, 'wood'), 2);
  applyAll(g, [], 'a', t + LEG_MS - 1);
  assert(order.awaitingInputs, 'in-transit materials cannot start production');
  applyAll(g, [], 'a', t + LEG_MS);
  assert(!order.awaitingInputs); assert.equal(order.startedAt, t + LEG_MS);
  assert.equal(order.readyAt, t + LEG_MS + 5 * 60000);
  applyAll(g, [], 'a', t + 2 * LEG_MS + 5 * 60000);
  assert.equal(g.warehouse.stock.plank, 1);
  assert.equal(g.railway.trip, null);
}
// Real production, reservations and complete ledger output agree for irregular polls and seven offline days.
{
  const base = make(); enableRailway(base, t); base.warehouse.level = 3; base.warehouse.stock.wood = 30;
  applyAll(base, [
    { op: 'setRailwaySafetyStock', material: 'wood', amount: 8 },
    ...Array.from({ length: 4 }, () => ({ op: 'queueFactory' as const, factory: 'sawmill', recipe: 'plank' })),
  ], 'a', t);
  const runs = [structuredClone(base), structuredClone(base), structuredClone(base)];
  const events: LedgerEvent[][] = [[], [], []];
  for (const [i, g] of runs.entries()) withLedger((e) => events[i].push(e), () => {
    if (i < 2) for (let at = t; at < t + 7 * 24 * HOUR; at += i === 0 ? 60000 : 1234567) applyAll(g, [], 'a', at);
    applyAll(g, [], 'a', t + 7 * 24 * HOUR);
  });
  for (const g of runs.slice(1)) {
    assert.deepEqual(g.railway, runs[0].railway); assert.deepEqual(g.industry, runs[0].industry);
    assert.deepEqual(g.warehouse, runs[0].warehouse);
  }
  assert.deepEqual(events[1], events[0]); assert.deepEqual(events[2], events[0]);
  assert.equal(new Set(events[0].map((e) => e.id)).size, events[0].length);
  assert.equal(runs[0].railway.depot.stock.wood, 8, 'pipeline stock counts toward the target');
  assert.equal(runs[0].warehouse.stock.wood, 14); assert.equal(runs[0].warehouse.stock.plank, 4);
}
// Construction reservations precede automatic supply; donated materials no longer need protection.
{
  const g = make(); enableRailway(g, t); g.warehouse.stock.wood = 10;
  g.expansion.site = { project: 'brick_kiln', openedAt: t, stones: {}, delivered: {}, startedAt: null, readyAt: null };
  applyAll(g, [{ op: 'setRailwaySafetyStock', material: 'wood', amount: 8 }], 'a', t);
  assert.equal(g.warehouse.stock.wood, 8); assert.equal(g.railway.trip?.cargo.wood, 2);
  g.expansion.site.delivered.wood = 8;
  applyAll(g, [], 'a', t);
  assert.equal(g.warehouse.stock.wood, 2); assert.equal(g.railway.outgoing.wood, 6);
  assert.throws(() => applyAll(g, [{ op: 'setRailwaySafetyStock', material: 'souvenir', amount: 8 }], 'a', t));
  assert.throws(() => applyAll(g, [{ op: 'setRailwaySafetyStock', material: 'wood', amount: 81 }], 'a', t));
}
// Port stock is independent. Construction needs come home only in a reserved train trip.
{
  const g = make(); enableRailway(g, t); g.railway.at = 'factory'; g.railway.depot.stock = { wood: 20 };
  g.expansion.site = { project: 'brick_kiln', openedAt: t, stones: {}, delivered: {}, startedAt: null, readyAt: null };
  applyAll(g, [], 'a', t);
  assert.equal(g.railway.trip?.cargo.wood, 8); assert.equal(g.railway.depot.stock.wood, 12);
  assert.equal(g.warehouse.stock.wood, undefined); assert.equal(inboundOf(g.warehouse, 'wood'), 8);
  applyAll(g, [], 'a', t + LEG_MS);
  assert.equal(g.warehouse.stock.wood, 8); assert.equal(g.railway.trip, null);
}
// Capacity changed while a mixed manifest was in flight: all residual cargo stays reserved.
{
  const g = make(); enableRailway(g, t); g.railway.depot.capacitySP = 4;
  g.railway.trip = { id: 1, from: 'home', to: 'factory', departedAt: t, arrivesAt: t + LEG_MS, cargo: { wood: 4, stone: 2 } };
  g.railway.nextTrip = 2; g.railway.depot.inbound = { 'rail-trip-1': { wood: 4, stone: 2 } };
  settleRailway(g, t + LEG_MS);
  assert.equal(g.railway.depot.stock.wood, 2); assert.deepEqual(g.railway.trip?.cargo, { wood: 2, stone: 2 });
  assert.equal(inboundOf(g.railway.depot, 'wood'), 2); assert.equal(inboundOf(g.railway.depot, 'stone'), 2);
  const before = structuredClone(g.railway); settleRailway(g, t + LEG_MS);
  assert.deepEqual(g.railway, before);
  g.railway.depot.capacitySP = 16; settleRailway(g, t + 2 * LEG_MS);
  assert.deepEqual(g.railway.depot.stock, { wood: 4, stone: 2 }); assert.equal(g.railway.trip, null);
}
console.log('BD-231 railway: automatic demand, unpaid inputs, safety stock, construction, multi-day ledger equivalence and mixed partial unload');

// Reconcile actual state observations with emitted movements/conversions; pending demand is not money.
{
  const { accountBalances } = await import('../../../lib/garden-ledger');
  const g = make(); enableRailway(g, t); g.warehouse.stock.wood = 12;
  const before = accountBalances(g), events: LedgerEvent[] = [];
  withLedger((e) => events.push(e), () => {
    applyAll(g, [
      { op: 'queueFactory', factory: 'sawmill', recipe: 'plank' },
      { op: 'setRailwaySafetyStock', material: 'wood', amount: 4 },
    ], 'a', t);
    applyAll(g, [], 'a', t + 2 * HOUR);
  });
  const expected = new Map(before.map((b) => [`${b.account}|${b.resource}`, b.amount]));
  for (const e of events) for (const [account, delta] of [[e.from, -e.amount], [e.to, e.amount]] as const) {
    if (account?.startsWith('shared:') || account?.startsWith('personal:')) {
      const key = `${account}|${e.resource}`; expected.set(key, (expected.get(key) ?? 0) + delta);
    }
  }
  const actual = new Map(accountBalances(g).map((b) => [`${b.account}|${b.resource}`, b.amount]));
  for (const key of new Set([...actual.keys(), ...expected.keys()])) assert.equal(actual.get(key) ?? 0, expected.get(key) ?? 0, key);
  assert.equal(events.filter((e) => e.kind === 'convert-out').length, 1);
  assert.equal(events.filter((e) => e.kind === 'create').length, 0, 'transport never creates income');
}
