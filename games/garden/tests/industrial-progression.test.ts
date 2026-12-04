import assert from 'node:assert/strict';
import { newGarden, join, applyAll, tick, normalize, HOUR, type Garden } from '../src/sim';
import { availableRecipes, factoryLevel, ordersFor, FACTORIES, recipeFor } from '../src/industry';
import { availableProjects, constructionBlockers, layStone, projectOf, type ProjectId } from '../src/expansion';
import { ISLAND_DESIGN } from '../src/islands';
import { SELL_PRICE, EMERGENCY_CATALOG } from '../src/market';
import { applyRequest } from '../src/mysteries';
import { withLedger, type LedgerEvent } from '../src/economy';
import { freeSP, SP, have, type MaterialId } from '../src/materials';
import { TRAIN_SP } from '../src/railway';
import { applyTestCheat } from '../src/test-garden';

const now = Date.UTC(2026, 10, 17, 9);
const make = () => {
  const g = newGarden('Industrial test', { id: 'a', nick: 'A' }, now);
  join(g, { id: 'b', nick: 'B' }, now);
  return g;
};
function build(g: Garden, ...ids: ProjectId[]) {
  for (const project of ids) if (!g.expansion.built.some(p => p.project === project))
    g.expansion.built.push({ project, at: now, by: ['a', 'b'], names: ['A', 'B'] });
}
const act = (g: Garden, actions: Parameters<typeof applyAll>[1], t = now) => applyAll(g, actions, 'a', t);

// Show the next actionable gates without exposing projects whose prerequisites are still locked.
{
  const g = make();
  assert.deepEqual(constructionBlockers(g), []);
  build(g, 'farm', 'barn', 'factory', 'sawmill', 'brick_kiln', 'factory_2', 'blacksmith', 'blacksmith_2', 'mixer_2');
  g.islands.push({ ...ISLAND_DESIGN.farm, level: 3 }, { ...ISLAND_DESIGN.factory, level: 2 });
  g.warehouse.stock.cement = 1;
  assert(constructionBlockers(g).some(message => /仓库.*钢梁.*沥青/.test(message) && !message.includes('水泥')));
  assert(constructionBlockers(g).some(message => /飞艇.*卸货/.test(message)));
  assert.throws(() => layStone(g, 'a', 'cable_platform_1', now), /飞艇.*卸货/);
  g.freight.deliveredRoutes = { fixture: 'lava-airship' };
  assert(availableProjects(g).some(p => p.id === 'cable_platform_1'));
  assert(!constructionBlockers(g).some(message => /飞艇.*卸货/.test(message)));
}

// The metal prerequisite for the cable station has a legal, acyclic production source.
{
  const g = make();
  build(g, 'factory', 'factory_2', 'resource-volcano', 'sawmill', 'brick_kiln', 'glass_workshop');
  assert(availableProjects(g).some(p => p.id === 'blacksmith'));
  build(g, 'blacksmith', 'mixer');
  assert.equal(factoryLevel(g, 'blacksmith'), 1);
  assert.deepEqual(availableRecipes(g, 'blacksmith').map(r => r.id), ['metal']);
  assert.throws(() => act(g, [{ op: 'queueFactory', factory: 'blacksmith', recipe: 'steel' }]), /不能做/);
  build(g, 'blacksmith_2', 'mixer_2');
  assert.deepEqual(availableRecipes(g, 'blacksmith').map(r => r.output), ['metal', 'steel']);
  assert.deepEqual(availableRecipes(g, 'mixer').map(r => r.output), ['cement', 'asphalt']);
  for (const id of ['blacksmith', 'mixer'] as const) assert(availableProjects(g).some(p => p.id === `${id}_3`));
}

