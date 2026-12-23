import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Box3, Euler, Mesh, Object3D, Scene, SkinnedMesh, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DogAnimation, dogPassage } from '../src/scene/dog-animation';
import { Dog } from '../src/scene/dog';
import { DOG_EAR_SWING, DOG_MODEL_SCALE, DogSpring, dogArrived, dogGaitClip, dogGaitRate, dogIdleDuration, dogIdleMode, dogLookAngles, dogTravelSpeed, dogTurn, dogTurnSpeed } from '../src/scene/dog-motion';
import { dogGroundOffset } from '../src/scene/dog-grounding';
import { HOUR, petAge } from '../src/sim';

const dir = new URL('../public/models/dog/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
const required = ['idle','walk','run','sit','sit_idle','sleep','happy','bark','sniff','eat','sad','carry','carry_run','pet','shake','roll_over','stand_up','lie_down','get_up'];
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
  let swing = 0, facing = 0, fastest = 0;
  for (let i = 0; i < 120; i++) { const next = dogTurnSpeed(swing, 2.4 - facing, dt); assert(Math.abs(next - swing) < .6 || Math.abs(2.4 - facing) < .3, 'turns ease in'); swing = next; facing += swing * dt; fastest = Math.max(fastest, swing); assert(facing < 2.4001, 'and never swing past the target'); }
  near(facing, 2.4, .002); assert(fastest > 4 && fastest <= 4.8);
  assert.deepEqual([dogPassage('sit', 'stand'), dogPassage('lie', 'stand'), dogPassage('stand', 'lie'), dogPassage('sit', 'lie'), dogPassage('stand', 'sit'), dogPassage('lie', 'lie')], ['stand_up', 'get_up', 'lie_down', 'stand_up', null, null]);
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
  assert.deepEqual(angles.toArray(), [.46, .30]);
  assert.deepEqual(dogLookAngles(-4, 6, 1, 0, angles).toArray(), [-.46, -.24]);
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

  near(dogGroundOffset(-.05, .4, 0), .053);
  near(dogGroundOffset(.023, 1, 0), -.02);
  near(dogGroundOffset(.023, .5, .06), .05);
  near(dogGroundOffset(.023, 0, 0), 0);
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
    const mesh = animation.group.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;
    const { position, skinIndex, skinWeight, color } = mesh.geometry.attributes;
    const jointIndex = (name: string) => mesh.skeleton.bones.findIndex(bone => bone.name === name);
    const paws = ['FL', 'FR', 'HL', 'HR'].map(leg => {
      const joint = jointIndex('golden_paw' + leg);
      return Array.from({ length: position.count }, (_, i) => i)
        .filter(i => position.getY(i) < .075 && skinIndex.getX(i) === joint);
    });
    const headJoint = jointIndex('golden_head');
    const head = mesh.skeleton.bones[headJoint];
    const jaw = jointIndex('jaw'), ears = ['golden_earL', 'golden_earR'].map(jointIndex);
    assert([jaw, ...ears].every(index => mesh.skeleton.bones[index].parent === head));
    for (const ear of ears) {
      assert(Array.from({ length: position.count }, (_, i) => i).some(i => skinIndex.getX(i) === ear),
        'each ear spring drives weighted ear mesh');
    }
    let tongue = 0;
    for (let i = 0; i < position.count; i++) {
      if (position.getZ(i) < .35 || color.getX(i) < .12 || color.getZ(i) < color.getY(i) * 1.16
        || color.getX(i) < color.getY(i) * 1.3) continue;
      tongue++;
      let attached = 0;
      for (let slot = 0; slot < 4; slot++) {
        const joint = skinIndex.getComponent(i, slot);
        if (joint === headJoint || joint === jaw) {
          attached += skinWeight.getComponent(i, slot);
        }
      }
      assert(attached > .99, 'tongue vertices follow the head and jaw through a look');
    }
    assert(tongue > 100, 'the test samples the visible tongue');

    const point = new Vector3(), angles = new Euler(0, 0, 0, 'YXZ');
    for (const name of ['idle', 'sniff', 'sleep', 'sad'] as const) {
      const clip = gltf.animations.find(clip => clip.name === name)!;
      for (const phase of [0, .125, .25, .5, .75, .875]) {
        animation.seek(name, clip.duration * phase);
        animation.group.updateMatrixWorld(true);
        const maxGap = name === 'idle' || name === 'sniff' ? .009 : .017;
        for (const vertices of paws) {
          const sole = Math.min(...vertices.map(i => mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y));
          assert(sole >= -.003 && sole <= maxGap, `${name} at ${phase}: paw height ${sole}`);
        }
        assert(angles.setFromQuaternion(head.quaternion).x < .59, `${name}: neck flexion stays within the authored range`);
      }
    }

    const indices = mesh.geometry.getIndex()!;
    const restA = new Vector3(), restB = new Vector3(), posedB = new Vector3();
    for (const [name, time] of [['sleep', .5], ['sniff', .5], ['walk', .25]] as const) {
      animation.seek(name, time);
      animation.group.updateMatrixWorld(true);
      for (let triangle = 0; triangle < indices.count; triangle += 3) {
        for (let edge = 0; edge < 3; edge++) {
          const a = indices.getX(triangle + edge), b = indices.getX(triangle + (edge + 1) % 3);
          restA.fromBufferAttribute(position, a);
          restB.fromBufferAttribute(position, b);
          if (restA.y > .33 || restB.y > .33 || restA.z < .09 || restB.z < .09) continue;
          const restLength = restA.distanceTo(restB);
          if (restLength <= .001) continue;
          const length = mesh.getVertexPosition(a, point).distanceTo(mesh.getVertexPosition(b, posedB));
          assert(length < .07 || length < restLength * 10, `${name}: stretched edge in the foreleg feathering`);
        }
      }
    }
  }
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
          if (to !== 'pet') assert(bounds.min.y < .014, `${from} to ${to} loses support at phase ${phase}, frame ${frame}`);
        }
      }
    }
    animation.seek('idle', 0);
    animation.play('sleep');
    animation.update(.24, 0, 1, null, 0, false, .13 / DOG_MODEL_SCALE);
    animation.group.updateMatrixWorld(true);
    near(bounds.setFromObject(animation.group, true).min.y, .003 + .13 / DOG_MODEL_SCALE / 2, .008);
    animation.update(.24);
    animation.group.updateMatrixWorld(true);
    near(bounds.setFromObject(animation.group, true).min.y, .003 + .13 / DOG_MODEL_SCALE, .008);
    animation.play('idle');
    animation.update(.48);
    near(animation.group.position.y, 0, .008);
    const run = gltf.animations.find(clip => clip.name === 'run')!;
    animation.seek('run', run.duration / 4);
    animation.group.updateMatrixWorld(true);
    assert(bounds.setFromObject(animation.group, true).min.y > .012, 'the running suspension phase still leaves the ground');
    animation.seek('idle', 0);
  }
  // Planted paws travel back at exactly the speed the gait is played for, so they do not skate over the grass.
  {
    const mesh = animation.group.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh, at = new Vector3();
    const { position, skinIndex } = mesh.geometry.attributes, bones = mesh.skeleton.bones;
    for (const [name, reference] of [['walk', .42], ['run', 1.5]] as const) {
      const clip = gltf.animations.find(c => c.name === name)!, steps = 40, dt = clip.duration / steps;
      for (const leg of ['FL', 'FR', 'HL', 'HR']) {
        const joint = bones.findIndex(b => b.name === 'golden_paw' + leg);
        const sole = Array.from({ length: position.count }, (_, i) => i).filter(i => position.getY(i) < .012 && skinIndex.getX(i) === joint);
        const track = Array.from({ length: steps }, (_, i) => {
          animation.seek(name, i * dt); animation.group.position.y = 0; animation.group.updateMatrixWorld(true);
          let y = 0, z = 0; for (const v of sole) { mesh.getVertexPosition(v, at).applyMatrix4(mesh.matrixWorld); y += at.y / sole.length; z += at.z / sole.length; }
          return { y, z };
        });
        const planted = track.map((p, i) => ({ ...p, v: (track[(i + 1) % steps].z - track[(i + steps - 1) % steps].z) / (2 * dt) })).filter(p => p.y < .014);
        assert(planted.length >= steps * (name === 'walk' ? .35 : .12), `${name} ${leg}: the paw spends time on the ground (${planted.length}/${steps})`);
        const speed = planted.map(p => -p.v).sort((x, y) => x - y)[planted.length >> 1];
        assert(Math.abs(speed - reference) < reference * .16, `${name} ${leg}: a planted paw moves back at ${speed.toFixed(2)}, the dog travels at ${reference}`);
      }
    }
    // Seated, the hindquarters and all four paws rest on the grass.
    animation.seek('sit_idle', 1); animation.group.updateMatrixWorld(true);
    for (const part of ['rump', 'pawFL', 'pawFR', 'pawHL', 'pawHR']) {
      const joint = bones.findIndex(b => b.name === 'golden_' + part);
      const low = Math.min(...Array.from({ length: position.count }, (_, i) => i).filter(i => skinIndex.getX(i) === joint).map(i => mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld).y));
      assert(low < .025, `sitting: ${part} rests on the ground (${low.toFixed(3)})`);
    }
    animation.seek('idle', 0);
  }
  animation.play('sit',true); animation.update(1.01); assert(animation.finished);
  const body = animation.group.getObjectByName('golden_body')!;
  {
    const bounds = new Box3(), pose = new Euler(0, 0, 0, 'YXZ');
    const paw = animation.group.getObjectByName('golden_pawFL')!;
    const sleepAt = (time: number, reduced = false) => {
      animation.seek('sleep', time);
      animation.update(0, 0, 1, null, 0, reduced);
      animation.group.updateMatrixWorld(true);
      near(bounds.setFromObject(animation.group, true).min.y, .003, .005);
      return pose.setFromQuaternion(body.quaternion).z;
    };
    const restingRoll = sleepAt(0);
    assert(sleepAt(6) < restingRoll - .18, 'the dog settles onto one shoulder');
    sleepAt(9.38, true);
    const stillPaw = paw.quaternion.clone();
    sleepAt(9.38);
    assert(paw.quaternion.angleTo(stillPaw) > .20, 'a brief dream twitch moves the tucked forepaw');
    near(sleepAt(24), restingRoll);

    const runAt = (speed: number, turn: number) => {
      animation.seek('run', 0);
      for (let frame = 0; frame < 60; frame++) {
        animation.update(1 / 60, speed, 1, null, .35, false, undefined, turn);
        animation.group.updateMatrixWorld(true);
        assert(bounds.setFromObject(animation.group, true).min.y > -.006, 'the running variants clear the ground');
      }
      return body.quaternion.clone();
    };
    const straight = runAt(1.9, 0);
    assert(runAt(1.9, 4).angleTo(straight) > .10);
    assert(runAt(1.9, -4).angleTo(straight) > .10);
    animation.seek('idle', 0);
    animation.play('sit', true); animation.update(1.01);
  }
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
    const look = new Vector2(5, 5), euler = new Euler();
    for (let i = 0; i < 60; i++) animation.update(dt, 0, 1, look, 1);
    const aimed = euler.setFromQuaternion(head.quaternion, 'YXZ');
    assert(aimed.y > .36 && aimed.y < .49 && aimed.x > .22 && aimed.x < .34, 'even an excessive target stays in the gaze range');
    base.seek('idle', getAction('idle').time);
    const baseBody = base.group.getObjectByName(body.name)!;
    near(body.position.y, baseBody.position.y);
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
    near(reducedHead.angleTo(head.quaternion), 0, 1e-3); // acos near 1 only resolves to about 1e-3
    near(reducedTail.angleTo(tail.quaternion), 0, 1e-3);

    animation.seek('run', 0);
    base.seek('run', 0);
    let earMotion = 0;
    const baseEar = base.group.getObjectByName(ear.name)!;
    for (let i = 0; i < 40; i++) {
      animation.update(dt, 2.6, 1, null, 1);
      base.update(dt, 2.6, 1, null, 1, true);
      earMotion = Math.max(earMotion, ear.quaternion.angleTo(baseEar.quaternion));
    }
    const baseTail = base.group.getObjectByName(tail.name)!;
    assert(earMotion > .005 && earMotion < DOG_EAR_SWING * 1.03, 'ear spring stays bounded around the keyed pose');
    assert(tail.quaternion.angleTo(baseTail.quaternion) > .015, 'an excited tail adds to its keyed pose');
    near(run.time, (40 * dt * dogGaitRate('run', 2.6, 1)) % run.getClip().duration);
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
    state.mode='rest';state.timer=8;advance(.3);assert.equal(animation.clip,'stand_up','a seated dog gets up before it lies down');
    advance(.6);assert.equal(animation.clip,'lie_down');advance(1.4);assert.equal(animation.clip,'sleep');
    near(animation.group.position.y, 0, .008);
    dog.pet();advance(.3);assert.equal(animation.clip,'get_up','a petted sleeper finds its feet first');
    advance(.8);assert.equal(animation.clip,'pet');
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
