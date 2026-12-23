import assert from 'node:assert/strict';
import { activeSites, constructionSiteOn, remainingConstruction, shownIslands } from '../src/expansion';
import { apply, applyAll, newGarden, join, normalize, tick, boardToday, Garden, HOUR, landscapeClearReason } from '../src/sim';
import { PROJECTS, availableProjects, remaining, stonesMissing, buildProgress, projectOf } from '../src/expansion';
import { landscapeMaterials, warehouseCap, have, store } from '../src/materials';
import { LANDSCAPE } from '../src/landscape';
import { FARM } from '../src/islands';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { nextStep, projectCosts, readiness, recommendedProject, waitingProjects, byRegion } from '../src/construction-guide';
import { constructionWaiting } from '../src/expansion';

const t0 = Date.UTC(2026, 9, 16, 9);
const make = () => { const g = newGarden('扩建', { id: 'a', nick: '甲' }, t0); join(g, { id: 'b', nick: '乙' }, t0); return g; };

// ---- older saves get an empty warehouse and plan ----
{
  const g = make() as Garden & Record<string, unknown>;
  delete g.warehouse; delete g.expansion;
  normalize(g, t0);
  assert.equal(g.warehouse.level, 1); assert.deepEqual(g.warehouse.stock, {});
  assert.equal(g.warehouse.central?.location, 'home');
  assert.deepEqual(g.expansion, { site: null, built: [] });
  assert.deepEqual(availableProjects(g).map((p) => p.id), ['farm'], 'the farm comes first');
}

// ---- the whole flow: stones from both, deliveries from anyone, half a day of work ----
{
  const g = make();
  const farm = projectOf('farm')!;
  assert.throws(() => apply(g, { op: 'deliver', what: 'wood', n: 1 }, 'a', t0), /没有在盖/);
  assert.throws(() => apply(g, { op: 'layStone', project: 'pigsty' }, 'a', t0), /还要先/);
  apply(g, { op: 'layStone', project: 'farm' }, 'a', t0);
  assert.deepEqual(availableProjects(g), [], 'no project can open while the shared site is occupied');
  assert.ok(!g.islands.some((i) => i.id === 'farm') && shownIslands(g).some((i) => i.id === 'farm' && i.level === 0), 'the island being built is shown (camera button, overview) before it is finished');
  assert.deepEqual(stonesMissing(g), ['b']);
  assert.throws(() => apply(g, { op: 'layStone', project: 'farm' }, 'a', t0), /已经放过/);
  assert.throws(() => apply(g, { op: 'layStone', project: 'pigsty' }, 'b', t0), /正在盖农场岛/);
  // materials go in a bit at a time, never beyond what's needed or what's in the warehouse
  store(g.warehouse, 'wood', 10);
  apply(g, { op: 'deliver', what: 'wood', n: 4 }, 'b', t0);
  apply(g, { op: 'deliver', what: 'wood', n: 99 }, 'a', t0);
  assert.equal(g.expansion.site!.delivered.wood, 10);
  assert.equal(have(g.warehouse, 'wood'), 0);
  assert.throws(() => apply(g, { op: 'deliver', what: 'wood', n: 1 }, 'a', t0), /仓库里没有原木/);
  store(g.warehouse, 'wood', 20); store(g.warehouse, 'stone', 20); g.petals = 1000;
  for (const what of ['wood', 'stone', 'petals'] as const) apply(g, { op: 'deliver', what, n: 999 }, 'a', t0);
  assert.deepEqual(remaining(g.expansion.site!), {});
  assert.equal(have(g.warehouse, 'wood'), 20 - (farm.materials.wood! - 10), 'only what was still needed left the warehouse');
  assert.equal(g.petals, 1000 - farm.petals);
  assert.equal(g.expansion.site!.startedAt, null, 'everything is delivered, but one stone is still missing: no work yet');
  assert.throws(() => apply(g, { op: 'deliver', what: 'stone', n: 1 }, 'a', t0), /够了/);
  // the second stone starts the work
  const t1 = t0 + 2 * HOUR;
  apply(g, { op: 'layStone', project: 'farm' }, 'b', t1);
  assert.equal(g.expansion.site!.startedAt, t1);
  assert.equal(g.expansion.site!.readyAt, t1 + farm.hours * HOUR);
  assert.ok(Math.abs(buildProgress(g.expansion.site!, t1 + farm.hours * HOUR / 2) - 0.5) < 1e-9);
  tick(g, t1 + farm.hours * HOUR - 1);
  assert.ok(g.expansion.site, 'not done a moment early');
  assert.ok(!g.islands.some((i) => i.id === FARM));
  const done = t1 + farm.hours * HOUR + 5 * 60_000;
  tick(g, done);
  assert.equal(g.expansion.site, null);
  assert.deepEqual(g.expansion.built.map((b) => [b.project, b.names.join('&')]), [['farm', '甲&乙']], 'both names go in the album');
  const island = g.islands.find((i) => i.id === FARM)!;
  assert.equal(island.level, 1, 'the farm island appears');
  assert.deepEqual(boardToday(g, done), {
    small: '', big: '今天也要开心', sub: '', theme: 'plain', fireworks: false, together: null, events: [],
  }, 'the fallback still applies on a completion day without a together date');
  assert.deepEqual(availableProjects(g).map((p) => p.id), ['home_land', 'pigsty']);
  // the next step raises the same island's level
  const pig = projectOf('pigsty')!;
  apply(g, { op: 'layStone', project: 'pigsty' }, 'a', done);
  apply(g, { op: 'layStone', project: 'pigsty' }, 'b', done);
  for (const [id, n] of Object.entries(pig.materials)) store(g.warehouse, id as never, n!);
  g.petals += pig.petals;
  for (const what of [...Object.keys(pig.materials), 'petals']) apply(g, { op: 'deliver', project: 'pigsty', what: what as never, n: 999 }, 'a', done);
  tick(g, done + pig.hours * HOUR + 1);
  assert.equal(g.islands.find((i) => i.id === FARM)!.level, 2);
  // a server round trip keeps it all
  const again = normalize(JSON.parse(JSON.stringify(g)) as Garden, done);
  assert.deepEqual(again.expansion, g.expansion);
  assert.deepEqual(again.islands, g.islands);
}

