// Every material has somewhere to go, and the build order never asks for something the garden cannot make yet.
import assert from 'node:assert/strict';
import { applyAll, newGarden, normalize, join, HERB_BOOST, HOUR, speciesOf, type Garden } from '../src/sim';
import { withLedger, type LedgerEvent } from '../src/economy';
import { CRAFTS, CRAFT_KINDS, WIDE_CRAFTS } from '../src/craft-recipes';
import { craftMissing, knownCrafts } from '../src/crafts';
import { FACILITY_ORDER, facilityHint, nextFacility, type GuidedIsland } from '../src/facility-guide';
import { ORDER_REST_MS, ORDER_SWAP_MS, canFill, orderReward, orderSize, orderable, settleHarborOrders } from '../src/harbor-orders';
import { NOT_ORDERED, SELL_PRICE } from '../src/market';
import { MATERIALS, have, type MaterialId } from '../src/materials';
import { producible } from '../src/material-flow';
import { FACTORIES } from '../src/industry';
import { PROJECTS, availableProjects, constructionWaiting, deliver, layStone, settleExpansion, type ProjectId } from '../src/expansion';
import { nextStep, recommendedProject } from '../src/construction-guide';
import { buildResourceFacility } from '../src/resource-island';
import { buildVolcanoFacility } from '../src/volcano-island';
import { buildSnowFacility } from '../src/snow-island';
import { buildTropicalFacility } from '../src/tropical-island';

const t0 = Date.UTC(2026, 10, 17, 9), A = { id: 'a', nick: 'A' }, B = { id: 'b', nick: 'B' };
const fresh = () => { const g = newGarden('flow', A, t0); join(g, B, t0); g.loc = null; g.warehouse.capacitySP = 1e6; return g; };
const built = (g: Garden, ...ids: string[]) => { for (const project of ids) if (!g.expansion.built.some(b => b.project === project)) g.expansion.built.push({ project: project as ProjectId, at: t0, by: ['a', 'b'], names: [] }); };

// --- 1. every item has a use that is not just being sold
{
  const usedBy = (id: MaterialId) => [
    ...(FACTORIES.some(f => f.recipes.some(r => r.inputs[id])) ? ['workshop'] : []), ...(PROJECTS.some(p => p.materials[id]) ? ['building'] : []),
    ...(CRAFTS.some(r => r.inputs[id]) ? ['craft'] : []),
  ];
  const farm: MaterialId[] = ['egg', 'milk'], fed: MaterialId[] = ['fertilizer', 'spirit_herb'], burnt: MaterialId[] = ['fuel'];
  for (const m of MATERIALS) {
    const uses = usedBy(m.id);
    assert(uses.length || farm.includes(m.id) || fed.includes(m.id) || burnt.includes(m.id), `${m.name} has a use`);
    // Buildings run out one day. What the factories and islands keep producing needs a use that does not.
    if (!farm.includes(m.id)) assert(uses.includes('workshop') || uses.includes('craft') || fed.includes(m.id) || SELL_PRICE[m.id] && !NOT_ORDERED.includes(m.id), `${m.name} has a lasting use`);
    assert(SELL_PRICE[m.id], `${m.name} can always be sold as well`);
  }
  assert(usedBy('plank').includes('building') && usedBy('plank').includes('craft'), 'planks build and furnish');
  assert.deepEqual([...CRAFTS.map(r => r.kind)].filter(k => k !== 'pot').sort(), [...CRAFT_KINDS].sort());
  for (const k of WIDE_CRAFTS) assert((CRAFT_KINDS as readonly string[]).includes(k));
}

// --- 2. crafting
{
  const g = fresh(); g.warehouse.stock = { plank: 6, wood: 4 };
  assert.throws(() => applyAll(g, [{ op: 'craft', kind: 'picnic_table' }], 'a', t0), /木工作坊/);
  built(g, 'manor_woodshop');
  assert.throws(() => applyAll(g, [{ op: 'craft', kind: 'throne' }], 'a', t0), /没有这种/);
  assert.throws(() => applyAll(g, [{ op: 'craft', kind: 'spirit_pavilion' }], 'a', t0), /还差/);
  const events: LedgerEvent[] = [];
  withLedger(e => events.push(e), () => applyAll(g, [{ op: 'craft', kind: 'picnic_table' }], 'a', t0));
  assert.equal(g.inventory.picnic_table, 1); assert.equal(have(g.warehouse, 'plank'), 0); assert.equal(have(g.warehouse, 'wood'), 0);
  assert.equal(events.filter(e => e.resource === 'plank' && e.from === 'shared:warehouse').reduce((n, e) => n + e.amount, 0), 6, 'the ledger shows what was used');
  // nothing about goods the garden has not met
  const names = knownCrafts(g).map(r => r.kind);
  assert(names.includes('pot') && !names.includes('spirit_pavilion') && !names.includes('ice_lantern'));
  g.warehouse.stock.ice = 1; g.warehouse.stock.cold_ore = 1;
  assert(knownCrafts(g).some(r => r.kind === 'ice_lantern')); assert.deepEqual(craftMissing(g, CRAFTS.find(r => r.kind === 'ice_lantern')!), [{ id: 'ice', short: 5 }]);
}

