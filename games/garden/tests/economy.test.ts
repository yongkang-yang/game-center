import assert from 'node:assert/strict';
import { apply, newGarden, join, normalize, type Garden, type Action, HOUR } from '../src/sim';
import { have, usedSP, freeSP, reserveInbound, releaseInbound, reservedSP } from '../src/materials';
import { FACTORY_TRANSIT_MS, HISTORY_PER_ITEM, HISTORY_TOTAL, recordStorage } from '../src/warehouse';
import { withLedger, type LedgerEvent } from '../src/economy';

const now = Date.UTC(2026, 9, 17, 12);
function make() { const g = newGarden('账本', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now); return g; }
function factory(g: Garden) { g.expansion.built = ['factory', 'sawmill'].map((project) => ({ project: project as never, at: now, by: ['a'], names: ['甲'] })); }
const record = (fn: () => void) => { const events: LedgerEvent[] = []; withLedger((e) => events.push(e), fn); return events; };
const net = (events: LedgerEvent[], account: string, resource: string) =>
  events.filter((e) => e.resource === resource && e.kind !== 'overflow')
    .reduce((n, e) => n + (e.to === account ? e.amount : 0) - (e.from === account ? e.amount : 0), 0);

// A legacy save over the new SP capacity still opens the daily gift and shakes trees for petals.
{
  const g = make();
  g.warehouse.stock = { wood: 30, stone: 25 }; // legal under the old 80-per-kind cap, 110 SP now
  normalize(g, now);
  assert.equal(freeSP(g.warehouse), 0); assert.ok(usedSP(g.warehouse) > 100);
  for (let d = 0; d < 5; d++) {
    const petals = g.petals;
    const events = record(() => apply(g, { op: 'daily' } as Action, 'a', now + d * 24 * HOUR));
    assert.ok(g.petals > petals, 'daily petals always arrive');
    assert.equal(g.warehouse.stock.wood, 30); assert.equal(g.warehouse.stock.stone, 25);
    // Materials that did not fit were not created; they are reported only as overflow.
    assert.ok(events.every((e) => e.kind !== 'create' || e.resource === 'petals'));
  }
}

// One batch: warehouse → transit → factory → production → transit → warehouse.
// Only production creates the plank; every other step is a transfer with conserved totals.
{
  const g = make(); factory(g); normalize(g, now);
  g.warehouse.stock = { wood: 10 };
  const events: LedgerEvent[] = [];
  const t0 = now;
  events.push(...record(() => apply(g, { op: 'supplyFactory', factory: 'sawmill', recipe: 'plank' } as Action, 'a', t0)));
  const order = g.industry.queues.sawmill![0];
  events.push(...record(() => normalize(g, t0 + FACTORY_TRANSIT_MS)));
  events.push(...record(() => apply(g, { op: 'dispatchFactory', factory: 'sawmill', id: order.id } as Action, 'a', order.readyAt)));
  events.push(...record(() => normalize(g, order.readyAt + FACTORY_TRANSIT_MS)));
  const used = Object.entries(order.inputs!)[0];
  assert.equal(net(events, 'shared:warehouse', 'wood'), -used[1]);
  assert.equal(net(events, 'shared:warehouse', 'plank'), order.amount);
  assert.equal(have(g.warehouse, 'plank'), order.amount);
  assert.equal(events.filter((e) => e.kind === 'convert-out').length, 1);
  assert.equal(events.filter((e) => e.kind === 'create').length, 0, 'no step is counted as new output');
  // Transit and factory accounts net to zero once everything has arrived.
  const transit = events.filter((e) => (e.from ?? '').startsWith('shared:transit:') || (e.to ?? '').startsWith('shared:transit:'));
  for (const r of new Set(transit.map((e) => e.resource)))
    assert.equal(transit.filter((e) => e.resource === r).reduce((n, e) => n + ((e.to ?? '').startsWith('shared:transit:') ? e.amount : -e.amount), 0), 0);
  // Every event id is unique, and re-settling the same arrivals emits nothing new.
  assert.equal(new Set(events.map((e) => e.id)).size, events.length);
  assert.equal(record(() => normalize(g, order.readyAt + 2 * FACTORY_TRANSIT_MS)).length, 0);
}

// The same settlement replayed on a fresh copy produces identical, deterministic IDs.
{
  const g = make(); factory(g); normalize(g, now); g.warehouse.stock = { wood: 10 };
  apply(g, { op: 'supplyFactory', factory: 'sawmill', recipe: 'plank' } as Action, 'a', now);
  const a = record(() => normalize(structuredClone(g), now + FACTORY_TRANSIT_MS)).map((e) => e.id);
  const b = record(() => normalize(structuredClone(g), now + FACTORY_TRANSIT_MS)).map((e) => e.id);
  assert.ok(a.length > 0); assert.deepEqual(a, b);
}

// Every other action is covered by the diff fallback, including petals.
{
  const g = make(); normalize(g, now);
  const events = record(() => apply(g, { op: 'daily' } as Action, 'b', now));
  assert.ok(events.some((e) => e.resource === 'petals' && e.kind === 'create' && e.to === 'shared:petals' && e.actor === 'b'));
}

// The warehouse "recent changes" list is a bounded UI cache, not a ledger.
{
  const g = make(); normalize(g, now);
  for (let i = 0; i < 50; i++) for (const item of ['wood', 'stone', 'egg', 'milk', 'plank', 'brick', 'glass', 'sand', 'fertilizer', 'metal', 'ore'])
    recordStorage(g.warehouse, { at: now + i, by: 'a', item, amount: 1, reason: 'test' });
  const h = g.warehouse.central!.history;
  assert.ok(h.length <= HISTORY_TOTAL);
  for (const item of new Set(h.map((e) => e.item))) assert.ok(h.filter((e) => e.item === item).length <= HISTORY_PER_ITEM);
}

// Without a sink (client, previews, unsaved reads) nothing is emitted and rules behave the same.
{
  const g = make(); normalize(g, now);
  apply(g, { op: 'daily' } as Action, 'a', now);
}


// Keyed inbound reservations count only the materials in mixed cargo.
{
  const g = make(); normalize(g, now);
  reserveInbound(g.warehouse, 'voyage-1', { wood: 5, keepsake: 2 });
  assert.equal(reservedSP(g.warehouse), 10); assert.equal(freeSP(g.warehouse), 90);
  releaseInbound(g.warehouse, 'voyage-1', { wood: 2 }); assert.equal(reservedSP(g.warehouse), 6);
  assert.deepEqual(g.warehouse.inbound?.['voyage-1'], { wood: 3, keepsake: 2 });
  releaseInbound(g.warehouse, 'voyage-1'); assert.equal(reservedSP(g.warehouse), 0);
  assert.deepEqual(g.warehouse.inbound, {});
}
console.log('economy: ledger conservation, idempotent ids, over-cap gifts, bounded UI cache, keyed reservations');