// An existing factory job can overlap a manor job, in either opening order.
for (const order of [['factory', 'home_land'], ['home_land', 'factory']] as const) {
  const g = make();
  g.expansion.built.push(...(['farm', 'pigsty', 'barn'] as const).map(project => ({ project, at: t0, by: ['a'], names: ['甲'] })));
  const open = (project: typeof order[number], who: 'a' | 'b') => apply(g, { op: 'layStone', project }, who, t0);
  open(order[0], 'a');
  assert(availableProjects(g).some(p => p.id === order[1]));
  open(order[1], 'b');
  assert.deepEqual(activeSites(g.expansion).map(s => s.project), [...order]);
  assert.deepEqual(stonesMissing(g, constructionSiteOn(g.expansion, 'home')), [order[1] === 'home_land' ? 'a' : 'b']);
  assert(shownIslands(g).some(island => island.id === 'factory' && island.level === 0));
  assert.equal(remainingConstruction(g.expansion).wood, 56);
  assert.throws(() => apply(g, { op: 'layStone', project: 'home_pond' }, 'a', t0), /正在盖主岛地皮外扩/);
  assert.throws(() => apply(g, { op: 'deliver', what: 'wood', n: 1 }, 'a', t0), /无法确认/);
  assert.deepEqual(availableProjects(g), []);

  open(order[0], 'b');
  open(order[1], 'a');
  g.petals = 1000;
  g.warehouse.level = 3;
  for (const project of order) {
    for (const [id, count] of Object.entries(projectOf(project)!.materials)) store(g.warehouse, id as never, count!);
    for (const what of [...Object.keys(projectOf(project)!.materials), 'petals']) {
      apply(g, { op: 'deliver', project, what: what as never, n: 999 }, 'a', t0);
    }
  }
  assert.equal(g.petals, 660);
  assert(activeSites(g.expansion).every(site => site.startedAt === t0));

  const persisted = normalize(JSON.parse(JSON.stringify(g)), t0);
  tick(persisted, t0 + 24 * HOUR);
  assert.deepEqual(persisted.expansion.built.slice(-2).map(b => b.project), ['home_land', 'factory']);
  assert.deepEqual(activeSites(persisted.expansion), []);

  tick(g, t0 + 18 * HOUR);
  assert.deepEqual(activeSites(g.expansion).map(site => site.project), ['factory']);
  assert(availableProjects(g).some(p => p.id === 'home_pond'));
  apply(g, { op: 'layStone', project: 'home_pond' }, 'a', t0 + 18 * HOUR);
  tick(g, t0 + 24 * HOUR);
  assert.deepEqual(activeSites(g.expansion).map(site => site.project), ['home_pond']);
  assert.equal(g.expansion.site?.project, 'home_pond');
  assert.equal(g.expansion.parallelSite, undefined);
}

