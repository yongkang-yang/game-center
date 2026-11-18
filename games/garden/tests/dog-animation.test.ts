import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Box3, Euler, Mesh, Object3D, Scene, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DogAnimation } from '../src/scene/dog-animation';
import { Dog } from '../src/scene/dog';
import { DOG_MODEL_SCALE, DogSpring, dogArrived, dogGaitClip, dogGaitRate, dogIdleDuration, dogIdleMode, dogLookAngles, dogTravelSpeed, dogTurn } from '../src/scene/dog-motion';
import { HOUR, petAge } from '../src/sim';

const dir = new URL('../public/models/dog/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
const required = ['idle','walk','run','sit','sit_idle','sleep','happy','bark','sniff','eat','sad','carry','carry_run','pet','shake','roll_over'];
const warnings: string[] = [];
const originalWarn = console.warn;
console.warn = (...args) => warnings.push(args.join(' '));

const near = (a: number, b: number, tolerance = 1e-5) => assert(Math.abs(a - b) < tolerance, `${a} should be near ${b}`);
{
  const dt = 1 / 60;
  near(dogTravelSpeed(0, .9, 2, 0, dt), 3.4 * dt);
  near(dogTravelSpeed(.9, .9, 2, Math.PI, dt), .9 - 5.5 * dt);
  assert.equal(dogTravelSpeed(0, 2.6, 2, Math.PI, dt), 0);
  assert(dogTravelSpeed(.3, .9, .08, 0, dt) < .3, 'slow down before the arrival radius');
  assert(dogTravelSpeed(0, .9, .06, 0, dt, false) > 0, 'an intermediate waypoint remains traversable inside the final arrival radius');
  assert(dogArrived(.074)); assert(!dogArrived(.076));
  near(dogTurn(Math.PI - .03, -Math.PI + .25, dt), Math.PI + .05);
  assert.equal(dogGaitClip(false, true, false, 1.2, 1), 'walk');
  assert.equal(dogGaitClip(false, true, true, 1.2, 1), 'run');
  assert.equal(dogGaitClip(true, true, true, .9, 1), 'carry');
  assert.equal(dogGaitClip(true, true, false, 1, .55), 'carry_run');
  near(dogGaitRate('walk', .42 * DOG_MODEL_SCALE, 1), 1);
  near(dogGaitRate('carry', .42 * DOG_MODEL_SCALE * .55, .55), 1);
  near(dogGaitRate('run', 1.5 * DOG_MODEL_SCALE, 1), 1);
  near(dogGaitRate('carry_run', 0, 1), 0);
  near(dogGaitRate('walk', -.42 * DOG_MODEL_SCALE, 1), -1);

  const angles = new Vector2();
  assert.equal(dogLookAngles(4, -6, 1, 0, angles), angles);
  assert.deepEqual(angles.toArray(), [.52, .32]);
  assert.deepEqual(dogLookAngles(-4, 6, 1, 0, angles).toArray(), [-.52, -.24]);
  near(dogLookAngles(0, 0, -2, Math.PI, angles).x, 0);

  const idleModes = [0, .52, .70, .84, .88, .93].map(dogIdleMode);
  assert.deepEqual(idleModes, ['walk', 'sit', 'sniff', 'shake', 'rest', 'idle']);
  assert.deepEqual(idleModes.map(mode => dogIdleDuration(mode, 0)), [15, 4, 2, 1.5, 7, 3]);
  assert.deepEqual(idleModes.map(mode => dogIdleDuration(mode, .5)), [15, 6.5, 3, 1.5, 10.5, 5]);

  const oneStep = new DogSpring(), manySteps = new DogSpring();
  near(oneStep.update(1, 8, .5), .9084218);
  for (let i = 0; i < 30; i++) manySteps.update(1, 8, dt);
  near(oneStep.value, manySteps.value);
  assert(oneStep.update(0, 8, .5) > 0, 'the spring settles without bouncing past neutral');
  oneStep.reset(); assert.equal(oneStep.value, 0);
}

{
  const bytes = await readFile(new URL('golden.glb', dir));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const root = gltf.scene.getObjectByName('golden')!;
  assert(root); assert.deepEqual(root.position.toArray(), [0,0,0]); assert.deepEqual(root.scale.toArray(), [1,1,1]);
  assert(gltf.scene.getObjectByName('golden_carry_socket'));
  const skinned = gltf.scene.getObjectByProperty('isSkinnedMesh', true) as Mesh;
  assert(!skinned.morphTargetInfluences?.length);
  assert.deepEqual(gltf.animations.map((c) => c.name).sort(), manifest.model.animations.toSorted());
  for (const name of required) assert(gltf.animations.find((c) => c.name === name), name);
  for (const clip of gltf.animations) {
    assert(Math.abs(clip.duration - manifest.clips[clip.name].duration) < .001);
    assert(clip.tracks.every((t) => !t.name.startsWith('golden.')), 'root must not move');
    for (const track of clip.tracks) {
      assert([...track.values].every(Number.isFinite));
      if (manifest.clips[clip.name].loop) {
        const width = track.getValueSize();
        for (let i=0; i<width; i++) assert(Math.abs(track.values[i]-track.values[track.values.length-width+i])<1e-6, `${clip.name}: loop seam`);
      }
      if (track.name.endsWith('.quaternion')) for (let i=0;i<track.values.length;i+=4) assert(Math.abs(Math.hypot(...track.values.slice(i,i+4))-1)<1e-5);
    }
    const model = clone(gltf.scene), mixer = new AnimationMixer(model);
    mixer.clipAction(clip).play();
    for (const u of [0,.25,.5,.75,.999]) {
      mixer.setTime(clip.duration*u); model.updateMatrixWorld(true);
      const box = new Box3().setFromObject(model,true);
      assert(box.min.y>-.006, `${clip.name}: ground penetration ${box.min.y}`);
    }
    mixer.stopAllAction(); mixer.uncacheRoot(model);
  }
  const animation = new DogAnimation(clone(gltf.scene),gltf);
  {
    const bounds = new Box3();
    const transitions = [
      ['idle', 'sleep'], ['sleep', 'walk'], ['walk', 'sleep'], ['sit_idle', 'sleep'],
      ['sleep', 'pet'], ['sit_idle', 'walk'], ['walk', 'sad'], ['sad', 'walk'],
    ] as const;
    for (const [from, to] of transitions) {
      for (const phase of [0, .25, .5, .75]) {
        const duration = gltf.animations.find(clip => clip.name === from)!.duration;
        animation.seek(from, duration * phase);
        animation.play(to, to === 'pet');
        for (let frame = 0; frame < 30; frame++) {
          animation.update(1 / 60, to === 'walk' ? .9 : 0);
          animation.group.updateMatrixWorld(true);
          bounds.setFromObject(animation.group, true);
          assert(bounds.min.y > -.006, `${from} to ${to} sinks into the grass at phase ${phase}, frame ${frame}: ${bounds.min.y}`);
        }
      }
    }
    animation.seek('idle', 0);
    animation.play('sleep');
    animation.update(.24, 0, 1, null, 0, false, .13 / DOG_MODEL_SCALE);
    near(animation.group.position.y, .078 + .13 / DOG_MODEL_SCALE / 2);
    animation.update(.24);
    near(animation.group.position.y, .13 / DOG_MODEL_SCALE);
    animation.play('idle');
    animation.update(.48);
    near(animation.group.position.y, 0);
    animation.seek('idle', 0);
  }
  animation.play('sit',true); animation.update(1.01); assert(animation.finished);
  const body = animation.group.getObjectByName('golden_body')!;
  const seated = body.position.clone(); animation.play('sit_idle'); animation.update(.2);
  assert(body.position.distanceTo(seated)<.015, 'seated idle must not pop');
  animation.play('walk'); animation.update(.3); animation.play('pet',true); animation.update(.2); animation.play('walk'); animation.update(.2);
  assert.equal(animation.clip,'walk');
  {
    const dt = 1 / 60;
    const getAction = (name: string) => animation.mixer.existingAction(gltf.animations.find(clip => clip.name === name)!)!;
    animation.seek('walk', .5);
    const walk = getAction('walk'), run = getAction('run'), pet = getAction('pet');
    animation.play('run');
    near(walk.time / walk.getClip().duration, run.time / run.getClip().duration);
    animation.update(.14, 1.6);
    near(walk.getEffectiveWeight(), .5); near(run.getEffectiveWeight(), .5);
    animation.play('pet', true); animation.update(0);
    near(walk.getEffectiveWeight(), .5); near(run.getEffectiveWeight(), .5); near(pet.getEffectiveWeight(), 0);
    animation.update(.14);
    near(walk.getEffectiveWeight(), .25); near(run.getEffectiveWeight(), .25); near(pet.getEffectiveWeight(), .5);
    animation.update(.15); assert(!walk.isScheduled()); assert(!run.isScheduled()); near(pet.getEffectiveWeight(), 1);

    const head = animation.group.getObjectByName('golden_head')!;
    const tail = animation.group.getObjectByName('golden_tail')!;
    const ear = animation.group.getObjectByName('golden_earL')!;
    const base = new DogAnimation(clone(gltf.scene), gltf);
    animation.seek('idle', 0);
    const look = dogLookAngles(4, -1, 2, 0, new Vector2()), euler = new Euler();
    for (let i = 0; i < 60; i++) animation.update(dt, 0, 1, look, 1);
    assert(euler.setFromQuaternion(head.quaternion, 'YXZ').y > .4);
    base.seek('idle', getAction('idle').time);
    const baseBody = base.group.getObjectByName(body.name)!;
    assert(body.position.y > baseBody.position.y + .003, 'resting dog breathes above the keyed body height');
    for (let i = 0; i < 120; i++) animation.update(dt, 0, 1, null, .1);
    assert(Math.abs(euler.setFromQuaternion(head.quaternion, 'YXZ').y) < .23, 'gaze eases back to the keyed idle');
    const idle = getAction('idle');
    const idleTime = idle.time;
    animation.update(dt, 0, 1, look, 1, true);
    near(idle.time, idleTime);
    base.seek('idle', idleTime);
    near(body.position.y, baseBody.position.y);
    const reducedHead = head.quaternion.clone(), reducedTail = tail.quaternion.clone();
    for (let i = 0; i < 40; i++) animation.update(dt, 0, 1, look, 1, true);
    near(reducedHead.angleTo(head.quaternion), 0);
    near(reducedTail.angleTo(tail.quaternion), 0);

    animation.seek('run', 0);
    base.seek('run', 0);
    for (let i = 0; i < 10; i++) {
      animation.update(dt, 2.6, 1, null, 1);
      base.update(dt, 2.6, 1, null, 1, true);
    }
    const baseEar = base.group.getObjectByName(ear.name)!;
    const baseTail = base.group.getObjectByName(tail.name)!;
    assert(ear.quaternion.angleTo(baseEar.quaternion) > .01, 'spring adds a delayed ear offset while running');
    assert(tail.quaternion.angleTo(baseTail.quaternion) > .015, 'an excited tail adds to its keyed pose');
    near(run.time, 10 * dt * dogGaitRate('run', 2.6, 1));
    base.dispose();
  }
  {
    const dog = new Dog();
    const state = dog as unknown as { animation: DogAnimation; modelRequested: boolean; mode: string; timer: number; body: Object3D; ball: Mesh };
    state.animation = animation; state.modelRequested = true; state.body.visible = false;
    dog.group.add(animation.group); const scene = new Scene(); dog.addTo(scene);
    const now = Date.UTC(2026, 10, 18), pet = { name: 'Golden', bornAt: now, fedUntil: now + HOUR, affection: 10, by: 'a', petted: {}, played: {} };
    for (const [day, stage, size] of [[0, 0, .55], [7, 1, .775], [14, 2, 1]]) {
      const age = petAge(pet, now + day * 24 * HOUR);
      assert.equal(age.stage, stage);
      dog.setState({ visible: true, age: age.t, hungry: false, night: false, waiting: false, mopey: false });
      near(dog.group.scale.x, size * DOG_MODEL_SCALE);
    }
    let time = 0;
    const advance = (seconds:number) => {for(let i=0;i<Math.ceil(seconds*60);i++){time+=1/60;dog.update(1/60,time);}};
    dog.position.set(1.4, 0, 5.3);
    dog.group.rotation.y = Math.PI / 2;
    Object.assign(state, { heading: Math.PI / 2, facing: Math.PI / 2 });
    state.mode='sit';state.timer=5;advance(1.4);assert.equal(animation.clip,'sit_idle');
    dog.pointAt(3.4, 0, 5.3);
    advance(1.5);
    const seatedHead = animation.group.getObjectByName('golden_head')!;
    const forward = seatedHead.getWorldDirection(new Vector3());
    assert(forward.x > .93 && Math.abs(forward.z) < .07, 'the seated dog looks ahead in its own facing direction');
    assert(forward.y < -.20, 'the seated dog lowers its head toward the grass in front');
    dog.clearPointer();
    state.mode='rest';state.timer=8;advance(1);assert.equal(animation.clip,'sleep');
    near(animation.group.position.y, 0);
    dog.pet();advance(.3);assert.equal(animation.clip,'pet');
    dog.rollOver();advance(.3);assert.equal(animation.clip,'roll_over');
    state.mode='idle';state.timer=5;dog.shake();advance(.2);assert.equal(animation.clip,'shake');
    dog.reducedMotion = true;
    state.mode = 'idle'; dog.shake(); advance(.2); assert.equal(animation.clip, 'idle');
    dog.reducedMotion = false;
    dog.feed();
    for(let i=0;i<1800&&animation.clip!=='eat';i++)advance(1/60);
    assert.equal(animation.clip,'eat','dog must reach the bowl from its spawn');
    advance(4.1);assert.equal(animation.clip,'happy');
    // Fetch in open grass, including attachment, return and detach.
    dog.position.set(1.4,0,5.3);
    dog.throwBall(new Vector3(2.5,0,5.3));
    let carrying=false;
    for(let i=0;i<1200;i++) {
      advance(1/60);
      if(animation.clip==='carry_run'){carrying=true;assert.equal(state.ball.parent,animation.socket);}
      if(carrying&&state.mode==='happy')break;
    }
    assert(carrying,'fetch must use carry_run');assert.equal(state.ball.parent,scene,'returned ball must detach');
  }
  animation.dispose();
}
console.warn=originalWarn;assert.deepEqual(warnings,[],'all animation tracks must bind');
console.log('golden retriever: one model for all ages, clips, seams, grounding, transitions, feeding and fetch passed');
