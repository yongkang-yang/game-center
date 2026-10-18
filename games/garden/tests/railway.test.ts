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
