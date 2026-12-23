// The garden's plants keep to the year, the shores run out in soft bays, and lamps stand at both ends of a rope bridge.
import assert from 'node:assert/strict';
import { Mesh, type Group } from 'three';
import { Geo, Rand } from '../src/scene/artisan';
import { barnModel, coopModel, pigstyModel } from '../src/scene/farm-buildings';
import { flowerIsletGarden } from '../src/scene/flower-islet';
import { shoreline } from '../src/scene/island-mesh';
import { guestCottageModel, woodshopModel } from '../src/scene/manor-buildings';
import { leafyBush, setPlantingSeason } from '../src/scene/planting';
import { lawnDetail, ropeBridge, tree } from '../src/scene/scenery';
import { orangeYear } from '../src/scene/species-trees';
import { treeModel } from '../src/scene/trees';
import { FARM_BUILDINGS } from '../src/farm';
import { homeOutline } from '../src/islands';

const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
type Test = (r: number, g: number, b: number) => boolean;
/** How many vertices of a model pass a colour test (linear RGB), above `from`. */
const count = (o: Group, test: Test, from = -Infinity) => {
  let n = 0;
  o.traverse(m => { if (!(m instanceof Mesh)) return; const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color'); for (let i = 0; i < p.count; i++) if (p.getY(i) > from && test(c.getX(i), c.getY(i), c.getZ(i))) n++; });
  return n;
};
const blossom: Test = (r, g, b) => r > .6 && g < r * .9 && b > g * 1.05 && g > .3;
const orange: Test = (r, g, b) => r > .6 && g > .12 && g < .5 && b < .12;
const leaf: Test = (r, g, b) => g > r * 1.25 && g > b * 1.8;

// --- trees ---
const cherry = Object.fromEntries(SEASONS.map(s => [s, count(treeModel('sakura', 2, 1, s, .5), blossom, 1)]));
assert.ok(cherry.spring > 3000, `cherries blossom in spring ${JSON.stringify(cherry)}`);
for (const s of ['summer', 'autumn', 'winter'] as const) assert.ok(cherry[s] < cherry.spring * .05, `no cherry blossom in ${s}: ${JSON.stringify(cherry)}`);
assert.equal(orangeYear('summer', .5).fallen, 0);
for (let p = 0; p < 1; p += .25) {
  const a = orangeYear('winter', p), b = orangeYear('winter', p + .25);
  assert.ok(b.hanging < a.hanging && b.fallen > a.fallen, 'the winter crop comes down little by little');
}
assert.ok(orangeYear('spring', 0).size < orangeYear('summer', 0).size && orangeYear('summer', 1).size < orangeYear('autumn', 1).size, 'the fruit swells through the year');
const ripe = (s: (typeof SEASONS)[number], p: number, above: number) => count(treeModel('orange', 2, 1, s, p), orange, above);
assert.equal(ripe('summer', .5, .3), 0, 'summer fruit is green');
assert.ok(ripe('winter', 0, .6) > ripe('winter', 1, .6), 'less fruit on the tree at the end of winter');

// --- the lawn and the gourd frame ---
const lawn = (s: (typeof SEASONS)[number]) => { setPlantingSeason(s); const g = new Geo(); lawnDetail(g, new Rand(4242), homeOutline(2), () => false, 0, s); return count(g.toGroup(), (r, G, b) => Math.min(r, G, b) > .55 || r > .6 && G < .35); };
assert.ok(lawn('winter') < lawn('spring') * .05, 'the winter lawn is not in bloom');
for (const s of SEASONS) {
  setPlantingSeason(s);
  const g = new Geo(); flowerIsletGarden(g); const o = g.toGroup();
  let vines = 0; o.traverse(m => { if (!(m instanceof Mesh)) return; const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) if (p.getY(i) > .9 && Math.abs(p.getZ(i) + 2.55) < .3 && p.getX(i) > .3 && p.getX(i) < 1.6) vines++; });
  assert.ok(vines > (s === 'spring' ? 300 : 1200), `the climbing frame carries its vine in ${s}: ${vines}`);
}
setPlantingSeason('summer');

// --- the shore ---
for (const [R, seed] of [[homeOutline(2), 1], [homeOutline(3), 7], [() => 3.4, 990]] as const) {
  let around = 0; for (let i = 0; i < 720; i++) around += R(i / 720 * Math.PI * 2) * Math.PI * 2 / 720;
  const calm = (x: number, z: number) => Math.hypot(x - R(0), z) < .8, out = shoreline(R, 0, 0, seed, around, R(1), { calm });
  const line = Array.from({ length: 720 }, (_, i) => out(i / 720 * Math.PI * 2)), step = around / 720;
  assert.ok(line.every(v => v >= 0), 'land is only ever added, so walking and building stay as they were');
  assert.ok(line[0] < .01, 'a landing keeps its edge');
  assert.ok(Math.max(...line) - Math.min(...line) > .15, 'the edge is not a smooth ring');
  // sharp points show as a quick change of slope
  const bend = line.map((v, i) => Math.abs(line[(i + 5) % 720] - 2 * v + line[(i + 715) % 720]) / (step * 5) ** 2);
  assert.ok(Math.max(...bend) < 2.2, `headlands stay rounded: ${Math.max(...bend).toFixed(2)}`);
}

// --- bridge lamps ---
const bridge = new Geo(), lamps = ropeBridge(bridge, [0, 0, 0], [6, -.4, 1], 11);
assert.equal(lamps.length, 4);
assert.equal(lamps.filter(([x]) => x < 1).length, 2); assert.equal(lamps.filter(([x]) => x > 5).length, 2);
assert.ok(bridge.geometry('glow')!.getAttribute('position').count > 0, 'their glass lights up');

// --- buildings drawn in code ---
const bounds = (build: (g: Geo) => void) => { const g = new Geo(); build(g); const o = g.toGroup(); let tris = 0, x = 0, z = 0, y = 0; o.traverse(m => { if (!(m instanceof Mesh)) return; const p = m.geometry.getAttribute('position'); tris += p.count / 3; for (let i = 0; i < p.count; i++) { assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))); x = Math.max(x, Math.abs(p.getX(i))); z = Math.max(z, Math.abs(p.getZ(i))); y = Math.max(y, p.getY(i)); } }); return { x, y, z, tris, windows: !!g.geometry('glow') }; };
// --- winter wood ---
{
  const straw: Test = (r, g, b) => r > g && g > b * 1.3 && r < g * 1.75 && r > .25, moss: Test = (r, g, b) => g > r * 1.08 && g > b * 1.5;
  for (let seed = 1; seed < 9; seed++) {
    const g = new Geo(); tree(g, new Rand(seed), 0, 0, 1, ['#74a645'], true); const o = g.toGroup(); let tris = 0, top = 0;
    o.traverse(m => { if (m instanceof Mesh) { tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; m.geometry.computeBoundingBox(); top = Math.max(top, m.geometry.boundingBox!.max.y); } });
    const high = count(o, straw, 1.4), all = count(o, straw);
    assert.ok(high > 300, `a resting tree keeps some leaves: ${high}`);
    assert.ok(all - high > 150, `and stands in those it has shed: ${all - high}`);
    assert.ok(count(o, moss, 1.8) > 50 && count(o, moss) > count(o, moss, 1.8) + 50, 'mistletoe above and moss below tie it to the lawn');
    assert.ok(tris < 16000 && top < 5, `tree ${seed}: ${Math.round(tris)} triangles, ${top.toFixed(1)} high`);
  }
  setPlantingSeason('winter');
  let dry = 0;
  for (let seed = 1; seed < 41; seed++) { const g = new Geo(); leafyBush(g, new Rand(seed), [0, .3, 0], [.4, .3, .4]); const o = g.toGroup(); if (count(o, straw) > count(o, moss)) dry++; }
  assert.ok(dry > 10 && dry < 32, `withered bushes stand among evergreen ones: ${dry} of 40`);
  setPlantingSeason('summer');
}
const plan = (id: string) => FARM_BUILDINGS.find(b => b.id === id)!;
for (const [id, build] of [['coop', coopModel], ['pen', pigstyModel], ['barn', barnModel]] as const) {
  const b = bounds(build), p = plan(id);
  assert.ok(b.x < p.hx + .2 && b.z < p.hz + .25 && b.y < 2.4, `${id} keeps to its plot: ${JSON.stringify(b)}`);
  assert.ok(b.tris < 14000, `${id}: ${b.tris} triangles`);
}
for (const s of SEASONS) for (const [name, build, r] of [['woodshop', woodshopModel, 1.62], ['guest cottage', guestCottageModel, 1.5]] as const) {
  setPlantingSeason(s);
  const b = bounds(build); assert.ok(b.x < r && b.z < r && b.tris < 30000 && b.windows, `${name} in ${s}: ${JSON.stringify(b)}`);
}
setPlantingSeason('summer');
console.log('the garden keeps to the year; shores, bridge lamps and code-drawn houses passed');
