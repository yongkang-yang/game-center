import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, PointLight, Raycaster, Vector3 } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { newGarden, join, tick, apply, boardToday, normalize, decorSpotOk, petBedSpotOk, petWalkable, petPathClear, HOUR, type Garden, type MaterialId } from '../src/sim';
import { availableProjects, projectOf, shownIslands, stonesMissing, type ProjectId } from '../src/expansion';
import { ManorCelebration, homeTerrainLevel, homePondLevel, homePondShape, homeTierLabel, homeLv3Milestones, liveHomeLv3Milestones, manorLv3Project, MANOR_LV3_RELEASE_ENABLED, inPond, pondCenter, pondPoint } from '../src/home-expansion';
import { homeNews, readHomeNews, unreadHomeNews } from '../src/home-news';
import { setupManor } from '../src/manor-ui';
import { renderNeeds } from '../src/needs';
import { observeLedger, type LedgerEvent } from '../src/economy';
import { capacity, store, usedSP } from '../src/materials';
import { HOME, homeOutline, insideIsland, linkDeckY, linkEnds, linksFor, manorGrassOutline } from '../src/islands';
import { SECONDARY_COTTAGE, secondaryCottageVisible } from '../src/secondary-cottage';
import { landscapeItem, landscapePosition } from '../src/landscape';
import { AMENITIES } from '../src/manor-amenities';
import { manorModelPath, type ManorModelSlot } from '../src/home-model-slots';
import { ManorLandscape, manorBoardwalk, manorPathSegments, manorWalkRadius } from '../src/scene/manor-landscape';
import { manorFramePoints, manorLv3Frame } from '../src/scene/manor-camera';
import { CottageHome } from '../src/scene/home';
import { cottageCanWiden, cottagePoint } from '../src/layout';
import { Geo, GLOW_MAT } from '../src/scene/artisan';
import { island } from '../src/scene/scenery';
import { ManorAmenities } from '../src/scene/manor-amenities';
import { Pond } from '../src/scene/pond';
import { runTestCheat } from '../../../lib/garden-test-tools';

const now = Date.UTC(2026, 9, 21, 12);
function make() {
  const g = newGarden('Review', { id: 'a', nick: 'A' }, now - HOUR);
  join(g, { id: 'b', nick: 'B' }, now - HOUR);
  return g;
}
const stone = (g: Garden, project: ProjectId, by: string, at = now) => apply(g, { op: 'layStone', project }, by, at);
const manorOptions = (g: Garden) => availableProjects(g).filter(p => manorLv3Project(p.id)).map(p => p.id);
const level = (g: Garden) => g.islands.find(i => i.id === HOME)!.level;
const releasedAmenities = ['manor_fountain', 'manor_woodshop', 'manor_observatory'];
const ready = make();
assert.equal(MANOR_LV3_RELEASE_ENABLED, true);
assert.throws(() => runTestCheat(ready, { kind: 'homeStage', state: 'lv3ready' }, now), /测试/);
ready.test = true;
runTestCheat(ready, { kind: 'homeStage', state: 'lv3ready' }, now - HOUR);
assert.equal(homeTierLabel(ready), '主岛 Lv.2');
assert.equal(homeTerrainLevel(ready), 2);
assert.deepEqual(manorOptions(ready), ['home_final_land']);
assert.equal(ready.expansion.site, null);
assert.equal(homeLv3Milestones(ready).length, 0);
const maxed = structuredClone(ready);
runTestCheat(maxed, { kind: 'maxLevels' }, now);
assert.equal(homeTerrainLevel(maxed), 2);
assert.equal(homeTierLabel(maxed), '主岛 Lv.2');

for (const project of projectOf('home_final_land')!.requires) {
  const missing = structuredClone(ready);
  missing.expansion.built = missing.expansion.built.filter(b => b.project !== project);
  assert.deepEqual(manorOptions(missing), []);
  assert.throws(() => stone(missing, 'home_final_land', 'a'), /还要先/);
}
assert.throws(() => stone(ready, 'home_landscape', 'a'), /还要先/);
assert.throws(() => stone(ready, 'manor_observatory', 'a'), /还要先/);
const restricted = structuredClone(ready);
runTestCheat(restricted, { kind: 'homeStage', state: 'lv3complete' }, now);
for (const flag of [false, undefined, 'true', 1]) {
  restricted.test = flag as Garden['test'];
  assert.deepEqual(manorOptions(restricted), releasedAmenities);
  assert.equal(restricted.expansion.site, null);
}

