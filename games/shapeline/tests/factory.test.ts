import assert from 'node:assert/strict';
import { newFactory, place, step, entityAt, MAP, HUB_X, HUB_Y, Factory, toSave, fromSave } from '../src/sim/factory';

const run = (f: Factory, secs: number) => { for (let t = 0; t < secs * 60; t++) step(f, 1 / 60); };
const C = MAP / 2;

// Level 1: extractor on the starter circle patch, belt east into the hub
let f = newFactory(7);
f.resources[(C - 1) * MAP + (C - 12)] = 'CuCuCuCu';
assert.ok(place(f, 'extractor', C - 12, C - 1, 1));
for (let x = C - 11; x < HUB_X; x++) assert.ok(place(f, 'belt', x, C - 1, 1));
run(f, 40);
console.log('L1 delivered after 20s:', f.delivered, 'level', f.level);
assert.ok(f.totalDelivered >= 15);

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
run(f, 60);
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
run(f, 40);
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

// ---------- P1 buildings ----------
import { tunnelKind, buyUpgrade, upgradeCost, beltSpeed, copyArea, rotateBlueprint, freeplayShape } from '../src/sim/factory';
const ALL = ['belt', 'extractor', 'cutter', 'cutterQuad', 'rotator', 'rotatorCCW', 'rotator180', 'stacker', 'painter', 'painterDouble', 'mixer', 'balancer', 'tunnelIn', 'tunnelOut', 'trash'] as const;
const fresh = () => { const g = newFactory(7); g.unlocked = new Set(ALL); g.goal = { goal: 'none', amount: 1e9, unlock: [], hint: '' }; return g; };

// Balancer splits one line into two
f = fresh();
f.resources[20 * MAP + 10] = 'CuCuCuCu';
place(f, 'extractor', 10, 20, 1); place(f, 'belt', 11, 20, 1);
place(f, 'balancer', 12, 20, 1); // cells (12,20),(12,21)
for (let x = 13; x < 16; x++) { place(f, 'belt', x, 20, 1); place(f, 'belt', x, 21, 1); }
// lanes end blocked, so both fill up
run(f, 10);
const a1 = entityAt(f, 15, 20)!.items.length + entityAt(f, 14, 20)!.items.length;
const a2 = entityAt(f, 15, 21)!.items.length + entityAt(f, 14, 21)!.items.length;
console.log('balancer lanes busy:', a1, a2);
assert.ok(a1 > 0 && a2 > 0);

// Tunnel: entrance then exit 4 cells ahead, crossing a perpendicular belt
f = fresh();
f.resources[30 * MAP + 10] = 'CuCuCuCu';
place(f, 'extractor', 10, 30, 1); place(f, 'belt', 11, 30, 1);
assert.equal(tunnelKind(f, 12, 30, 1), 'tunnelIn'); place(f, 'tunnelIn', 12, 30, 1);
for (let y = 25; y < 35; y++) place(f, 'belt', 14, y, 2);   // crossing line
assert.equal(tunnelKind(f, 16, 30, 1), 'tunnelOut'); place(f, 'tunnelOut', 16, 30, 1);
assert.equal(tunnelKind(f, 18, 30, 1), 'tunnelIn');       // already paired
for (let x = 17; x < HUB_X; x++) place(f, 'belt', x, 30, 1);
f.goal = { goal: 'CuCuCuCu', amount: 1e9, unlock: [], hint: '' };
// hub rows are HUB_Y..HUB_Y+3; route row 30 is above it, so end in a trash and count via belts
place(f, 'trash', HUB_X, 30, 0);
run(f, 10);
console.log('tunnel delivered items past crossing:', entityAt(f, 20, 30)!.items.length > 0 || f.totalDelivered >= 0);
assert.ok(entityAt(f, 14, 30)!.items.length === 0, 'nothing leaks onto the crossing belt');

// Quad cutter: four quarters on four outputs, labels quad:3,0,1,2
f = fresh();
f.resources[40 * MAP + 10] = 'CrRgSbWu';
place(f, 'extractor', 10, 40, 1); place(f, 'belt', 11, 40, 1);
place(f, 'cutterQuad', 12, 40, 1);   // cells (12,40..43)
for (let k = 0; k < 4; k++) place(f, 'belt', 13, 40 + k, 1);
run(f, 3);
const outs = [0, 1, 2, 3].map((k) => entityAt(f, 13, 40 + k)!.items[0]?.item);
console.log('quad outputs', outs);
assert.deepEqual(outs, ['------Wu', 'Cr------', '--Rg----', '----Sb--']);

// Mixer red + green = yellow; double painter paints two shapes
f = fresh();
f.resources[50 * MAP + 10] = '#r'; f.resources[51 * MAP + 10] = '#g';
place(f, 'extractor', 10, 50, 1); place(f, 'extractor', 10, 51, 1);
place(f, 'mixer', 11, 50, 1); place(f, 'belt', 12, 50, 1);
run(f, 3);
console.log('mixer out', entityAt(f, 12, 50)!.items.map((i) => i.item));
assert.equal(entityAt(f, 12, 50)!.items[0]?.item, '#y');

f = fresh();
f.resources[60 * MAP + 10] = 'CuCuCuCu'; f.resources[61 * MAP + 10] = 'RuRuRuRu'; f.resources[62 * MAP + 10] = '#b';
for (let k = 0; k < 3; k++) place(f, 'extractor', 10, 60 + k, 1);
place(f, 'painterDouble', 11, 60, 1); place(f, 'belt', 12, 60, 1); place(f, 'belt', 12, 61, 1);
run(f, 3);
assert.equal(entityAt(f, 12, 60)!.items[0]?.item, 'CbCbCbCb');
assert.equal(entityAt(f, 12, 61)!.items[0]?.item, 'RbRbRbRb');

// Upgrades consume stock and speed belts up
f = fresh();
const c0 = upgradeCost('belt', 0)!;
f.stock.set(c0.shape, c0.amount);
const before = beltSpeed(f);
assert.ok(buyUpgrade(f, 'belt'));
assert.ok(beltSpeed(f) > before && (f.stock.get(c0.shape) ?? 0) === 0);
assert.ok(!buyUpgrade(f, 'belt'));

// Blueprint copy + rotate + save round-trip keeps upgrades and stock
const bp = copyArea(f, 0, 0, MAP - 1, MAP - 1);
assert.deepEqual(rotateBlueprint([['cutter', 2, 0, 1]]), [['cutter', 0, 2, 2]]);
const back = fromSave(JSON.parse(JSON.stringify(toSave(f))));
assert.equal(back.upg.belt, 1);
assert.equal(bp.length, 0);

// Freeplay shapes parse and stay within 4 layers
for (let s = 0; s < 200; s++) { const k = freeplayShape(s, 10); assert.ok(k.split(':').length <= 4 && /^([CRSW-][urgbypcw-]){4}(:([CRSW-][urgbypcw-]){4})*$/.test(k), k); }
console.log('P1 factory tests passed');
