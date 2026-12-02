import assert from 'node:assert/strict';
import { applyAll, newGarden, join, normalize, tick, partnerSummary, HOUR, type Garden, type Action } from '../src/sim';
import { FACTORIES, QUEUE_CAP, emptyIndustry, ordersFor, readyOrders, orderProgress } from '../src/industry';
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
  assert.throws(() => queue(g), /小黑板的「建设」栏/);
  assert.throws(() => act(g, { op: 'gatherSand' }), /不再提供沙子采集/);
}
// A new factory island can build its workshops without the sailboat platform taking the shared site.
{
  const g = make(['farm', 'pigsty', 'barn']); const p = projectOf('factory')!;
  assert.ok(availableProjects(g).some(p => p.id === 'factory'));
  g.petals = 999;
  act(g, { op: 'layStone', project: 'factory' });
  assert.ok(shownIslands(g).some((i) => i.id === FACTORY && i.level === 0));
  for (const what of [...Object.keys(p.materials), 'petals']) {
    if (what !== 'petals') store(g.warehouse, what as never, p.materials[what as keyof typeof p.materials]!);
    act(g, { op: 'deliver', project: p.id, what: what as never, n: 999 });
  }
  assert.equal(g.expansion.site?.startedAt, null);
  act(g, { op: 'layStone', project: 'factory' }, 'b'); tick(g, now + p.hours * HOUR);
  assert.ok(g.islands.some((i) => i.id === FACTORY && i.region === 'industry'));
  // Glass keeps the real island prerequisite even when sand is bought in the warehouse.
  assert.deepEqual(availableProjects(g).map((p) => p.id), ['home_land', 'sawmill', 'brick_kiln']);
  let at = now + p.hours * HOUR;
  assert.throws(() => act(g, { op: 'layStone', project: 'glass_workshop' }, 'b', at), /还要先完成前面的扩建/);
  assert.throws(() => act(g, { op: 'layStone', project: 'sailboat_platform_1' }, 'b', at), /锯木坊、砖窑/);
  assert.equal(g.expansion.site, null, 'the failed start leaves the shared site free');

  // Finish both workshops through the shared site, checking that the sawmill alone is insufficient.
  for (const project of ['sawmill', 'brick_kiln'] as const) {
    const workshop = projectOf(project)!;
    g.warehouse.stock = { ...workshop.materials };
    act(g, { op: 'layStone', project }, 'b', at);
    act(g, { op: 'layStone', project }, 'a', at);
    for (const what of ['wood', 'stone', 'petals'] as const) act(g, { op: 'deliver', project, what, n: 999 }, 'a', at);
    at += workshop.hours * HOUR;
    tick(g, at);
    if (project === 'sawmill') {
      assert(!availableProjects(g).some(p => p.id === 'sailboat_platform_1'));
      assert.throws(() => act(g, { op: 'layStone', project: 'sailboat_platform_1' }, 'b', at), /还要先建成砖窑$/);
      assert.equal(g.expansion.site, null);
    }
  }
  assert.deepEqual(g.warehouse.stock, {});
  assert(availableProjects(g).some(p => p.id === 'sailboat_platform_1'), 'the workshops are enough to open the site with an empty warehouse');
  act(g, { op: 'layStone', project: 'sailboat_platform_1' }, 'b', at);
  assert.equal(g.expansion.site?.project, 'sailboat_platform_1');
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
// Removing the beach retires only its obsolete daily stamps; existing stock and paid jobs survive.
{
  const g = make(['factory', 'glass_workshop']);
  const recipe = FACTORIES.find((f) => f.id === 'glass_workshop')!.recipes[0];
  assert.deepEqual(recipe.inputs, { sand: 3 }); assert.equal(recipe.output, 'glass'); assert.equal(recipe.minutes, 120);
  store(g.warehouse, 'sand', 2);
  assert.throws(() => queue(g, 'glass_workshop', 'glass'), /原料不够/);
  assert.equal(have(g.warehouse, 'sand'), 2); assert.equal(ordersFor(g, 'glass_workshop').length, 0);
  store(g.warehouse, 'sand', 4);
  queue(g, 'glass_workshop', 'glass'); queue(g, 'glass_workshop', 'glass', 'b');
  assert.equal(have(g.warehouse, 'sand'), 0, 'three sand are paid once per order, at enqueue time');
  const jobs = structuredClone(ordersFor(g, 'glass_workshop'));
  const legacy = JSON.parse(JSON.stringify(g)); legacy.industry.sandDays = { a: 123, b: 456 };
  const saved = normalize(legacy, now + 100 * HOUR);
  assert.ok(!('sandDays' in saved.industry));
  assert.deepEqual(ordersFor(saved, 'glass_workshop'), jobs, 'retiring the beach must not reset schedules or order IDs');
  assert.equal(readyOrders(saved, 'glass_workshop', now + 100 * HOUR).length, 2);
  assert.equal(have(saved.warehouse, 'sand'), 0);
  store(saved.warehouse, 'glass', 999);
  assert.throws(() => act(saved, { op: 'collectFactory', factory: 'glass_workshop', id: jobs[0].id }, 'b', now + 100 * HOUR), /放满/);
  assert.equal(ordersFor(saved, 'glass_workshop').length, 2);
  saved.warehouse.stock.glass!--;
  act(saved, { op: 'collectFactory', factory: 'glass_workshop', id: jobs[0].id }, 'b', now + 100 * HOUR);
  assert.equal(have(saved.warehouse, 'glass'), warehouseCap(saved.warehouse, 'glass'));
  assert.equal(have(saved.warehouse, 'sand'), 0, 'completed glass collection never consumes sand again');
  assert.equal(ordersFor(saved, 'glass_workshop').length, 1);
  const stocked = make(['factory']); stocked.warehouse.stock.sand = 7;
  (stocked.industry as typeof stocked.industry & { sandDays?: object }).sandDays = { a: 123 };
  normalize(stocked, now);
  assert.equal(have(stocked.warehouse, 'sand'), 7, 'existing raw sand is retained');
  for (const state of [make(), stocked]) {
    const stock = structuredClone(state.warehouse.stock), logSize = state.log.length;
    assert.throws(() => act(state, { op: 'gatherSand' }), /不再提供沙子采集/);
    assert.deepEqual(state.warehouse.stock, stock, 'legacy client requests cannot mint sand');
    assert.equal(state.log.length, logSize);
  }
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
assert.ok(PROJECTS.filter((p) => FACTORIES.some((f) => f.id === p.id)).every((p) => p.requires.includes('factory')));
assert(projectOf('glass_workshop')!.requires.includes('resource-beach'));
console.log('industry: expansion, choice, queues, offline, stock caps, two-member logs, retired beach compatibility, glass sand dependency, receipt replay passed');

// Build order: every workshop-made material on a project has its producing workshop (or level) among the project's
// prerequisites, so the plan board, the test garden's "build next" and the real start check all agree.
{
  const ancestors = (id: string, seen = new Set<string>()): Set<string> => {
    for (const r of projectOf(id)!.requires) if (!seen.has(r)) { seen.add(r); ancestors(r, seen); }
    return seen;
  };
  const producer = new Map<string, string>([['egg', 'farm'], ['fertilizer', 'pigsty'], ['milk', 'barn']]);
  for (const f of FACTORIES) for (const r of f.recipes) if (!producer.has(r.output)) producer.set(r.output, (r.level ?? 1) > 1 ? `${f.id}_${r.level}` : f.id);
  for (const p of PROJECTS) for (const m of Object.keys(p.materials)) {
    const source = producer.get(m);
    if (source) assert(ancestors(p.id).has(source), `${p.id} needs ${m}, so it must come after ${source}`);
  }
}