// --- 3. harbour orders
{
  const g = fresh(); built(g, 'factory', 'sawmill', 'brick_kiln');
  settleHarborOrders(g, t0); assert(!g.harborOrders, 'orders open with the second harbour level');
  built(g, 'factory_2'); settleHarborOrders(g, t0);
  const items = () => g.harborOrders!.slots.flatMap(s => s.order ? [s.order.item] : []);
  assert.equal(items().length, 2); assert.equal(new Set(items()).size, 2);
  for (let k = 0; k < 40; k++) {
    for (const i of items()) assert(producible(g).has(i) && !NOT_ORDERED.includes(i), `${i} can be made here`);
    const slot = g.harborOrders!.slots[k % 2], o = slot.order!, at = t0 + k * 48 * HOUR, before = g.petals;
    assert.throws(() => applyAll(g, [{ op: 'fillHarborOrder', id: o.id }], 'a', at), /不够/);
    g.warehouse.stock[o.item] = o.n; assert(canFill(g, o));
    applyAll(g, [{ op: 'fillHarborOrder', id: o.id }], 'a', at);
    assert.equal(g.petals - before, o.reward); assert(o.reward > SELL_PRICE[o.item]! * o.n, 'better than the buyback');
    assert(!slot.order && slot.readyAt === at + ORDER_REST_MS);
    assert.throws(() => applyAll(g, [{ op: 'fillHarborOrder', id: o.id }], 'b', at), /已经/);
    settleHarborOrders(g, at + ORDER_REST_MS - 1); assert(!slot.order); settleHarborOrders(g, at + ORDER_REST_MS); assert(slot.order);
  }
  const o = g.harborOrders!.slots[0].order!, at = t0 + 200 * 24 * HOUR, petals = g.petals;
  applyAll(g, [{ op: 'swapHarborOrder', id: o.id }], 'b', at); assert.equal(g.petals, petals); assert.equal(g.harborOrders!.slots[0].readyAt, at + ORDER_SWAP_MS);
  // an emergency purchase can never be turned into a profit
  for (const id of orderable(g)) assert(orderReward(id, orderSize(id)) < orderSize(id) * SELL_PRICE[id]! * 3);
}

// --- 4. spirit herb: once per bloom, next to ordinary fertilizer
{
  const g = fresh(); g.warehouse.stock = { spirit_herb: 3, fertilizer: 1 };
  const i = g.plots.findIndex(p => !p); applyAll(g, [{ op: 'plant', plot: i, species: 'daisy' } as never], 'a', t0); const start = g.plots[i]!.growth;
  const hours = speciesOf('daisy').hours;
  applyAll(g, [{ op: 'fertilize', plot: i, with: 'spirit_herb' }], 'a', t0);
  assert(Math.abs(g.plots[i]!.growth - start - hours * HERB_BOOST) < hours * .02); assert.equal(have(g.warehouse, 'spirit_herb'), 2);
  assert.throws(() => applyAll(g, [{ op: 'fertilize', plot: i, with: 'spirit_herb' }], 'b', t0), /已经/);
  applyAll(g, [{ op: 'fertilize', plot: i }], 'b', t0); assert.equal(have(g.warehouse, 'fertilizer'), 0);
}

// --- 5. every island's facility order is one its own build rules accept, first step to last
{
  const rules: Record<GuidedIsland, [string[], (g: Garden, id: string) => void]> = {
    beach: [['factory', 'resource-beach'], (g, id) => buildResourceFacility(g, id, 0, 'a', t0)],
    volcano: [['factory', 'volcano_anchor', 'resource-volcano'], (g, id) => buildVolcanoFacility(g, id, 0, 'a', t0)],
    snow: [['factory', 'cable_platform_1', 'resource-snow'], (g, id) => buildSnowFacility(g, id, 0, 'a', t0)],
    tropical: [['factory', 'airport', 'resource-tropical'], (g, id) => buildTropicalFacility(g, id, 0, 'a', t0)],
  };
  const site = { beach: 'resourceIsland', volcano: 'volcanoIsland', snow: 'snowIsland', tropical: 'tropicalIsland' } as const;
  { const g = fresh(); built(g, 'factory', 'factory_2'); assert.equal(nextFacility(g, 'volcano'), undefined, 'no facility is suggested before its project stands'); }
  for (const island of Object.keys(rules) as GuidedIsland[]) {
    const g = fresh(), [projects, build] = rules[island]; assert.equal(facilityHint(g, island), '', 'no hint before the island is there');
    built(g, ...projects); g.petals = 1e5; const facilities = g[site[island]].facilities as Record<string, { level: number; construction?: unknown }>;
    for (const [id, name] of FACILITY_ORDER[island]) {
      assert.equal(nextFacility(g, island)?.id, id, `${island}: ${name} is next`); assert(facilityHint(g, island).includes(name));
      build(g, id); assert(nextFacility(g, island)!.building); facilities[id].level = 1; delete facilities[id].construction;
    }
    assert.equal(nextFacility(g, island), undefined);
  }
}

