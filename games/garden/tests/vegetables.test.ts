import assert from 'node:assert/strict';
import { apply, bloomsLeftOf, CROPS, cropOf, cropOpen, homeLevel, HOUR, join, newGarden, normalize, PLOTS, SPECIES, speciesOf, stageName, type Garden } from '../src/sim';
import { availableProjects, PROJECTS, type ProjectId } from '../src/expansion';
import { goalHtml, goalNext, goalPath, homeGoal, nextHomeLevel } from '../src/home-goal';
import { nextStep, recommendedProject } from '../src/construction-guide';
import { applyTestCheat } from '../src/test-garden';

const t0 = Date.UTC(2026, 5, 1);
const LV2: ProjectId[] = ['farm', 'home_land', 'home_cottage', 'home_pond'];
const make = (built: ProjectId[] = []): Garden => {
  const g = newGarden('t', { id: 'a', nick: '甲' }, t0, 60);
  join(g, { id: 'b', nick: '乙' }, t0);
  g.expansion.built = built.map(project => ({ project, at: t0, by: ['a', 'b'], names: ['甲', '乙'] }));
  normalize(g, t0);
  for (const id of ['farm', 'factory'] as const) if (built.includes(id) && !g.islands.some(i => i.id === id)) g.islands.push({ id, theme: id, region: id === 'farm' ? 'manor' : 'industry', at: { x: 0, y: 0, z: 0 }, rot: 0, level: 1 });
  return normalize(g, t0);
};
const plant = (g: Garden, plot: number, species: (typeof CROPS)[number]['id'], who = 'a') => apply(g, { op: 'plant', plot, species, seed: 5 }, who, t0);

// ---- vegetables open with the whole level of the main island, never with one building of it ----
{
  const g = make();
  assert.equal(homeLevel(g), 1);
  assert.throws(() => plant(g, 0, 'cabbage'), /主岛升到二级以后才能种大白菜/);
  assert.throws(() => apply(g, { op: 'unlock', species: 'cabbage' }, 'a', t0), /没有这种花/, 'the level is the only way in');
  assert.throws(() => plant(make(LV2.slice(0, 3)), 0, 'carrot'), /二级/);
  const two = make(LV2);
  assert.equal(homeLevel(two), 2);
  for (const c of CROPS.filter(c => c.level === 2)) assert.ok(cropOpen(two, c));
  plant(two, 0, 'cabbage'); plant(two, 1, 'tomato', 'b');
  assert.throws(() => plant(two, 2, 'pumpkin'), /主岛升到三级以后才能种南瓜/);
  assert.ok(!two.species.some(cropOf), 'vegetables are not stored as unlocked seeds');
  plant(make([...goalPath(3)]), 0, 'pumpkin');
}
// ---- a pulled crop leaves the plot free; a tomato bears three times; both count and pay ----
{
  const g = make(LV2);
  plant(g, 0, 'carrot'); plant(g, 1, 'tomato');
  const ripe = (i: number) => { const p = g.plots[i]!; p.growth = speciesOf(p.species).hours; };
  assert.equal(bloomsLeftOf(g.plots[0]!), 1); assert.equal(bloomsLeftOf(g.plots[1]!), 3);
  const before = g.petals;
  ripe(0); ripe(1);
  apply(g, { op: 'harvest', plots: [0, 1, 0] }, 'a', t0 + HOUR);
  assert.equal(g.petals, before + 5 + 7);
  assert.equal(g.plots[0], null, 'the carrot is pulled');
  assert.equal(bloomsLeftOf(g.plots[1]!), 2);
  for (let k = 0; k < 2; k++) { ripe(1); apply(g, { op: 'harvest', plots: [1] }, 'b', t0 + (k + 2) * HOUR); }
  assert.equal(g.plots[1], null, 'after the third picking the plot is free');
  assert.throws(() => apply(g, { op: 'harvest', plots: [1] }, 'a', t0 + 5 * HOUR), /还没有可以收的/);
  const again = normalize(JSON.parse(JSON.stringify(g)), t0 + 6 * HOUR);
  assert.deepEqual(again.plots, g.plots, 'vegetables survive a save');
}
// ---- the catalogue ----
for (const c of CROPS) {
  assert.ok(Number.isInteger(c.yield) && c.yield > 0 && c.yield <= c.hours, `${c.id} pays at most a petal per wet hour`);
  assert.ok(!SPECIES.some(s => s.id === c.id) && c.price === 0);
  assert.equal(stageName(c.id, 4), '成熟'); assert.equal(stageName('rose', 4), '开花');
}
// ---- the checklist: every stage says what is done, what to do now, and names no island the players have not met ----
{
  const hiddenNames = (g: Garden) => PROJECTS.filter(p => !g.islands.some(i => i.id === p.island) && !availableProjects(g).includes(p)).map(p => p.name);
  const built: ProjectId[] = [];
  for (let guard = 0; ; guard++) {
    assert.ok(guard < 20, 'the path ends');
    const g = make(built), goal = homeGoal(g);
    if (!goal) { assert.deepEqual([...built].sort(), [...goalPath(3)].sort(), 'following the hints alone reaches level three'); assert.equal(nextHomeLevel(g), null); break; }
    assert.equal(goal.total, goal.steps.length + goal.hidden);
    assert.equal(goal.done, built.filter(id => goalPath(goal.level).includes(id)).length);
    const next = goalNext(goal)!;
    assert.equal(next.state, 'ready', `there is always a next step after ${built.join(', ') || 'the start'}`);
    const html = goalHtml(goal);
    for (const name of hiddenNames(g)) assert.ok(!html.includes(name), `${name} stays a surprise`);
    for (const step of goal.steps) if (step.state === 'later') assert.ok(step.hint, `${step.project.id} says what it waits for`);
    // the recommendation follows the level, whatever else could be built
    g.petals = 0; g.warehouse.stock = {};
    assert.ok(goalPath(goal.level).includes(recommendedProject(g)!.id));
    built.push(next.project.id);
  }
  const g = make(['farm']);
  apply(g, { op: 'layStone', project: 'home_land' }, 'a', t0);
  assert.equal(goalNext(homeGoal(g)!)!.state, 'site');
  assert.equal(nextStep(g, 'b', t0).kind, 'stone');
}
// ---- the operator's test garden reaches both levels ----
{
  const g = make(); g.test = true;
  applyTestCheat(g, { kind: 'homeStage', state: 'complete' }, t0); plant(g, 0, 'lettuce');
  applyTestCheat(g, { kind: 'homeStage', state: 'lv3complete' }, t0); plant(g, PLOTS - 5, 'corn');
}
console.log('vegetables: levels, harvests, saves, the level checklist and the test garden agree');