// Upgrades preserve paid work. Waiting work snapshots speed and inputs before its raw cargo arrives.
{
  const g = make(); build(g, 'factory', 'blacksmith', 'blacksmith_2');
  g.railway.enabled = true;
  act(g, [{ op: 'queueFactory', factory: 'blacksmith', recipe: 'steel' }]);
  const o = ordersFor(g, 'blacksmith')[0];
  assert.deepEqual(o.awaitingInputs, { metal: 4 }); assert.equal(o.amount, 2);
  const duration = o.readyAt - o.startedAt;
  assert.equal(duration, 9.6 * HOUR);
  build(g, 'blacksmith_3');
  g.railway.depot.stock = { metal: 4 };
  tick(g, now + HOUR);
  assert.equal(o.awaitingInputs, undefined);
  assert.equal(o.readyAt - o.startedAt, duration);
  assert.deepEqual(o.inputs, { metal: 4 }); assert.equal(o.amount, 2);
  const saved = normalize(JSON.parse(JSON.stringify(g)), now + HOUR);
  assert.equal(ordersFor(saved, 'blacksmith')[0].readyAt, o.readyAt);
}

// Steel/asphalt queued before the metal/cement they need do not block the orders that make it.
{
  const g = make(); build(g, 'factory', 'blacksmith', 'blacksmith_2', 'mixer', 'mixer_2');
  g.railway.enabled = true; g.railway.depot.stock = { ore: 8, brick: 4, stone: 8 };
  for (const [factory, recipe] of [['blacksmith', 'steel'], ['blacksmith', 'metal'], ['blacksmith', 'metal'], ['mixer', 'asphalt'], ['mixer', 'cement']] as const)
    act(g, [{ op: 'queueFactory', factory, recipe }]);
  tick(g, now + 60_000);
  const [steel, first, second] = ordersFor(g, 'blacksmith');
  assert(steel.awaitingInputs && !first.awaitingInputs && !second.awaitingInputs);
  assert.equal(second.startedAt, first.readyAt, 'one blacksmith order runs at a time');
  for (let h = 1; h <= 96; h++) tick(g, now + h * HOUR);
  assert.equal(have(g.warehouse, 'steel'), 2);
  assert.equal(have(g.warehouse, 'asphalt'), 4);
  assert.equal(ordersFor(g, 'blacksmith').length + ordersFor(g, 'mixer').length, 0);
}
// A later order supplied directly still waits for the skipped order that now finishes last.
{
  const g = make(); build(g, 'factory', 'mixer', 'mixer_2');
  g.railway.enabled = true; g.railway.depot.stock = { brick: 8, stone: 12 };
  for (const recipe of ['asphalt', 'cement', 'cement'] as const) act(g, [{ op: 'queueFactory', factory: 'mixer', recipe }]);
  let t = now;
  while (ordersFor(g, 'mixer')[0].awaitingInputs && t < now + 96 * HOUR) tick(g, t += 10 * 60_000);
  const stock = g.railway.depot.stock; stock.brick = (stock.brick ?? 0) + 4; stock.stone = (stock.stone ?? 0) + 4;
  act(g, [{ op: 'queueFactory', factory: 'mixer', recipe: 'cement' }], t);
  const started = ordersFor(g, 'mixer').filter(o => !o.awaitingInputs).sort((a, b) => a.startedAt - b.startedAt);
  assert(started.some(o => o.recipe === 'asphalt') && started.length >= 2);
  for (let i = 1; i < started.length; i++) assert(started[i].startedAt >= started[i - 1].readyAt, 'mixer orders never overlap');
}

// Each newly available recipe traverses the actual train and ledger, without credit at order time.
for (const [factory, recipe] of [['blacksmith', 'metal'], ['blacksmith', 'steel'], ['mixer', 'cement'], ['mixer', 'asphalt'], ['refinery', 'fuel']] as const) {
  const g = make(); build(g, 'factory', factory, `${factory}_2`);
  const r = availableRecipes(g, factory).find(r => r.id === recipe)!;
  g.railway.enabled = true; g.railway.depot.stock = { ...r.inputs };
  const events: LedgerEvent[] = [];
  withLedger(e => events.push(e), () => {
    act(g, [{ op: 'queueFactory', factory, recipe }]);
    assert.equal(have(g.warehouse, r.output), 0);
    tick(g, now + 24 * HOUR);
  });
  assert.equal(have(g.warehouse, r.output), r.amount);
  assert.equal(ordersFor(g, factory).length, 0);
  assert.equal(events.filter(e => e.kind === 'convert-out' && e.resource === r.output).length, 1);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  const before = JSON.stringify(g.warehouse.stock); tick(g, now + 25 * HOUR);
  assert.equal(JSON.stringify(g.warehouse.stock), before);
}