// --- 6. following the recommendation builds the whole plan, and only ever asks for what can be made by then
{
  const g = fresh(), order: string[] = []; let now = t0;
  const facilities = () => {
    for (const [on, f] of [['resource-beach', g.resourceIsland], ['resource-volcano', g.volcanoIsland], ['resource-snow', g.snowIsland], ['resource-tropical', g.tropicalIsland]] as const)
      if (order.includes(on)) for (const x of Object.values(f.facilities)) x.level ||= 1;
  };
  for (let guard = 0; guard < 120; guard++) {
    g.petals = 0; g.warehouse.stock = {};
    const open = availableProjects(g).filter(p => !p.id.startsWith('manor_')); let p = recommendedProject(g, open);
    if (!p) {
      const waiting = constructionWaiting(g).filter(w => !w.project.id.startsWith('manor_')); if (!waiting.length) break;
      const route = waiting.map(w => w.project.harborDelivery).find(v => v && !g.freight.deliveredRoutes?.[v]);
      if (route) { (g.freight.deliveredRoutes ??= {})[route] = route; continue; }
      if (waiting.some(w => w.reason.includes('货机'))) { g.tropicalIsland.purchasedAt = now; g.tropicalIsland.facilities.plane.level = 1; continue; }
      g.warehouse.stock = { cement: 1, steel: 1, asphalt: 1 }; p = availableProjects(g).find(x => !x.id.startsWith('manor_'));
      assert(p, `stuck: ${waiting.map(w => `${w.project.name} (${w.reason})`).join(', ')}`);
    }
    const can = producible(g); for (const id of Object.keys(p.materials) as MaterialId[]) assert(can.has(id), `${p.name} asks for ${id} after ${order.join(' > ')}`);
    layStone(g, 'a', p.id, now); layStone(g, 'b', p.id, now); g.petals = p.petals; g.warehouse.level = 3; g.warehouse.stock = { ...p.materials };
    if (p.petals) deliver(g, 'petals', p.petals, now, 'a', p.id); for (const [id, n] of Object.entries(p.materials)) deliver(g, id as MaterialId, n!, now, 'a', p.id);
    order.push(p.id); now += p.hours * HOUR; settleExpansion(g, now); assert(g.expansion.built.some(b => b.project === p!.id)); facilities();
    assert(nextStep(g, 'a', now), 'there is always something to say');
  }
  const planned = PROJECTS.filter(p => !p.id.startsWith('manor_')).map(p => p.id);
  assert.deepEqual(planned.filter(id => !order.includes(id)), [], 'nothing in the plan is unreachable');
  const at = (id: string) => { const i = order.indexOf(id); assert(i >= 0, id); return i; };
  // the first island level that needs planks comes after the mill that saws them, and so on up the chain
  for (const [first, then] of [['sawmill', 'factory_2'], ['resource-beach', 'glass_workshop'], ['resource-beach', 'resource-volcano'], ['resource-volcano', 'resource-snow'], ['resource-snow', 'resource-tropical']]) assert(at(first) < at(then), `${first} before ${then}`);
  // manor extras need only what the finished plan can make
  const can = producible(g); for (const p of PROJECTS) for (const id of Object.keys(p.materials) as MaterialId[]) assert(can.has(id), `${p.id} ${id}`);
}

// --- 7. saves from before all this
{
  const g = fresh(); delete g.harborOrders; built(g, 'factory', 'sawmill', 'factory_2'); g.warehouse.stock = { plank: 9, spirit_wood: 3 };
  normalize(g, t0 + HOUR); assert.equal(have(g.warehouse, 'plank'), 9); assert.equal(have(g.warehouse, 'spirit_wood'), 3);
  normalize(g, t0 + 2 * HOUR); assert(!g.harborOrders || g.harborOrders.slots.length === 2);
}
console.log('resource flow: uses, crafts, harbour orders, herb, facility order, build order and old saves passed');
