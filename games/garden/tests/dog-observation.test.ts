import assert from 'node:assert/strict';
import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Scene, Sprite, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DogObservation } from '../src/scene/dog-observation';
import { Dog } from '../src/scene/dog';
import { DOG_MODEL_SCALE } from '../src/scene/dog-motion';
import { safeDogCamera } from '../src/scene/dog-camera-safety';
import { newGarden, petGround, petWalkable } from '../src/sim';
import { defaultIslands, ISLAND_DESIGN, FARM, linksFor, linkEnds, linkDeckY, insideIsland } from '../src/islands';

// Real OrbitControls with a minimal DOM event surface, no renderer required.
const root = Object.assign(new EventTarget(), { pointerLockElement: null });
const element = Object.assign(new EventTarget(), { style: {}, getRootNode: () => root,
  clientWidth: 1200, clientHeight: 800, ownerDocument: root });
const camera = new PerspectiveCamera(32, 1.5, .5, 900);
camera.position.set(12, 8, 17);
const controls = new OrbitControls(camera, element as unknown as HTMLElement);
controls.target.set(.6, .4, .8); controls.cursor.set(.6, .2, .8); controls.update();
controls.autoRotate = false;
const pose = camera.position.clone(), target = controls.target.clone();
const observation = new DogObservation(camera, controls);
observation.enter(new Vector3(4, 0, 3), 0, false);
assert(observation.active && !controls.enablePan && !controls.zoomToCursor);
const before = camera.position.clone();
observation.update(new Vector3(5, -.3, 3), (_, p) => p);
assert(camera.position.distanceTo(before.clone().add(new Vector3(1, -.3, 0))) < 1e-8);
observation.orbit(1);
observation.exit(); controls.update();
assert(camera.position.distanceTo(pose) < 1e-8, 'restore original camera after orbit and follow');
assert(controls.target.distanceTo(target) < 1e-8);
assert.equal(camera.near, .5); assert.equal(camera.fov, 32);
assert(controls.enablePan && controls.zoomToCursor === false);
observation.enter(new Vector3(4, 0, 3), 0, false);
observation.update(new Vector3(4, 0, 3), () => null);
assert(!observation.active, 'no safe position restores the normal view');
assert(camera.position.distanceTo(pose) < 1e-8);
observation.enter(new Vector3(4, 0, 3), 0, true);
const still = camera.position.clone();
observation.update(new Vector3(4.5, 0, 3), (_, p) => p);
assert(camera.position.equals(still), 'reduced motion keeps a stationary camera');
observation.update(new Vector3(6, 0, 3), (_, p) => p);
assert(!observation.active, 'reduced motion returns when the dog walks away');
observation.enter(new Vector3(4, 0, 3), 0, false);
observation.update(new Vector3(4, 0, 3), (_, p) => p, 90);
assert(!observation.active, 'a short observation session returns without a countdown');
controls.autoRotate = true;
observation.enter(new Vector3(4, 0, 3), 0, false);
observation.exit();
assert(controls.autoRotate, 'restore the prior spin preference');
assert(camera.position.distanceTo(pose) < 1e-8, 'restoration does not add an extra auto-rotation step');
controls.autoRotate = false; controls.enableDamping = true;
(controls as unknown as { _sphericalDelta: { theta: number } })._sphericalDelta.theta = .1;
observation.enter(new Vector3(4, 0, 3), 0, false);
observation.exit(); controls.update();
assert(camera.position.distanceTo(pose) < 1e-8, 'pending damping cannot move the saved outdoor pose');
controls.dispose();

// Exercise the actual scene solver (including the sprite regression found in browser review).
{
  const scene = new Scene(), dog = new Object3D(), props = new Object3D(), sea = new Object3D();
  const garden = newGarden('镜头', { id: 'a', nick: '甲' }, Date.UTC(2026, 9, 16));
  const target = new Vector3(4.5, .65, 3.8), desired = new Vector3(4.5, 1.3, 1.2);
  scene.add(dog, props, sea, new Sprite());
  assert(safeDogCamera(scene, dog, props, sea, garden, target, desired)?.equals(desired), 'sprites never invoke the picking raycaster');
  const wall = new Mesh(new BoxGeometry(1, 3, .4), new MeshBasicMaterial());
  wall.position.set(4.5, 1.5, 2.5); scene.add(wall);
  const raised = safeDogCamera(scene, dog, props, sea, garden, target, desired);
  assert(raised && !raised.equals(desired), 'real solid occlusion finds a clear camera angle');
  wall.visible = false;
  assert(safeDogCamera(scene, dog, props, sea, garden, target, desired)?.equals(desired), 'hidden meshes do not occlude');
  const edge = safeDogCamera(scene, dog, props, sea, garden, target, new Vector3(80, -20, 50));
  assert(edge && petWalkable(garden, edge.x, edge.z) && edge.y > 0, 'out-of-bounds orbit falls back to safe ground');
  garden.decor.push({ id: 'blocked', kind: 'swing', x: target.x, z: target.z, rot: 0, at: 0, by: 'a' });
  assert.equal(safeDogCamera(scene, dog, props, sea, garden, target, target.clone()), null, 'no safe footprint exits the observation');
}