const route = structuredClone(ready), scene = new ManorLandscape();
delete route.test;
let viewNow = now, viewer = 'b';
Object.defineProperty(globalThis, 'document', { value: { addEventListener() {} }, configurable: true });
const panel = setupManor({
  garden: () => route, me: () => viewer, now: () => viewNow, act: async () => true,
  openInfo() {}, hideInfo() {}, toast() {}, openConstruction() {}, openShop() {}, flyToIsland() {},
  sfx: { tap() {}, coin() {}, harvest() {} },
});
Reflect.deleteProperty(globalThis, 'document');
const needs = () => { const host = { innerHTML: '' } as HTMLElement; renderNeeds(host); return host.innerHTML; };
const events: LedgerEvent[] = [];
const kept = { id: 'existing', kind: 'pot' as const, x: SECONDARY_COTTAGE.x, z: SECONDARY_COTTAGE.z, rot: 0, by: 'a', at: now };
route.decor.push(kept);
route.trees.push({ id: 'tree', kind: 'maple', x: 0, z: -4, plantedAt: now, by: 'a', shaken: {} });
const playerLayout = { decor: structuredClone(route.decor), trees: structuredClone(route.trees), plots: structuredClone(route.plots) };

assert.match(needs(), /最后一圈地皮可以发起/);
scene.sync(route);
assert.equal(scene.site.children.length, 0);
assert.ok(scene.group.getObjectByName('manor-lv2-grounds'));
assert.equal(scene.group.getObjectByName('manor-fountain-plot'), undefined);

