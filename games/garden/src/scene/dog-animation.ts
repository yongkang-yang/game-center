import { AnimationAction, AnimationMixer, Euler, LoopOnce, LoopRepeat, MathUtils, Object3D, Quaternion, Vector2 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from '../loading';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DogSpring, dogGaitRate, isDogGait } from './dog-motion';

export type DogClip = 'idle' | 'walk' | 'run' | 'sit' | 'sit_idle' | 'sleep' | 'happy' | 'bark'
  | 'sniff' | 'eat' | 'sad' | 'carry' | 'carry_run' | 'pet' | 'shake' | 'roll_over';
let template: Promise<GLTF> | null = null;

/** One golden for every age: puppies are the same dog scaled down (see Dog.setState). */
export function loadDog(): Promise<DogAnimation> {
  if (!template) {
    const pending = template = loadModel(`${import.meta.env.BASE_URL}models/dog/golden.glb`, 'dog');
    void pending.catch(() => { if (template === pending) template = null; });
  }
  return template.then((gltf) => new DogAnimation(clone(gltf.scene), gltf));
}

interface ClipBlend {
  name: string;
  action: AnimationAction;
  weight: number;
  from: number;
}

class BoneOffset {
  private base = new Quaternion();
  private applied = false;
  constructor(readonly bone?: Object3D) {}

  restore() {
    if (this.bone && this.applied) this.bone.quaternion.copy(this.base);
    this.applied = false;
  }

  apply(angles: Euler, rotation: Quaternion, pitch: number, yaw: number, roll: number, attention = 0) {
    if (!this.bone) return;
    this.applied = true;
    this.base.copy(this.bone.quaternion);
    if (attention > 0) {
      angles.setFromQuaternion(this.base, 'YXZ');
      angles.x = MathUtils.lerp(angles.x, pitch, attention);
      angles.y = MathUtils.lerp(angles.y, yaw, attention);
      this.bone.quaternion.setFromEuler(angles);
    } else {
      angles.set(pitch, yaw, roll, 'YXZ');
      this.bone.quaternion.multiply(rotation.setFromEuler(angles));
    }
  }
}

/** Clips supply the pose. The containing Dog group owns world movement. */
export class DogAnimation {
  readonly mixer: AnimationMixer;
  readonly socket: Object3D;
  private blends: ClipBlend[] = [];
  private current: ClipBlend | null = null;
  private blendTime = 0;
  private blendDuration = 0;
  private body?: Object3D;
  private floorY: number;
  private cushionHeight = 0;
  private breathOffset = 0;
  private breathPhase = 0;
  private head: BoneOffset;
  private leftEar: BoneOffset;
  private rightEar: BoneOffset;
  private tail: BoneOffset;
  private gaze = new Vector2();
  private gazeWeight = 0;
  private ears = new DogSpring();
  private wag = new DogSpring();
  private wagPhase = 0;
  private angles = new Euler();
  private offset = new Quaternion();
  private parentRotation = new Quaternion();
  clip: DogClip | null = null;

  constructor(readonly group: Object3D, gltf: Pick<GLTF, 'animations'>) {
    this.mixer = new AnimationMixer(group);
    this.floorY = group.position.y;
    let socket: Object3D | undefined;
    group.traverse((obj) => {
      obj.castShadow = true; obj.userData.dog = true;
      if ('isSkinnedMesh' in obj) obj.frustumCulled = false;
      if (obj.name.endsWith('_carry_socket')) socket = obj;
    });
    if (!socket) throw new Error('Golden retriever carry socket is missing');
    this.socket = socket;
    this.body = group.getObjectByName('golden_body');
    this.head = new BoneOffset(group.getObjectByName('golden_head'));
    this.leftEar = new BoneOffset(group.getObjectByName('golden_earL'));
    this.rightEar = new BoneOffset(group.getObjectByName('golden_earR'));
    this.tail = new BoneOffset(group.getObjectByName('golden_tail'));
    for (const clip of gltf.animations) {
      this.blends.push({ name: clip.name, action: this.mixer.clipAction(clip), weight: 0, from: 0 });
    }
  }

  play(name: DogClip, once = false, restart = false) {
    if (this.clip === name && !restart) return;
    const next = this.blends.find(entry => entry.name === name);
    if (!next) throw new Error(`Golden retriever clip is missing: ${name}`);
    const previous = this.current;
    const phase = previous && isDogGait(previous.name) && isDogGait(name)
      ? previous.action.time / previous.action.getClip().duration : 0;
    if (previous && previous !== next && previous.weight === 0) previous.action.stop();
    if (restart || next.weight === 0) {
      next.action.reset();
      next.action.time = phase * next.action.getClip().duration;
    }
    next.action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    next.action.clampWhenFinished = once;
    this.blendTime = 0;
    this.blendDuration = !previous ? 0 : name === 'sit_idle' ? .16 : name === 'sleep' || previous.name === 'sleep' ? .48 : .28;
    if (!previous) next.weight = 1;
    for (const blend of this.blends) blend.from = blend.weight;
    next.action.setEffectiveWeight(next.weight).play();
    this.current = next;
    this.clip = name;
  }

  get finished() {
    const action = this.current?.action;
    return !!action && action.loop === LoopOnce && action.time >= action.getClip().duration;
  }