// Legacy non-rail clients pay for the scaled batch and receive the same amount they ordered.
{
  const g = make(); build(g, 'factory', 'blacksmith', 'blacksmith_2');
  g.warehouse.stock = { ore: 4 };
  const events: LedgerEvent[] = [];
  withLedger(e => events.push(e), () => act(g, [{ op: 'supplyFactory', factory: 'blacksmith', recipe: 'metal' }]));
  assert.equal(have(g.warehouse, 'ore'), 0);
  assert.equal(events.find(e => e.resource === 'ore')?.amount, 4);
  const o = ordersFor(g, 'blacksmith')[0];
  assert.equal(o.amount, 2);
  act(g, [{ op: 'dispatchFactory', factory: 'blacksmith', id: o.id }], o.readyAt);
  normalize(g, o.readyAt + 60_000);
  assert.equal(have(g.warehouse, 'metal'), 2);
}

// Conservative sales cannot multiply money through processing or emergency imports.
{
  const g = make();
  build(g, 'factory', 'blacksmith', 'mixer', 'refinery', 'blacksmith_3', 'mixer_3', 'refinery_3');
  for (const f of FACTORIES) for (const base of f.recipes) {
    const r = recipeFor(g, f.id, base);
    const inputs = Object.entries(r.inputs).reduce((n, [id, amount]) => n + amount! * (SELL_PRICE[id as MaterialId] ?? 0), 0);
    assert(r.amount * SELL_PRICE[r.output]! <= inputs, `${r.id}: no profitable processing loop`);
    assert(r.amount * SP[r.output] <= TRAIN_SP[0], `${r.id}: batch fits the starter train`);
  }
  for (const [id, price] of Object.entries(EMERGENCY_CATALOG)) assert(price >= SELL_PRICE[id as MaterialId]! * 10);
  assert.equal(SELL_PRICE.seed, 4); assert.equal(SELL_PRICE.ice, 2);
  g.warehouse.stock = { wood: 3 }; const petals = g.petals;
  applyRequest(g, [{ op: 'sell', what: 'wood', n: 2 }], 'a', 'market-sell-request-001', now, applyAll);
  applyRequest(g, [{ op: 'sell', what: 'wood', n: 2 }], 'a', 'market-sell-request-001', now, applyAll);
  assert.equal(g.petals, petals + 2); assert.equal(have(g.warehouse, 'wood'), 1);
  assert.throws(() => act(g, [{ op: 'sell', what: 'wood', n: Number.MAX_VALUE }]), /要卖/);
}

// Fuel purchases work without a lit lighthouse, preserve the destination reservation, and reject atomically.
{
  const g = make(); g.petals = 600; g.lighthouse.fuel = 0;
  act(g, [{ op: 'emergencyPurchase', item: 'fuel', n: 2 }]);
  assert.equal(have(g.warehouse, 'fuel'), 2); assert.equal(g.petals, 480);
  g.warehouse.stock = { wood: 49 }; assert.equal(freeSP(g.warehouse), 2);
  assert.throws(() => act(g, [{ op: 'emergencyPurchase', item: 'fuel', n: 2 }]), /空间/);
  assert.equal(g.petals, 480); assert.equal(have(g.warehouse, 'fuel'), 0);
}

// Operator fixtures remain exclusive to test gardens and repeat without resetting existing orders.
{
  const g = make();
  assert.throws(() => applyTestCheat(g, { kind: 'industry', level: 2 }, now), /测试花园/);
  g.test = true; applyTestCheat(g, { kind: 'industry', level: 2 }, now);
  act(g, [{ op: 'queueFactory', factory: 'blacksmith', recipe: 'metal' }]);
  const saved = structuredClone(ordersFor(g, 'blacksmith'));
  applyTestCheat(g, { kind: 'industry', level: 2 }, now);
  assert.deepEqual(ordersFor(g, 'blacksmith'), saved);
  assert(projectOf('refinery_3'));
}
console.log('industrial progression: tier gates, snapshot upgrades, train deliveries, ledger, trade and operator access passed');