let at = now;
for (const id of ['home_final_land', 'home_landscape'] as const) {
  viewNow = at;
  const spec = projectOf(id)!;
  stone(route, id, 'a', at);
  const site = route.expansion.site!;
  assert.equal(homeTierLabel(route), '三级扩建中');
  assert.match(panel.planHtml(), /三级扩建中/);
  assert.match(panel.planHtml(), /放下我的奠基石/);
  assert.match(needs(), /TA 放下了奠基石/);
  assert.equal(capacity(route.warehouse), 100);
  assert.deepEqual(stonesMissing(route), ['b']);
  assert.deepEqual(manorOptions(route), []);
  assert.throws(() => stone(route, 'manor_fountain', 'b', at), /正在盖/);
  assert.throws(() => stone(route, id, 'a', at + 1), /已经放过/);
  assert.throws(() => stone(route, id, 'outsider', at), /主人/);
  assert.throws(() => runTestCheat({ ...route, test: true }, { kind: 'homeStage', state: 'lv3complete' }, at), /当前工地/);
  scene.sync(route);
  assert.equal(scene.site.children.length, 1);
  assert.equal(scene.group.getObjectByName('manor-fountain-plot'), undefined);

  route.petals = spec.petals;
  route.warehouse.stock = {};
  assert.throws(() => apply(route, { op: 'deliver', what: 'petals', n: 1 }, 'a', at), /刷新/);
  assert.throws(() => apply(route, { op: 'deliver', project: id === 'home_final_land' ? 'home_landscape' : 'home_final_land', what: 'petals', n: 1 }, 'a', at), /换了/);
  observeLedger(e => events.push(e), () => {
    apply(route, { op: 'deliver', project: id, what: 'petals', n: 150 }, 'a', at + 1);
    apply(route, { op: 'deliver', project: id, what: 'petals', n: 999 }, 'b', at + 2);
    for (const [what, n] of Object.entries(spec.materials) as [MaterialId, number][]) {
      assert.equal(store(route.warehouse, what, n), n);
      apply(route, { op: 'deliver', project: id, what, n }, 'b', at + 3);
      assert.equal(usedSP(route.warehouse), 0);
    }
  });
  assert.equal(site.startedAt, null);
  viewer = 'a';
  assert.match(needs(), /等另一块奠基石/);
  viewer = 'b';
  assert.equal(homeLv3Milestones(route).filter(m => m.kind === 'foundation').length, id === 'home_final_land' ? 0 : 1);
  stone(route, id, 'b', at + 4);
  assert.equal(site.startedAt, at + 4);
  assert.match(needs(), /施工中/);
  if (id === 'home_final_land') {
    const [foundation] = homeLv3Milestones(route);
    assert.equal(foundation.at, at + 4);
    assert.deepEqual(foundation.names, ['A', 'B']);
    assert.equal(boardToday(route, at + 4).theme, 'plain');
    assert.equal(boardToday(route, at + 4).fireworks, false);
    assert.match(panel.builtList(route), /主岛三级奠基纪念/);
    assert.equal(homeNews(route, 'a').filter(e => e.id === foundation.id).length, 1);
    assert.equal(readHomeNews(route, 'a', [foundation.id]), true);
    assert.equal(unreadHomeNews(route, 'a').some(e => e.id === foundation.id), false);
    assert.equal(unreadHomeNews(route, 'b').some(e => e.id === foundation.id), true);
  }
  at = site.readyAt!;
  tick(route, at - 1);
  assert.equal(level(route), 2);
  assert.equal(homeTierLabel(route), '三级扩建中');
  assert.equal(homeTerrainLevel(route), id === 'home_final_land' ? 2 : 3);
  assert.ok(!homeNews(route, 'a').some(e => e.id === `built:${id}:${at}`));
  tick(route, at + 10);
  tick(route, at + 20);
  assert.equal(route.expansion.site, null);
  assert.equal(homeTerrainLevel(route), 3);
  assert.equal(level(route), id === 'home_final_land' ? 2 : 3);
  assert.equal(homeNews(route, 'a').filter(e => e.id === `built:${id}:${at}`).length, 1);
  assert.deepEqual(route.expansion.built.find(b => b.project === id)?.names, ['A', 'B']);
  scene.sync(route);
  assert.equal(scene.site.children.length, 0);
  if (id === 'home_final_land') {
    assert.equal(boardToday(route, at).fireworks, false);
    assert.equal(decorSpotOk(10.35, 0, ready), false);
    assert.equal(decorSpotOk(10.35, 0, route), true);
    const inlet = 235 * Math.PI / 180;
    assert.equal(decorSpotOk(Math.cos(inlet) * 10.16, Math.sin(inlet) * 10.16, route), false);
    assert.deepEqual(manorOptions(route), ['home_landscape']);
  }
  at += 100;
}

assert.deepEqual([route.decor, route.trees, route.plots], [playerLayout.decor, playerLayout.trees, playerLayout.plots]);
assert.equal(new Set(events.map(e => e.id)).size, events.length);
assert.deepEqual(events.slice(0, 2).map(e => [e.amount, e.actor, e.id]), [
  [150, 'a', 'construction:home_final_land:deliver:petals:150'],
  [250, 'b', 'construction:home_final_land:deliver:petals:400'],
]);
assert.equal(homeTierLabel(route), '主岛 Lv.3');
assert.equal(homePondLevel(route), 3);
assert.match(panel.planHtml(), /主岛 Lv\.3/);
assert.match(panel.builtList(route), /主岛三级竣工啦/);
assert.equal(boardToday(route, at).theme, 'plain');
assert.equal(boardToday(route, at).fireworks, false);
assert.deepEqual(liveHomeLv3Milestones(route, at).map(e => e.kind), ['completion']);
assert.deepEqual(liveHomeLv3Milestones(route, at + HOUR), []);
assert.deepEqual(manorOptions(route), releasedAmenities);
assert.match(panel.planHtml(), /小观星台/);
assert.equal(decorSpotOk(AMENITIES.fountain.x, AMENITIES.fountain.z, route), true);
assert.ok(scene.group.getObjectByName('manor-perimeter-path')?.visible);
for (const kind of Object.keys(AMENITIES)) assert.ok(scene.group.getObjectByName(`manor-${kind}-plot`)?.visible);

