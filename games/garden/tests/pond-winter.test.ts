// The winter pond: the water stands lower inside the same bank, and everything that floats or swims goes down with it.
import assert from 'node:assert/strict';
import { Box3, Group, Mesh, Vector3, type BufferGeometry } from 'three';
import { questObjectModel } from '../src/scene/decor-quest';
import { inPond, pondCenter, pondPoint, type PondShape } from '../src/home-expansion';
import { setPlantingSeason } from '../src/scene/planting';
import { Pond } from '../src/scene/pond';

const water = (pond: Pond) => pond.group.getObjectByName('pond-water') as Mesh<BufferGeometry>;
const reach = (pond: Pond) => { const p = water(pond).geometry.getAttribute('position'); let far = 0; for (let i = 0; i < p.count; i++) far += Math.hypot(p.getX(i), p.getZ(i)); return far / p.count; };
for (const [level, shape] of [[1, 1], [2, 'legacy'], [2, 2], [3, 3]] as [number, PondShape][]) {
  setPlantingSeason('summer'); const summer = new Pond(level, false, shape);
  setPlantingSeason('winter'); const winter = new Pond(level, false, shape), label = `level ${level}, shape ${shape}`;
  assert.ok(winter.surface < summer.surface - .3, `${label}: the water is lower`);
  assert.ok(reach(winter) < reach(summer) * .95, `${label}: and leaves a margin of mud`);
  assert.ok(winter.group.getObjectByName('pond-mist') && !summer.group.getObjectByName('pond-mist'), `${label}: mist belongs to winter`);
  const p = water(winter).geometry.getAttribute('position'), c = pondCenter(shape);
  for (let i = 0; i < p.count; i++) { assert.ok(Number.isFinite(p.getX(i) + p.getZ(i)), `${label}: finite`); assert.ok(inPond(c.x + p.getX(i), c.z + p.getZ(i), shape, .02), `${label}: water stays inside the bank`); }
  for (const pond of [summer, winter]) {
    pond.setFish(['kohaku', 'ogon', 'sanke'].map((kind, i) => ({ id: `f${i}`, kind: kind as 'ogon', at: 0 })), 20 * 864e5);
    for (let i = 0; i < 1200; i++) pond.update(1 / 30);
    const fish = pond.group.children.filter(o => o.userData.pond && o instanceof Mesh && o.renderOrder > 1.1 && o.renderOrder < 1.3 && o.position.lengthSq() > 0);
    assert.equal(fish.length, 3, `${label}: three fish`);
    for (const f of fish) assert.ok(new Box3().setFromObject(f, true).max.y - pond.group.position.y < pond.surface + .01, `${label}: fish stay under the water`);
  }
}
// What drifts on the pond stays on the narrower winter water, and is drawn after the basin, which paints over everything drawn before it.
const BASIN = 1.15;
for (const season of ['summer', 'winter'] as const) for (const [level, shape] of [[1, 1], [2, 'legacy'], [2, 2], [3, 3]] as [number, PondShape][]) {
  setPlantingSeason(season);
  const pond = new Pond(level, false, shape), label = `${season}, level ${level}, shape ${shape}`, at = new Vector3();
  const p = water(pond).geometry.getAttribute('position'), rim: [number, number][] = [];
  for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getZ(i)); if (q > .5) rim.push([Math.atan2(p.getZ(i), p.getX(i)), q]); }
  // the waterline in a direction: the farthest water within a few degrees of it
  const edge = (x: number, z: number) => { const a = Math.atan2(z, x); return Math.max(...rim.filter(([b]) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < .1).map(([, q]) => q)); };
  const onWater = (x: number, z: number, what: string) => assert.ok(Math.hypot(x, z) <= edge(x, z) + .01, `${label}: ${what} is on the water`);
  const internals = pond as unknown as { algae: Group; ripples: { m: Mesh }[] };
  pond.setState(false, false, true);
  assert.equal(internals.algae.children.length, 9);
  for (const pad of internals.algae.children as Mesh[]) {
    assert.ok(pad.renderOrder > BASIN, `${label}: algae is drawn after the basin`);
    pad.geometry.computeBoundingBox(); pad.geometry.boundingBox!.getCenter(at); onWater(at.x, at.z, 'algae');
  }
  const c = pond.group.position, spot = pondPoint(shape, 1.75, -.4), bottle = questObjectModel('drift_bottle', 3);
  pond.float(bottle, c.x + spot.x, c.z + spot.z);
  onWater(bottle.position.x - c.x, bottle.position.z - c.z, 'the bottle');
  assert.ok(Math.abs(bottle.position.y - pond.surface) < .1, `${label}: the bottle floats at the surface`);
  bottle.traverse(o => { if (o instanceof Mesh) assert.ok(o.renderOrder > BASIN, `${label}: the bottle is drawn after the basin`); });
  pond.setRain(400);
  let rings = 0;
  for (let i = 0; i < 300; i++) { pond.update(1 / 30); for (const r of internals.ripples) { rings++; onWater(r.m.position.x, r.m.position.z, 'a rain ring'); } }
  assert.ok(rings > 100, `${label}: rain makes rings`);
}
setPlantingSeason('spring');
console.log('winter pond ok');