// A delayed donation from a completed site must not pay the next project, even from an older client.
{
  const g = make();
  g.petals = 500;
  const farm = projectOf('farm')!;
  for (const [what, n] of Object.entries(farm.materials)) store(g.warehouse, what as 'wood' | 'stone', n!);
  for (const who of ['a', 'b']) apply(g, { op: 'layStone', project: 'farm' }, who, t0);
  applyStoryRequest(g, [{ op: 'deliver', what: 'wood', n: 999 }], 'a', '', t0);
  assert.equal(g.expansion.site!.delivered.wood, farm.materials.wood, 'legacy requests work on the first site');
  for (const what of ['stone', 'petals'] as const) apply(g, { op: 'deliver', project: 'farm', what, n: 999 }, 'a', t0);
  const done = t0 + farm.hours * HOUR;
  applyAll(g, [{ op: 'layStone', project: 'home_land' }], 'b', done);
  store(g.warehouse, 'wood', 3);
  for (const what of ['wood', 'petals'] as const) {
    const before = structuredClone(g);
    assert.throws(() => applyStoryRequest(g, [{ op: 'deliver', project: 'farm', what, n: 3 }], 'a', `stale-farm-${what}`, done), /工地已经换了/);
    assert.throws(() => applyStoryRequest(g, [{ op: 'deliver', what, n: 3 }], 'a', '', done), /请刷新页面/);
    assert.deepEqual(g, before, 'rejected donations preserve the new site and balances');
  }
  applyStoryRequest(g, [{ op: 'deliver', project: 'home_land', what: 'wood', n: 1 }], 'a', 'current-home-land', done);
  assert.equal(g.expansion.site!.delivered.wood, 1);
  assert.equal(have(g.warehouse, 'wood'), 2);
}

// The factory island's bill exceeds Lv1 capacity. Stage donations through the real warehouse.
{
  const g = make(), factory = projectOf('factory')!;
  for (const project of ['farm', 'pigsty', 'barn'] as const) g.expansion.built.push({ project, at: t0, by: [], names: [] });
  for (const who of ['a', 'b']) apply(g, { op: 'layStone', project: 'factory' }, who, t0);
  assert.equal(g.warehouse.level, 1);
  assert.equal(store(g.warehouse, 'wood', 36), 36);
  assert.equal(store(g.warehouse, 'stone', 28), 14, 'the first shipment fills the warehouse');
  apply(g, { op: 'deliver', project: 'factory', what: 'wood', n: 36 }, 'b', t0);
  assert.equal(store(g.warehouse, 'stone', 14), 14);
  assert.equal(store(g.warehouse, 'fertilizer', 8), 8);
  g.petals = factory.petals;
  for (const what of ['stone', 'fertilizer', 'petals'] as const) apply(g, { op: 'deliver', project: 'factory', what, n: 999 }, 'a', t0);
  assert.deepEqual(g.expansion.site!.delivered, { ...factory.materials, petals: factory.petals });
  tick(g, t0 + factory.hours * HOUR);
  assert.ok(g.expansion.built.some(b => b.project === 'factory'));
  assert.deepEqual(g.warehouse.stock, {});
}