  seek(name: DogClip, time: number, once = false) {
    this.restorePose();
    this.mixer.stopAllAction();
    for (const blend of this.blends) blend.weight = 0;
    this.current = null; this.clip = null;
    this.cushionHeight = 0; this.group.position.y = this.floorY;
    this.gazeWeight = 0; this.gaze.set(0, 0);
    this.ears.reset(); this.wag.reset(); this.wagPhase = this.breathPhase = 0;
    this.play(name, once); this.mixer.setTime(time);
  }

  update(dt: number, speed = 0, size = 1, look: Vector2 | null = null, mood = .35, reduced = false, cushionHeight?: number) {
    this.restorePose();
    if (!this.current) return;
    this.blendTime += dt;
    const fraction = this.blendDuration ? Math.min(1, this.blendTime / this.blendDuration) : 1;
    const progress = fraction * fraction * (3 - 2 * fraction);
    let sleepWeight = 0, seatWeight = 0, sadWeight = 0;
    for (const blend of this.blends) {
      if (blend !== this.current && blend.from === 0 && blend.weight === 0) continue;
      blend.weight = MathUtils.lerp(blend.from, Number(blend === this.current), progress);
      if (blend.weight === 0 && blend !== this.current) {
        blend.action.stop();
        blend.from = 0;
      } else {
        blend.action.setEffectiveWeight(blend.weight);
        if (blend.name === 'sleep') sleepWeight = blend.weight;
        if (blend.name === 'sit' || blend.name === 'sit_idle') seatWeight += blend.weight;
        if (blend.name === 'sad') sadWeight = blend.weight;
        if (isDogGait(blend.name)) blend.action.setEffectiveTimeScale(dogGaitRate(blend.name, speed, size));
        else if (blend.name === 'idle' || blend.name === 'sit_idle' || blend.name === 'sleep' || blend.name === 'sad') {
          blend.action.setEffectiveTimeScale(reduced ? 0 : 1);
        }
      }
    }
    this.mixer.update(dt);
    if (cushionHeight !== undefined) this.cushionHeight = cushionHeight;
    // Blending a curled skeleton with an upright one can push paws below the grass.
    // Lift only during the crossfade, based on sampled mesh bounds in golden.glb.
    const sleepLift = .078 * 4 * sleepWeight * (1 - sleepWeight);
    const seatLift = .015 * 4 * seatWeight * (1 - seatWeight) * (1 - sleepWeight);
    const sadLift = .040 * 4 * sadWeight * (1 - sadWeight) * (1 - sleepWeight);
    this.group.position.y = this.floorY + sleepWeight * this.cushionHeight + sleepLift + seatLift + sadLift;
    if (reduced) {
      this.gazeWeight = 0;
      this.ears.reset(); this.wag.reset();
      return;
    }

    const clip = this.current.name;
    const moving = isDogGait(clip);
    const locomotion = moving ? Math.min(1, Math.abs(speed) / size) : 0;
    const phase = this.current.action.time / this.current.action.getClip().duration * Math.PI * 2;
    this.breathPhase += dt * (clip === 'sleep' ? 1.65 : 2.6);
    const rest = clip === 'idle' || clip === 'sit_idle' || clip === 'sleep' || clip === 'sad';
    if (this.body && rest) {
      this.breathOffset = (.5 + .5 * Math.sin(this.breathPhase)) * .006 * this.current.weight;
      this.body.position.y += this.breathOffset;
    }

    const focused = !!look && (clip === 'idle' || clip === 'sit_idle' || clip === 'pet' || clip === 'walk' || clip === 'sad');
    this.gazeWeight = MathUtils.damp(this.gazeWeight, focused ? .92 : 0, focused ? 7 : 12, dt);
    if (focused) {
      this.gaze.x = MathUtils.damp(this.gaze.x, look.x, 6, dt);
      this.gaze.y = MathUtils.damp(this.gaze.y, look.y, 6, dt);
    }
    const headParent = this.head.bone?.parent;
    if (this.gazeWeight > .005 && headParent) {
      // The target is in the dog's facing frame. Remove the parent's current
      // rotation after the mixer has posed the torso.
      this.offset.setFromEuler(this.angles.set(this.gaze.y, this.gaze.x, 0, 'YXZ'));
      this.offset.premultiply(this.group.getWorldQuaternion(this.parentRotation));
      this.offset.premultiply(headParent.getWorldQuaternion(this.parentRotation).invert());
      this.angles.setFromQuaternion(this.offset, 'YXZ');
      this.head.apply(this.angles, this.offset, this.angles.x, this.angles.y, 0, this.gazeWeight);
    } else if (moving && clip !== 'carry' && clip !== 'carry_run') {
      this.head.apply(this.angles, this.offset, Math.sin(2 * phase) * .028 * locomotion, 0, 0);
    }

    const ear = this.ears.update(Math.sin(phase * 2) * locomotion * .15, 16, dt);
    this.leftEar.apply(this.angles, this.offset, ear, 0, ear * .32);
    this.rightEar.apply(this.angles, this.offset, ear * .85, 0, -ear * .28);
    const wag = this.wag.update(mood, 6, dt);
    this.wagPhase += dt * (3 + 8 * wag);
    this.tail.apply(this.angles, this.offset, 0, Math.sin(this.wagPhase) * .32 * wag, 0);
  }

  private restorePose() {
    if (this.body) {
      this.body.position.y -= this.breathOffset;
      this.breathOffset = 0;
    }
    this.head.restore();
    this.leftEar.restore();
    this.rightEar.restore();
    this.tail.restore();
  }

  dispose() {
    this.restorePose();
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.group); this.group.removeFromParent();
    // Cached geometry/materials may still be used by another instance.
  }
}
