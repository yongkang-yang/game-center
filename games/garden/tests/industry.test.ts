import assert from 'node:assert/strict';
import { applyAll, newGarden, join, normalize, tick, partnerSummary, HOUR, type Garden, type Action } from '../src/sim';
import { FACTORIES, QUEUE_CAP, emptyIndustry, ordersFor, readyOrders, orderProgress, SAND_PER_DAY } from '../src/industry';
import { availableProjects, PROJECTS, projectOf, shownIslands } from '../src/expansion';
import { ISLAND_DESIGN, FACTORY } from '../src/islands';
import { have, store, warehouseCap } from '../src/materials';
import { applyRequest } from '../src/mysteries';
const now = Date.UTC(2026, 9, 16, 9);
function make(built: string[] = []) {
  const g = newGarden('工厂', { id: 'a', nick: '甲' }, now); join(g, { id: 'b', nick: '乙' }, now);
  g.expansion.built = built.map((id) => ({ project: id as never, at: now, by: ['a', 'b'], names: ['甲', '乙'] }));
  if (built.includes('factory')) g.islands.push({ ...ISLAND_DESIGN[FACTORY], at: { ...ISLAND_DESIGN[FACTORY].at }, level: 1 });
  return g;
}
const act = (g: Garden, a: Action, who = 'a', t = now) => applyAll(g, [a], who, t);
const queue = (g: Garden, factory = 'sawmill', recipe = 'plank', who = 'a', t = now) => act(g, { op: 'queueFactory', factory, recipe }, who, t);
{
  const g = make(); delete (g as Partial<Garden>).industry; normalize(g, now);
  assert.deepEqual(g.industry, emptyIndustry()); normalize(g, now); assert.deepEqual(g.industry, emptyIndustry());
  assert.throws(() => queue(g), /先在扩建/);
  assert.throws(() => act(g, { op: 'gatherSand' }), /先建好工厂岛/);
}
// Existing two-stone expansion flow unlocks the far island and three independent workshop choices.
{
  const g = make(['farm', 'pigsty', 'barn']); const p = projectOf('factory')!;
  assert.equal(availableProjects(g)[0].id, 'factory');
  g.petals = 999; for (const [id, n] of Object.entries(p.materials)) store(g.warehouse, id as never, n!);
  act(g, { op: 'layStone', project: 'factory' });
  assert.ok(shownIslands(g).some((i) => i.id === FACTORY && i.level === 0));
  for (const what of [...Object.keys(p.materials), 'petals']) act(g, { op: 'deliver', what: what as never, n: 999 });
  assert.equal(g.expansion.site?.startedAt, null);
  act(g, { op: 'layStone', project: 'factory' }, 'b'); tick(g, now + p.hours * HOUR);
  assert.ok(g.islands.some((i) => i.id === FACTORY && i.region === 'industry'));
  assert.deepEqual(availableProjects(g).map((p) => p.id), FACTORIES.map((f) => f.id));
  // Choose glass first, without having built the other two.
  act(g, { op: 'layStone', project: 'glass_workshop' }, 'b', now + 25 * HOUR);
  assert.equal(g.expansion.site?.project, 'glass_workshop');
}
// Shared stock is consumed once. Jobs run sequentially and keep their schedules across collection/offline.
{
  const g = make(['factory', 'sawmill']); store(g.warehouse, 'wood', 20);
  queue(g); queue(g, 'sawmill', 'plank', 'b');
  const [a, b] = ordersFor(g, 'sawmill');
  assert.equal(have(g.warehouse, 'wood'), 16);
  assert.equal(a.by, 'a'); assert.equal(b.by, 'b'); assert.equal(b.startedAt, a.readyAt);
  assert.equal(readyOrders(g, 'sawmill', a.readyAt - 1).length, 0);
  assert.equal(orderProgress(a, now + 2.5 * 60_000), .5);
  assert.throws(() => act(g, { op: 'collectFactory', factory: 'sawmill', id: a.id }, 'b', a.readyAt - 1), /还在慢慢/);
  const saved = normalize(JSON.parse(JSON.stringify(g)), now + 100 * 24 * HOUR);
  tick(saved, now + 100 * 24 * HOUR);
  assert.equal(readyOrders(saved, 'sawmill', now + 100 * 24 * HOUR).length, 2);
  assert.equal(have(saved.warehouse, 'plank'), 0, 'offline work is never auto-credited');
  act(saved, { op: 'collectFactory', factory: 'sawmill', id: a.id }, 'b', now + HOUR);
  assert.equal(have(saved.warehouse, 'plank'), 1); assert.equal(ordersFor(saved, 'sawmill')[0].readyAt, b.readyAt);
  assert.throws(() => act(saved, { op: 'collectFactory', factory: 'sawmill', id: a.id }, 'a', now + HOUR), /已经收取/);
  assert.equal(saved.log.filter((l) => l.kind === 'industry' && l.what?.startsWith('collect:')).length, 1);
  assert.ok(partnerSummary(saved, 'a', now - 1)?.includes('收进了仓库'));
}
// All queues are bounded, factories run independently, bad or unavailable recipes leave stock untouched.
{
  const g = make(['factory', ...FACTORIES.map((f) => f.id)]); store(g.warehouse, 'wood', 30); store(g.warehouse, 'stone', 10); store(g.warehouse, 'sand', 10);
  for (let i = 0; i < QUEUE_CAP; i++) queue(g);
  const before = JSON.stringify(g.warehouse);
  assert.throws(() => queue(g), /队列满/); assert.equal(JSON.stringify(g.warehouse), before);
  assert.throws(() => queue(g, 'brick_kiln', 'plank'), /不能做/);
  assert.throws(() => queue(g, 'missing'), /没有这间/);
  queue(g, 'brick_kiln', 'brick', 'b'); queue(g, 'glass_workshop', 'glass');
  assert.equal(ordersFor(g, 'brick_kiln')[0].startedAt, now);
  assert.equal(ordersFor(g, 'glass_workshop')[0].readyAt, now + 2 * HOUR);
  assert.equal(have(g.warehouse, 'stone'), 8); assert.equal(have(g.warehouse, 'sand'), 7);
  g.warehouse.stock.wood = 0;
  const other = make(['factory', 'sawmill']); assert.throws(() => queue(other), /原料不够/); assert.equal(ordersFor(other, 'sawmill').length, 0);
}
// Full warehouse: product waits forever; collecting after making room credits exactly once.
{
  const g = make(['factory', 'sawmill']); store(g.warehouse, 'wood', 2); queue(g);
  const o = ordersFor(g, 'sawmill')[0]; store(g.warehouse, 'plank', 999);
  assert.throws(() => act(g, { op: 'collectFactory', factory: 'sawmill', id: o.id }, 'a', now + 100 * HOUR), /放满/);
  assert.equal(ordersFor(g, 'sawmill').length, 1); assert.equal(have(g.warehouse, 'plank'), warehouseCap(g.warehouse, 'plank'));
  g.warehouse.stock.plank!--;
  act(g, { op: 'collectFactory', factory: 'sawmill', id: o.id }, 'b', now + 100 * HOUR);
  assert.equal(have(g.warehouse, 'plank'), warehouseCap(g.warehouse, 'plank'));
}
// Per-member sand day stamps, warehouse cap, and the garden's timezone are shared with farm rules.
{
  const g = make(['factory']); g.tz = 120;
  act(g, { op: 'gatherSand' }); act(g, { op: 'gatherSand' }, 'b');
  assert.equal(have(g.warehouse, 'sand'), SAND_PER_DAY * 2);
  assert.throws(() => act(g, { op: 'gatherSand' }), /今天已经/);
  act(g, { op: 'gatherSand' }, 'a', Date.UTC(2026, 9, 16, 22));
  assert.equal(have(g.warehouse, 'sand'), SAND_PER_DAY * 3);
  const full = make(['factory']); store(full.warehouse, 'sand', 999);
  assert.throws(() => act(full, { op: 'gatherSand' }), /放满/);
  assert.equal(full.industry.sandDays.a, undefined, 'a failed visit does not spend the daily gathering');
}
// Replaying a successful network request uses the existing API receipt mechanism.
{
  const g = make(['factory', 'sawmill']); store(g.warehouse, 'wood', 4);
  const actions: Action[] = [{ op: 'queueFactory', factory: 'sawmill', recipe: 'plank' }];
  applyRequest(g, actions, 'a', 'factory-request-0001', now, applyAll);
  applyRequest(g, actions, 'a', 'factory-request-0001', now + 1, applyAll);
  assert.equal(ordersFor(g, 'sawmill').length, 1); assert.equal(have(g.warehouse, 'wood'), 2);
  assert.throws(() => act(g, { op: 'gatherSand' }, 'intruder'), /不是这个花园/);
}
assert.ok(PROJECTS.filter((p) => FACTORIES.some((f) => f.id === p.id)).every((p) => p.requires.join() === 'factory'));
console.log('industry: expansion, choice, queues, offline, stock caps, two-member logs, gathering, receipt replay passed');