// ---- a single-member garden can still build (every member lays a stone: here just one) ----
{
  const g = newGarden('一个人', { id: 'a', nick: '甲' }, t0);
  apply(g, { op: 'layStone', project: 'farm' }, 'a', t0);
  assert.deepEqual(stonesMissing(g), []);
}

// ---- materials: the warehouse has a (generous) cap; tidying gives a little ----
{
  const g = make();
  assert.equal(store(g.warehouse, 'stone', 500), warehouseCap(g.warehouse, 'stone'));
  assert.deepEqual(landscapeMaterials({ kind: 'tree', size: 1.1 }), { wood: 7 });
  assert.deepEqual(landscapeMaterials({ kind: 'shrub', size: 0.35 }), {}, 'little tufts give nothing');
  assert.deepEqual(landscapeMaterials({ kind: 'grass', size: 1.5 }), {});
  const sum = (items: typeof LANDSCAPE) => items.reduce((s, x) => { const m = landscapeMaterials(x); return { wood: s.wood + (m.wood ?? 0), stone: s.stone + (m.stone ?? 0) }; }, { wood: 0, stone: 0 });
  const total = sum(LANDSCAPE.filter((x) => !x.minHomeLevel && (x.island === 'home' || x.island === 'flower-islet')));
  assert.ok(total.wood < 80 && total.stone < 90, `tidying the whole island gives a bounded amount (${JSON.stringify(total)})`);
  // the farm and factory islands add a modest extra once they are built
  const all = sum(LANDSCAPE.filter(x => !x.minHomeLevel));
  assert.ok(all.wood - total.wood < 40 && all.stone - total.stone < 50, `satellite islands add a little (${JSON.stringify(all)})`);
  // Make room after checking the cap; the daily surprise is kept intact until it fits.
  g.warehouse.stock = {};
  apply(g, { op: 'daily' }, 'a', t0);
  assert.ok((have(g.warehouse, 'wood') + have(g.warehouse, 'stone')) >= 1);
}

// ---- pacing: two people playing normally save up for the farm in about one to two weeks ----
{
  const g = make();
  g.petals = 0;
  const order = LANDSCAPE.filter((x) => x.kind !== 'grass').map((x, i) => ({ x, k: (i * 7919) % 1009 })).sort((a, b) => a.k - b.k).map((o) => o.x);
  let day = 0;
  const farm = projectOf('farm')!;
  apply(g, { op: 'layStone', project: 'farm' }, 'a', t0);
  const ready = () => (['wood', 'stone'] as const).every((id) => (g.expansion.site!.delivered[id] ?? 0) >= farm.materials[id]!) && g.petals >= farm.petals;
  const prepay = (t: number) => {
    for (const what of ['wood', 'stone'] as const) if ((remaining(g.expansion.site!)[what] ?? 0) && have(g.warehouse, what)) apply(g, { op: 'deliver', what, n: 999 }, 'a', t);
  };
  while (!ready() && day < 40) {
    const t = t0 + day * 24 * HOUR;
    for (const who of ['a', 'b']) {
      applyAll(g, [{ op: 'daily' }], who, t);
      prepay(t);
      // a couple of small tidy-ups a day each, and some petals from flowers
      for (let k = 0; k < 2; k++) {
        const item = order.find((x) => !landscapeClearReason(g, x));
        if (item) { apply(g, { op: 'clearLandscape', id: item.id }, who, t); prepay(t); }
      }
      g.petals += 12;
    }
    day++;
  }
  assert.ok(day >= 5 && day <= 14, `the farm takes about one to two weeks to save up for (took ${day} days)`);
  console.log(`expansion pacing: the farm's petals and materials are together after ${day} days`);
}

