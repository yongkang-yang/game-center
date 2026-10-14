import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Box3, Mesh, Object3D, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DogAnimation } from '../src/scene/dog-animation';
import { Dog } from '../src/scene/dog';

const dir = new URL('../public/models/dog/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
const required = ['idle','walk','run','sit','sit_idle','sleep','happy','bark','sniff','eat','sad','carry','carry_run','pet','shake','roll_over'];
const warnings: string[] = [];
const originalWarn = console.warn;
console.warn = (...args) => warnings.push(args.join(' '));

for (const stage of ['puppy','young','adult']) {
  const bytes = await readFile(new URL(`golden-${stage}.glb`, dir));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const root = gltf.scene.getObjectByName(`golden_${stage}`)!;
  assert(root); assert.deepEqual(root.position.toArray(), [0,0,0]); assert.deepEqual(root.scale.toArray(), [1,1,1]);
  assert(gltf.scene.getObjectByName(`${stage}_carry_socket`));
  assert.deepEqual(gltf.animations.map((c) => c.name).sort(), manifest.stages[stage].animations.toSorted());
  for (const name of required) assert(gltf.animations.find((c) => c.name === name), name);
  for (const clip of gltf.animations) {
    assert(Math.abs(clip.duration - manifest.clips[clip.name].duration) < .001);
    assert(clip.tracks.every((t) => !t.name.startsWith(`golden_${stage}.`)), 'root must not move');
    for (const track of clip.tracks) {
      assert([...track.values].every(Number.isFinite));
      if (manifest.clips[clip.name].loop) {
        const width = track.getValueSize();
        for (let i=0; i<width; i++) assert(Math.abs(track.values[i]-track.values[track.values.length-width+i])<1e-6, `${stage}/${clip.name}: loop seam`);
      }
      if (track.name.endsWith('.quaternion')) for (let i=0;i<track.values.length;i+=4) assert(Math.abs(Math.hypot(...track.values.slice(i,i+4))-1)<1e-5);
    }
    const model = clone(gltf.scene), mixer = new AnimationMixer(model);
    mixer.clipAction(clip).play();
    for (const u of [0,.25,.5,.75,.999]) {
      mixer.setTime(clip.duration*u); model.updateMatrixWorld(true);
      const box = new Box3().setFromObject(model,true);
      assert(box.min.y>-.006, `${stage}/${clip.name}: ground penetration ${box.min.y}`);
    }
    mixer.stopAllAction(); mixer.uncacheRoot(model);
  }
  const animation = new DogAnimation(clone(gltf.scene),gltf);
  animation.play('sit',true); animation.update(1.01); assert(animation.finished);
  const body = animation.group.getObjectByName(`${stage}_body`)!;
  const seated = body.position.clone(); animation.play('sit_idle'); animation.update(.2);
  assert(body.position.distanceTo(seated)<.015, 'seated idle must not pop');
  animation.play('walk'); animation.update(.3); animation.play('pet',true); animation.update(.2); animation.play('walk'); animation.update(.2);
  assert.equal(animation.clip,'walk');
  if (stage==='adult') {
    const dog = new Dog();
    const state = dog as unknown as { animation: DogAnimation; requestedStage: string; mode: string; timer: number; body: Object3D; ball: Mesh };
    state.animation = animation; state.requestedStage = 'adult'; state.body.visible = false;
    dog.group.add(animation.group); const scene = new Scene(); dog.addTo(scene);
    dog.setState({ visible:true, age:1, hungry:false, night:false });
    let time = 0;
    const advance = (seconds:number) => {for(let i=0;i<Math.ceil(seconds*60);i++){time+=1/60;dog.update(1/60,time);}};
    state.mode='sit';state.timer=5;advance(1.4);assert.equal(animation.clip,'sit_idle');
    dog.pet();advance(.3);assert.equal(animation.clip,'pet');
    dog.rollOver();advance(.3);assert.equal(animation.clip,'roll_over');
    state.mode='idle';state.timer=5;dog.shake();advance(.2);assert.equal(animation.clip,'shake');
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
console.log('golden retriever: three ages, clips, seams, grounding, transitions, feeding and fetch passed');
