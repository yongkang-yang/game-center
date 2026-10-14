import assert from 'node:assert/strict';
import { newFactory, place, step, entityAt, MAP, HUB_X, HUB_Y, Factory } from '../src/sim/factory';

const run = (f: Factory, secs: number) => { for (let t = 0; t < secs * 60; t++) step(f, 1 / 60); };
const C = MAP / 2;

// Level 1: extractor on the starter circle patch, belt east into the hub
let f = newFactory(7);
f.resources[(C - 1) * MAP + (C - 12)] = 'CuCuCuCu';
assert.ok(place(f, 'extractor', C - 12, C - 1, 1));
for (let x = C - 11; x < HUB_X; x++) assert.ok(place(f, 'belt', x, C - 1, 1));
run(f, 20);
console.log('L1 delivered after 20s:', f.delivered, 'level', f.level);
assert.ok(f.delivered >= 15);

// Machines in isolation: feed a shape with a fake source belt chain, check outputs land in a trash/hub
f = newFactory(7);
f.unlocked = new Set(['belt', 'extractor', 'cutter', 'rotator', 'painter', 'stacker', 'trash']);
f.level = 4; f.goal = { goal: 'CuCuRuRu', amount: 1000, unlock: [], hint: '' };
// circle source at row 10 → cutter → east half goes on, west half to trash
f.resources[10 * MAP + 10] = 'CuCuCuCu';
f.resources[14 * MAP + 10] = 'RuRuRuRu';
place(f, 'extractor', 10, 10, 1);           // faces east
place(f, 'belt', 11, 10, 1);
// cutter facing east at (12,10): cells (12,10) and (12,11); input from west
place(f, 'cutter', 12, 10, 1);
place(f, 'trash', 13, 11, 0);               // west half (cell 1 = south cell when facing east? check)
place(f, 'belt', 13, 10, 1);
run(f, 3);
const cutter = entityAt(f, 12, 10)!;
console.log('cutter cells', cutter.cells, 'belt items after cutter', entityAt(f, 13, 10)!.items.map(i => i.item));
assert.ok(entityAt(f, 13, 10)!.items.every(i => i.item === '----CuCu'));

// Full level-5 style line: east half circle + west half square stacked -> CuCuRuRu into hub
f = newFactory(7);
f.unlocked = new Set(['belt', 'extractor', 'cutter', 'rotator', 'painter', 'stacker', 'trash']);
f.level = 4; f.goal = { goal: 'CuCuRuRu', amount: 1000, unlock: [], hint: '' };
const y0 = HUB_Y + 1;           // row entering the hub from the west
// circle source -> cutter (facing east at x=20, cells y0-? ) We lay things out facing north for clarity:
// stacker facing east at (40, y0): cell0 (40,y0) bottom input from west, cell1 (40,y0+1) top input from west; output east from cell0
place(f, 'stacker', 40, y0, 1);
for (let x = 41; x < HUB_X; x++) place(f, 'belt', x, y0, 1);
// bottom = east half circle. Circle cutter facing east at (30, y0-1): cell0 (30,y0-1) -> west half, cell1 (30,y0) -> east half
f.resources[(y0 - 1) * MAP + 28] = 'CuCuCuCu';
place(f, 'extractor', 28, y0 - 1, 1); place(f, 'belt', 29, y0 - 1, 1);
place(f, 'cutter', 30, y0 - 1, 1);
place(f, 'trash', 31, y0 - 1, 0);
for (let x = 31; x < 40; x++) place(f, 'belt', x, y0, 1);
// top = west half square. Square cutter facing east at (30, y0+1): cell0 (30,y0+1) -> west half, cell1 (30,y0+2) -> east half (trash)
f.resources[(y0 + 1) * MAP + 28] = 'RuRuRuRu';
place(f, 'extractor', 28, y0 + 1, 1); place(f, 'belt', 29, y0 + 1, 1);
place(f, 'cutter', 30, y0 + 1, 1);
place(f, 'trash', 31, y0 + 2, 0);
for (let x = 31; x < 40; x++) place(f, 'belt', x, y0 + 1, 1);
run(f, 30);
console.log('stacked delivered', f.delivered, 'total', f.totalDelivered);
assert.ok(f.delivered > 10);

// Painter: circle + red -> CrCrCrCr
f = newFactory(7);
f.unlocked = new Set(['belt', 'extractor', 'painter']);
f.level = 3; f.goal = { goal: 'CrCrCrCr', amount: 1000, unlock: [], hint: '' };
f.resources[y0 * MAP + 30] = 'CuCuCuCu'; f.resources[(y0 + 1) * MAP + 30] = '#r';
place(f, 'extractor', 30, y0, 1); place(f, 'extractor', 30, y0 + 1, 1);
place(f, 'belt', 31, y0, 1); place(f, 'belt', 31, y0 + 1, 1);
place(f, 'painter', 32, y0, 1);
for (let x = 33; x < HUB_X; x++) place(f, 'belt', x, y0, 1);
run(f, 20);
console.log('painted delivered', f.delivered);
assert.ok(f.delivered > 10);

// Rotator: west half -> top half, and side-merge onto a belt
f = newFactory(7);
f.unlocked = new Set(['belt', 'extractor', 'rotator']);
f.resources[y0 * MAP + 30] = 'CuCuCuCu';
place(f, 'extractor', 30, y0, 1); place(f, 'rotator', 31, y0, 1); place(f, 'belt', 32, y0, 1);
run(f, 3);
console.log('rotated', entityAt(f, 32, y0)!.items.map(i => i.item));
console.log('all factory tests passed');