// Old saves preserve an already-open landscaping project's single opener and in-flight work.
const legacy = structuredClone(ready);
runTestCheat(legacy, { kind: 'homeStage', state: 'lv3land' }, now - 1);
delete legacy.test;
legacy.expansion.site = { project: 'home_landscape', openedAt: now - 1, stones: { a: now - 1 }, delivered: {}, startedAt: null, readyAt: null };
normalize(legacy, now);
assert.deepEqual(stonesMissing(legacy), []);
assert.equal(homeTierLabel(legacy), '三级扩建中');
const landscape = projectOf('home_landscape')!;
legacy.warehouse.stock = { ...landscape.materials };
legacy.petals = landscape.petals;
for (const what of ['petals', ...(Object.keys(landscape.materials) as MaterialId[])] as const) {
  apply(legacy, { op: 'deliver', project: 'home_landscape', what, n: 999 }, 'b', now);
}
assert.equal(legacy.expansion.site.startedAt, now);
tick(legacy, now + 3 * HOUR * 24);
assert.equal(homeTierLabel(legacy), '主岛 Lv.3');
assert.deepEqual(homeLv3Milestones(legacy).map(e => e.kind), ['completion']);
assert.deepEqual(manorOptions(legacy), releasedAmenities);
assert.equal(secondaryCottageVisible(route), false, 'an occupied guest footprint defers the building');
route.decor = route.decor.filter(d => d.id !== kept.id);
assert.equal(secondaryCottageVisible(route), true);
assert.equal(decorSpotOk(kept.x, kept.z, route), false);
assert.equal(petWalkable(route, kept.x, kept.z), false);
assert.equal(petPathClear(route, { x: kept.x - 2, z: kept.z }, { x: kept.x + 2, z: kept.z }), false);

// Legacy max-level tools could grow the terrain before the last Lv2 project finished.
const legacyRing = make();
legacyRing.test = true;
runTestCheat(legacyRing, { kind: 'homeStage', state: 'pond' }, now);
const homeSave = legacyRing.islands.find(i => i.id === HOME)!;
delete homeSave.terrainLevel;
homeSave.level = 3;
apply(legacyRing, { op: 'adopt', name: 'Pup' }, 'a', now);
apply(legacyRing, { op: 'movePetBed', x: 10.5, z: 0 }, 'a', now);
const bed = structuredClone(legacyRing.pet!.bed);
const reloadedRing = normalize(JSON.parse(JSON.stringify(legacyRing)), now);
assert.equal(level(reloadedRing), 1);
assert.equal(homeTerrainLevel(reloadedRing), 3);
const cottage = projectOf('home_cottage')!;
stone(reloadedRing, 'home_cottage', 'a');
reloadedRing.warehouse.stock = { ...cottage.materials };
reloadedRing.petals = cottage.petals;
for (const what of ['petals', ...(Object.keys(cottage.materials) as MaterialId[])] as const) {
  apply(reloadedRing, { op: 'deliver', project: cottage.id, what, n: 999 }, 'b', now);
}
tick(reloadedRing, now + 24 * HOUR);
const settledRing = normalize(JSON.parse(JSON.stringify(reloadedRing)), now + 24 * HOUR);
assert.equal(level(settledRing), 2);
assert.equal(homeTierLabel(settledRing), '主岛 Lv.2');
assert.equal(homeTerrainLevel(settledRing), 3);
assert.deepEqual(settledRing.pet!.bed, bed);
assert.ok(petBedSpotOk(settledRing, 10.5, 0));
assert.ok(insideIsland(shownIslands(settledRing).find(i => i.id === HOME)!, 10.5, 0));

