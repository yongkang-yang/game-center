// Operator test gardens: cheats work only there, build everything in order (including closed projects),
// keep the warehouse within capacity, and skip time by moving the garden's own clock.
import assert from 'node:assert/strict';
import { newGarden, normalize, GardenError } from '../src/sim';
import { applyTestCheat, nextTestProject, testNow, TEST_PETALS } from '../src/test-garden';
import { PROJECTS, isBuilt } from '../src/expansion';
import { capacity, usedSP } from '../src/materials';

const t0 = Date.UTC(2026, 9, 17, 12);
const player = normalize(newGarden('玩家花园', { id: 'p', nick: '甲' }, t0), t0);
assert.throws(() => applyTestCheat(player, { kind: 'petals' }, t0), GardenError, 'cheats never touch a player garden');
assert.equal(player.test, undefined);

const g = normalize(newGarden('测试花园', { id: 'op', nick: '测试' }, t0), t0);
g.test = true;
applyTestCheat(g, { kind: 'petals' }, t0);
assert.equal(g.petals, TEST_PETALS);

applyTestCheat(g, { kind: 'materials' }, t0);
assert.equal(g.warehouse.level, 3);
assert.ok(usedSP(g.warehouse) <= capacity(g.warehouse), 'filled within capacity');
assert.ok((g.warehouse.stock.wood ?? 0) > 0 && (g.warehouse.stock.stone ?? 0) > 0);

// BD-227 owns this external prerequisite; its project record is reused when that PR lands.
g.expansion.built.push({ project: 'factory_2', at: t0, by: ['op'], names: ['Test'] });
// build every project in order, closed ones included
let n = 0;
while (nextTestProject(g)) { applyTestCheat(g, { kind: 'buildNext' }, t0 + ++n); }
assert.ok(PROJECTS.every((p) => isBuilt(g, p.id)), 'all projects built');
assert.equal(g.expansion.site, null);
assert.ok(g.islands.some((i) => i.id === 'farm') && g.islands.some((i) => i.id === 'factory'));
assert.throws(() => applyTestCheat(g, { kind: 'buildNext' }, t0), GardenError);

applyTestCheat(g, { kind: 'maxLevels' }, t0);
assert.equal(g.islands.find((i) => i.id === 'farm')!.level, 3);
assert.equal(g.lighthouse.tank, 3);

applyTestCheat(g, { kind: 'skip', hours: 24 }, t0);
assert.equal(testNow(g, t0), t0 + 24 * 3600_000);
assert.throws(() => applyTestCheat(g, { kind: 'skip', hours: 0 }, t0), GardenError);
assert.equal(testNow(player, t0), t0, 'other gardens keep real time');

console.log('test garden: player gardens refused; petals, warehouse, ordered builds (closed too), max levels and time skip');