assert.ok(PROJECTS.every((p) => p.hours >= 12 && p.hours <= 24), 'building takes half a day to a day');
// ---- the construction page's next step follows the site, then the project closest to being paid for ----
{
  const g = make();
  g.petals = 0; g.warehouse.stock = {};
  let step = nextStep(g, 'a', t0);
  assert.equal(step.kind, 'save');
  assert.equal(step.project?.id, 'farm');
  assert.match(step.detail ?? '', /花瓣.*原木.*石头/, 'names what is still short');
  assert.match(step.detail ?? '', /原木从哪来/, 'and where the first missing material comes from');
  const farm = projectOf('farm')!;
  g.petals = farm.petals; store(g.warehouse, 'wood', farm.materials.wood!); store(g.warehouse, 'stone', farm.materials.stone!);
  assert.equal(readiness(projectCosts(g, farm)), 1);
  step = nextStep(g, 'a', t0);
  assert.equal(step.kind, 'start');
  apply(g, { op: 'layStone', project: 'farm' }, 'a', t0);
  assert.equal(nextStep(g, 'a', t0).kind, 'deliver', 'my stone is down and the warehouse holds what the site needs');
  assert.equal(nextStep(g, 'b', t0).kind, 'stone', 'the partner is asked for the second stone first');
  for (const what of ['wood', 'stone', 'petals'] as const) apply(g, { op: 'deliver', what, n: 999 }, 'a', t0);
  assert.equal(nextStep(g, 'a', t0).kind, 'partner');
  apply(g, { op: 'layStone', project: 'farm' }, 'b', t0);
  step = nextStep(g, 'a', t0 + HOUR);
  assert.equal(step.kind, 'building');
  assert.match(step.title, /农场岛正在施工，还要 11 小时/);
}
// ---- the recommendation prefers what is paid for, then the next level, and groups follow the map's regions ----
{
  const g = make();
  g.expansion.built.push({ project: 'farm', at: t0, by: ['a', 'b'], names: ['甲', '乙'] });
  normalize(g, t0);
  g.petals = 0; g.warehouse.stock = { egg: 6, wood: 20, stone: 10 };
  // the pigsty needs eggs the garden already holds; the land expansion still needs stone and petals
  assert.deepEqual(availableProjects(g).map(p => p.id).sort(), ['home_land', 'pigsty']);
  // the main island's next level comes first; whatever is already paid for still wins
  assert.equal(recommendedProject(g)?.id, 'home_land');
  g.petals = projectOf('pigsty')!.petals;
  assert.equal(recommendedProject(g)?.id, 'pigsty');
  assert.deepEqual(byRegion(availableProjects(g)).map(group => group.label), ['庄园']);
}
// ---- waiting projects keep their names only once their island is on the map ----
{
  const g = make();
  for (const project of ['farm', 'pigsty', 'barn', 'factory', 'sawmill', 'brick_kiln', 'sailboat_platform_1', 'resource-beach', 'glass_workshop', 'factory_2', 'volcano_anchor', 'resource-volcano', 'blacksmith'] as const) {
    g.expansion.built.push({ project, at: t0, by: ['a', 'b'], names: ['甲', '乙'] });
  }
  normalize(g, t0);
  const raw = constructionWaiting(g);
  assert.ok(raw.length, 'a logistics gate is waiting');
  for (const w of waitingProjects(g)) {
    const project = raw.find(r => r.reason === w.reason)!.project;
    if (!g.islands.some(i => i.id === project.island)) assert.equal(w.name, '新的岛屿工程', `${project.id} stays unnamed until its island is shown`);
  }
}

console.log('expansion: warehouse, plan, foundation stones, deliveries, building time, blackboard fallback and pacing passed');