// The ring fits the walkable terrain and the boardwalk fits inside the existing pond-placement buffer.
const home = shownIslands(route).find(i => i.id === HOME)!;
for (let i = 0; i < 100; i++) {
  const angle = i * Math.PI / 50;
  assert.ok(homeOutline(1)(angle) < homeOutline(2)(angle));
  assert.ok(homeOutline(2)(angle) < homeOutline(3)(angle));
  assert.equal(homeOutline(3)(angle), homeOutline(4)(angle));
  const r = manorWalkRadius(angle) + .34;
  assert.ok(insideIsland(home, Math.cos(angle) * r, Math.sin(angle) * r));
  assert.ok(r < homeOutline(3)(angle) * .96);
}
assert.equal(homePondShape(route), 3);
const geometryWidth = (level: number) => {
  const pond = new Pond(level, false);
  const water = pond.group.getObjectByName('pond-water') as Mesh;
  const vertices = water.geometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const x = pondCenter(level === 3 ? 3 : 2).x + vertices.getX(i), z = pondCenter(level === 3 ? 3 : 2).z + vertices.getZ(i);
    assert(inPond(x, z, level === 3 ? 3 : 2));
    assert(insideIsland(home, x, z));
    assert(level === 3 || Math.abs(x) > 3.12 || Math.abs(z - .7) > 3.12, 'water stays clear of planting beds');
  }
  for (const [aspect, fov] of [[1280 / 900, 32], [1672 / 941, 32]]) {
    const { target, offset } = pond.frame(aspect, fov);
    const camera = new PerspectiveCamera(fov, aspect, .5, 900);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (let i = 0; i < vertices.count; i++) {
      const point = new Vector3().fromBufferAttribute(vertices, i).add(new Vector3(pondCenter(level === 3 ? 3 : 2).x, water.position.y, pondCenter(level === 3 ? 3 : 2).z)).project(camera);
      assert(Math.abs(point.x) < .84 && Math.abs(point.y) < .84, 'both desktop frames fit the pond');
    }
  }
  water.geometry.computeBoundingBox();
  return water.geometry.boundingBox!.getSize(new Vector3()).x;
};
const lv2WaterWidth = geometryWidth(2), lv3WaterWidth = geometryWidth(3);
assert(lv2WaterWidth > 5 && lv3WaterWidth - lv2WaterWidth > 1.4);
const bush = landscapeItem('native-bush')!;
for (const shape of [2, 3] as const) {
  const at = landscapePosition(bush, shape);
  assert(insideIsland(home, at.x, at.z), 'the old note landmark remains on the lawn');
  assert(!inPond(at.x, at.z, shape), 'the original bush follows the bank out of the expanded water');
  assert(!inPond(-3.31, 4.01, shape, .14), 'the southwest garden lantern keeps a dry footing');
}
const oldLayout = structuredClone(route);
const bank = pondPoint(3, Math.PI / 2, -.08);
const saved: Garden['trees'][number] = {
  id: 'saved-bank-tree', kind: 'sakura', island: HOME, x: pondCenter(3).x + bank.x, z: pondCenter(3).z + bank.z,
  by: 'a', plantedAt: now, shaken: {},
};
oldLayout.trees.push(saved);
assert.equal(homePondShape(oldLayout), 2);
assert.equal(decorSpotOk(saved.x, saved.z, oldLayout), false, 'new objects cannot occupy the reserved expansion');
assert.equal(homePondShape({ ...oldLayout, trees: [{ ...saved, x: -7.3, z: 4.1 }] }), 'legacy');
assert.equal(homePondShape({ ...oldLayout, trees: [{ ...saved, island: 'farm' }] }), 3, 'satellite local positions do not affect the main pond');
assert.deepEqual(oldLayout.trees.at(-1), saved);
assert.equal(homePondShape(route), 3);
const terrain = new Geo();
island(terrain, manorGrassOutline, 0, 0, 0, 6.4, 89, 'autumn', { vines: 36, pillars: 34, stones: 0 });
const grassCap = new Mesh(terrain.geometry('all')!, new MeshBasicMaterial({ side: DoubleSide }));
const straightDown = new Vector3(0, -1, 0);
for (const bridge of linksFor(shownIslands(route), 'bridge').filter(link => link.a.island === HOME)) {
  const { a, b } = linkEnds(bridge);
  const angle = Math.atan2(a.z, a.x);
  assert(Math.abs(manorGrassOutline(angle) - Math.hypot(a.x, a.z)) < .45);
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
  for (let row = 0; row < 8; row++) {
    const t = (row + .5) / 8;
    for (const side of [-.32, 0, .32]) {
      const point = new Vector3(a.x + dx * t - dz / length * side, 4, a.z + dz * t + dx / length * side);
      const hit = new Raycaster(point, straightDown).intersectObject(grassCap)[0];
      assert(!hit || linkDeckY(bridge, t) + .1 > hit.point.y + .025, `${bridge.id} board ${row + 1} clears the actual rim`);
    }
  }
}
grassCap.geometry.dispose();
grassCap.material.dispose();
const sample = manorPathSegments(route).find(s => Math.hypot(s.a.x, s.a.z) > 7)!;
const occupied = structuredClone(route);
occupied.decor.push({ id: 'path-test', kind: 'bench', x: sample.a.x, z: sample.a.z, by: 'a', at: now, rot: 0 });
assert(manorPathSegments(occupied).every(seg => Math.hypot(sample.a.x - seg.a.x, sample.a.z - seg.a.z) > .85));
assert.equal(occupied.decor.at(-1)?.x, sample.a.x);
manorBoardwalk().traverse(node => {
  if (!('geometry' in node)) return;
  const p = (node.geometry as import('three').BufferGeometry).getAttribute('position');
  for (let i = 0; i < p.count; i++) assert.ok(inPond(pondCenter(3).x + p.getX(i), pondCenter(3).z + p.getZ(i), 3, .35));
});
for (const [aspect, fov] of [[1280 / 900, 32], [1672 / 941, 32]]) {
  for (const overview of [true, false]) {
    const islands = shownIslands(route);
    const { target, offset } = manorLv3Frame(islands, aspect, fov, overview);
    const camera = new PerspectiveCamera(fov, aspect, .5, 900);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const point of manorFramePoints(islands.filter(i => overview ? i.region === 'manor' : i.id === HOME))) {
      const { x, y } = new Vector3().copy(point).project(camera);
      assert.ok(Math.abs(x) < .901 && Math.abs(y) < .841);
    }
  }
}
const models: Record<Exclude<ManorModelSlot, 'manor-observatory'>, string> = {
  'home-cottage-lv3': 'cottage-lv3', 'home-pond-lv3': 'pond-lv3', 'home-boardwalk-lv3': 'pond-boardwalk',
  'home-pond-boat': 'pond-boat', 'manor-fountain': 'fountain', 'manor-woodshop': 'woodshop',
};
for (const [slot, file] of Object.entries(models)) {
  for (const low of [false, true]) {
    const path = manorModelPath(slot as ManorModelSlot, low);
    assert.equal(path, `models/manor/${file}${low ? '.lod' : ''}.glb`);
    assert.ok(existsSync(new URL(`../public/${path}`, import.meta.url)));
  }
}
// The observatory's only model serves both detail levels.
for (const low of [false, true]) assert.equal(manorModelPath('manor-observatory', low), 'models/manor/observatory.glb');
assert.ok(existsSync(new URL('../public/models/manor/observatory.glb', import.meta.url)));