// Exercise actual walking, a forced successful random attempt, cooldown, and
// continued passage on both current bridge configurations. No save fields change.
for (const expanded of [false, true]) {
  const garden = newGarden('桥', { id: 'a', nick: '甲' }, Date.UTC(2026, 9, 16));
  garden.islands = defaultIslands();
  if (expanded) garden.islands.push({ ...ISLAND_DESIGN[FARM], level: 1 });
  for (const bridge of linksFor(garden.islands, 'bridge')) {
    const dog = new Dog(); dog.setGarden(garden); dog.visible = true;
    const internals = dog as unknown as { mode: string; target: Vector3; path: Vector3[]; timer: number; bridgeCooldown: number; r: () => number; animation: unknown };
    const { a, b } = linkEnds(bridge);
    dog.position.set((a.x + b.x) / 2, linkDeckY(bridge, .5) + .1, (a.z + b.z) / 2);
    internals.mode = 'walk'; internals.target = new Vector3(b.x, 0, b.z);
    internals.path = [internals.target.clone()]; internals.timer = 30; internals.bridgeCooldown = 0; internals.r = () => 0;
    const lookTarget = dog.position.clone().add(new Vector3(0, .65, 0));
    const bridgeCamera = safeDogCamera(new Scene(), dog.group, dog.props, new Object3D(), garden, lookTarget,
      lookTarget.clone().add(new Vector3(20, .6, 10)));
    assert(bridgeCamera && bridgeCamera.y - lookTarget.y < 1.5, 'off-deck orbit reframes along the existing bridge at a low angle');
    const saved = JSON.stringify(garden), start = dog.position.clone();
    dog.update(.05, 0);
    assert.equal(dog.sniffingBridge, bridge.id);
    for (let i = 1; i < 50; i++) dog.update(.05, i * .05);
    assert(dog.position.equals(start), 'sniff does not push the dog sideways into the railing');
    for (let i = 50; i < 180; i++) {
      dog.update(.05, i * .05);
      assert(petWalkable(garden, dog.position.x, dog.position.z), 'continued route stays on the bridge');
      if (dog.position.distanceTo(new Vector3(b.x, petGround(b.x, b.z, garden.islands), b.z)) < .2) break;
    }
    assert(dog.position.distanceTo(start) > .3, 'dog resumes crossing after a bounded pause');
    assert.equal(JSON.stringify(garden), saved, 'visual sniff cannot persist a story fact');
    assert(internals.bridgeCooldown > 0, 'cooldown prevents repeated pauses in the same crossing');
  }
}
// Use the real path planner and movement across the farm landing with its stones intact.
{
  const garden = newGarden('桥', { id: 'a', nick: '甲' }, Date.UTC(2026, 9, 16));
  const farm = { ...ISLAND_DESIGN[FARM], level: 1 };
  garden.islands.push(farm);
  const bridge = linksFor(garden.islands, 'bridge').find(link => link.b.island === FARM)!;
  const { a, b } = linkEnds(bridge);
  const start = new Vector3(a.x * .90, 0, a.z * .90);
  const destination = new Vector3(b.x + .9, 0, b.z - .2);
  const dog = new Dog();
  const internals = dog as unknown as {
    modelRequested: boolean; goTo(target: Vector3): void; path: Vector3[];
    mode: string; timer: number; heading: number;
  };
  internals.modelRequested = true;
  dog.setGarden(garden);
  for (const age of [0, .5, 1]) {
    dog.setState({ age, visible: true, hungry: false, night: false, waiting: false, mopey: false });
    assert.equal(dog.group.scale.x, 1.8 * .9 * (.55 + .45 * age));
  }
  assert.equal(DOG_MODEL_SCALE, 1.62);
  assert(!garden.cleared.includes('farm-stone:11'));
  for (const [from, to] of [[start, destination], [destination, start]]) {
    dog.position.copy(from);
    internals.heading = Math.atan2(to.x - from.x, to.z - from.z);
    internals.mode = 'walk'; internals.timer = 30;
    internals.goTo(to);
    assert(internals.path.length, 'plan crosses the intact farm landing in either direction');
    for (let i = 0; i < 240 && internals.path.length; i++) dog.update(.05, i * .05);
    assert(Math.hypot(dog.position.x - to.x, dog.position.z - to.z) < .15);
    assert.equal(insideIsland(farm, dog.position.x, dog.position.z), to === destination);
  }
}
console.log('dog observation: restoration, orbit, reduced motion, both bridge layouts and bounded sniff passed');
