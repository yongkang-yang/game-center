// Planted trees: every kind, stage and season stays finite, in bounds and in budget, and looks like its own kind.
import assert from 'node:assert/strict';
import { Box3, Mesh, Triangle, Vector3, type Group } from 'three';
import { Geo, Rand } from '../src/scene/artisan';
import { CHERRY, speciesTree } from '../src/scene/species-trees';
import { plantedTree, treeModel, treeTop } from '../src/scene/trees';

const meshes = (o: Group) => { const out: Mesh[] = []; o.traverse(n => { if (n instanceof Mesh) out.push(n); }); return out; };
const triangles = (o: Group) => meshes(o).reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0);
/** Share of the crown's surface (above the trunk) whose colour passes `test`. */
const crownShare = (o: Group, from: number, test: (r: number, g: number, b: number) => boolean) => {
  let all = 0, hit = 0;
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), face = new Triangle();
  for (const m of meshes(o)) { const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color'); for (let i = 0; i < p.count; i += 3) if (p.getY(i) > from) { const area = face.set(a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), d.fromBufferAttribute(p, i + 2)).getArea(); all += area; if (test(c.getX(i), c.getY(i), c.getZ(i))) hit += area; } }
  return hit / all;
};

const LIMIT = [4000, 9000, 20000], REACH = [.4, 1, 1.65];
for (const kind of ['sakura', 'maple', 'orange'] as const) for (const stage of [0, 1, 2] as const) for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) for (const seed of [1, 7, 101, 138, 175]) {
  const tree = treeModel(kind, stage, seed, season), label = `${kind} ${stage} ${season} ${seed}`, box = new Box3().setFromObject(tree);
  assert.ok(meshes(tree).every(m => Array.from(m.geometry.getAttribute('position').array).every(Number.isFinite)), `${label}: finite`);
  assert.ok(triangles(tree) < LIMIT[stage], `${label}: ${triangles(tree)} triangles`);
  assert.equal(meshes(tree).length, 1, `${label}: one draw call`);
  assert.ok(Math.abs(box.max.y - treeTop(stage)) < .25, `${label}: badge height fits a tree ${box.max.y.toFixed(2)} tall`);
  assert.ok(box.min.y > -.2 && Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) < REACH[stage], `${label}: stays over its spot`);
}

const green = (r: number, g: number, b: number) => g > r && g > b, red = (r: number, g: number, b: number) => r > g * 2 && r > b * 2, white = (r: number, g: number, b: number) => Math.min(r, g, b) > .6 && Math.max(r, g, b) - Math.min(r, g, b) < .15;
assert.ok(crownShare(treeModel('maple', 2, 1, 'autumn'), 1.1, red) > .6, 'maples redden in autumn');
assert.ok(crownShare(treeModel('maple', 2, 1, 'summer'), 1.1, green) > .7, 'and are green in summer');
assert.ok(crownShare(treeModel('orange', 2, 1, 'autumn'), 1.1, green) > .6, 'orange trees are evergreen');
// Winter rests the garden without painting it white: the weather lays the snow on
const crownArea = (o: Group, from: number) => { let all = 0; const a = new Vector3(), b = new Vector3(), d = new Vector3(), face = new Triangle(); for (const m of meshes(o)) { const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i += 3) if (p.getY(i) > from) all += face.set(a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), d.fromBufferAttribute(p, i + 2)).getArea(); } return all; };
for (const kind of ['sakura', 'maple', 'orange'] as const) assert.ok(crownShare(treeModel(kind, 2, 1, 'winter'), 1.1, white) < .05, `${kind}: no snow baked into the winter model`);
for (const kind of ['sakura', 'maple'] as const) assert.ok(crownArea(treeModel(kind, 2, 1, 'winter'), 1.1) > crownArea(treeModel(kind, 2, 1, 'summer'), 1.1) * .9, `${kind}: keeps its leaves in winter`);
assert.ok(crownShare(treeModel('orange', 2, 1, 'winter'), 1.1, green) > .5, 'the orange tree keeps its leaves');

// Trees of one look share geometry, and World must not dispose it
const one = plantedTree('sakura', 2, 4, 'summer'), twin = plantedTree('sakura', 2, 7, 'summer'), other = plantedTree('sakura', 2, 5, 'summer');
assert.equal(meshes(one)[0].geometry, meshes(twin)[0].geometry); assert.notEqual(meshes(one)[0].geometry, meshes(other)[0].geometry);
assert.ok(one !== twin && meshes(one)[0].userData.shared);

// A scenery cherry takes one draw from its caller, so whatever is laid out after it keeps its place
const r = new Rand(5), same = new Rand(5), geo = new Geo();
speciesTree(geo, r, { kind: 'sakura', season: 'spring', leaves: CHERRY, stage: 2, size: .7, at: [3, .2, -1], bare: true }); same.random();
assert.equal(r.random(), same.random());
const at = new Box3().setFromObject(geo.toGroup());
assert.ok(at.min.y > .1 && Math.abs((at.min.x + at.max.x) / 2 - 3) < .5 && at.max.y < 2.2, 'placed and scaled');
console.log('trees ok');