// Read the actual GLBs through the scene loader and simulate an isolated download failure.
const loadAsync = GLTFLoader.prototype.loadAsync;
const downloads: Promise<GLTF>[] = [];
const failed = new Set(['./models/manor/pond-boardwalk.lod.glb', './models/manor/cottage-lv3.glb']);
GLTFLoader.prototype.loadAsync = function (url) {
  const load = async () => {
    if (failed.has(url)) throw new Error('Simulated missing model');
    const contents = readFileSync(new URL(`../public/${url}`, import.meta.url));
    const model = await this.parseAsync(Uint8Array.from(contents).buffer, '');
    model.scene.userData.modelUrl = url;
    return model;
  };
  const downloaded = load();
  downloads.push(downloaded);
  return downloaded;
};
try {
  const cottageScene = new CottageHome(GLOW_MAT);
  cottageScene.setExteriorLevel(3);
  await cottageScene.ensureShell();
  assert.equal(cottageScene.group.getObjectByName('cottage_shell')?.userData.modelUrl, './models/manor/cottage-lv2.glb');
  cottageScene.setExteriorLevel(3, true);
  await cottageScene.ensureShell();
  assert.equal(cottageScene.group.getObjectByName('cottage_shell')?.userData.modelUrl, './models/manor/cottage-lv3.lod.glb');
  const compactHouse = new Box3().setFromObject(cottageScene.group.getObjectByName('cottage_shell')!);
  const originalDoor = cottageScene.porch!.door.clone();
  const [x, z] = cottagePoint(-2.8, 0);
  assert.ok(cottageCanWiden({ decor: [{ x, z, island: 'farm' }] }));
  assert.ok(!cottageCanWiden({ decor: [{ x, z, island: HOME }] }));
  cottageScene.setExteriorLevel(3, true, true);
  await cottageScene.ensureShell();
  const wideHouse = new Box3().setFromObject(cottageScene.group.getObjectByName('cottage_shell')!);
  assert.ok(wideHouse.min.x < compactHouse.min.x - .8);
  assert.ok(Math.abs(wideHouse.max.x - compactHouse.max.x) < .01);
  assert.deepEqual(cottageScene.porch!.door, originalDoor);
  assert.ok(cottageScene.exteriorPoint(originalDoor.x, originalDoor.y, originalDoor.z).distanceTo(originalDoor) < 1e-8);


  const pond = new Pond();
  pond.setLevel(3, true);
  const amenities = new ManorAmenities();
  const preview = structuredClone(ready);
  runTestCheat(preview, { kind: 'homeStage', state: 'lv3amenities' }, now);
  amenities.sync(preview, true);
  amenities.toggleFountain();
  await Promise.allSettled(downloads);
  await new Promise<void>(resolve => setImmediate(resolve));

  assert.ok(pond.group.getObjectByName('home-pond-lv3')?.children.length, 'the shore and waterfall share the live basin profile');
  const boat = pond.group.getObjectByName('home-pond-boat')!;
  assert.ok(inPond(pondCenter(3).x + boat.position.x, pondCenter(3).z + boat.position.z, 3));
  assert.equal(boat.children[0].userData.modelUrl, './models/manor/pond-boat.lod.glb');
  const boardwalk = pond.group.getObjectByName('home-boardwalk-lv3')!;
  assert.ok(boardwalk.children.some(node => node instanceof Mesh), 'the curved deck is present at low detail');
  assert.equal(boardwalk.children[0].userData.modelUrl, undefined);
  for (const kind of ['fountain', 'woodshop']) {
    const anchor = amenities.group.getObjectByName(`manor-${kind}`)!;
    assert.equal(anchor.children[0].userData.modelUrl, `./models/manor/${kind}.lod.glb`);
  }
  assert.equal(amenities.group.getObjectByName('manor-observatory')?.children[0].userData.modelUrl, './models/manor/observatory.glb');
  const fountain = amenities.group.getObjectByName('manor-fountain')!.parent!;
  const waters = fountain.children.filter(o => o.name === 'fountain-water');
  assert.equal(waters.length, 4);
  assert.ok(waters.every(water => !water.visible));
  const lights = ['fountain', 'woodshop'].map(kind => amenities.group.getObjectByName(`manor-${kind}`)!.parent!.getObjectByName('amenity-light') as PointLight);
  amenities.setNight(true);
  assert.ok(lights.every(light => light.intensity > 0));
  amenities.setNight(false);
  assert.ok(lights.every(light => light.intensity === 0));

  pond.setLevel(3);
  await Promise.allSettled(downloads);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.ok(pond.group.getObjectByName('home-boardwalk-lv3')?.children.length);
  assert.equal(pond.group.getObjectByName('home-pond-boat')?.children[0].userData.modelUrl, './models/manor/pond-boat.glb');
} finally {
  GLTFLoader.prototype.loadAsync = loadAsync;
}
console.log('Lv3: release gate, asynchronous construction, durable milestones, legacy terrain, model paths and framing passed');

{
  const manor = make();manor.test = true;
  runTestCheat(manor, { kind: 'homeStage', state: 'complete' }, now);
  const live = new ManorCelebration();
  live.observe(manor, now, 0);
  runTestCheat(manor, { kind: 'homeStage', state: 'lv3land' }, now + HOUR);
  live.observe(manor, now + HOUR, 1000);
  assert.equal(live.active(1000), false, 'the final land is only the first phase of Lv3');
  runTestCheat(manor, { kind: 'homeStage', state: 'lv3complete' }, now + 2 * HOUR);
  manor.expansion.built.push({ project: 'runway_3', at: now + 2 * HOUR + 1, by: [], names: [] });
  live.observe(manor, now + 2 * HOUR + 1, 2000);
  assert.equal(live.active(2000), true, 'the landscape completion is found even after an unrelated project');
  live.pause();
  assert.equal(live.active(2001), false, 'leaving during the celebration stops playback');
}
