import { AnimationAction, AnimationMixer, Euler, LoopOnce, LoopRepeat, MathUtils, Object3D, Quaternion, Vector2 } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from '../loading';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DOG_EAR_SWING, DogSpring, dogGaitRate, dogLimitGaze, isDogGait } from './dog-motion';
import { DogEyes } from './dog-eyes';
import { DogGrounding, dogGroundOffset } from './dog-grounding';

export type DogClip = 'idle' | 'walk' | 'run' | 'sit' | 'sit_idle' | 'sleep' | 'happy' | 'bark'
  | 'sniff' | 'eat' | 'sad' | 'carry' | 'carry_run' | 'pet' | 'shake' | 'roll_over' | 'stand_up' | 'lie_down' | 'get_up';

/** How the dog holds itself in a clip. Changing posture plays the movement in between instead of melting one pose into another. */
export type DogPosture = 'stand' | 'sit' | 'lie';
export const dogPosture = (clip: DogClip | null): DogPosture =>
  clip === 'sit' || clip === 'sit_idle' ? 'sit' : clip === 'sleep' || clip === 'sad' || clip === 'lie_down' ? 'lie' : 'stand';
/** The clip that leads from one posture to another; sitting down is itself a clip. */
export function dogPassage(from: DogPosture, to: DogPosture): DogClip | null {
  if (from === to || to === 'sit') return from === 'lie' && to === 'sit' ? 'get_up' : null;
  if (to === 'lie') return from === 'sit' ? 'stand_up' : 'lie_down';
  return from === 'sit' ? 'stand_up' : 'get_up';
}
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

const grounded = new Set(['idle', 'walk', 'carry', 'sit', 'sit_idle', 'sleep', 'sad', 'sniff', 'eat', 'stand_up', 'lie_down', 'get_up']);
const attentive = new Set(['idle', 'sit_idle', 'pet', 'walk', 'sad']);
const extended = new Set(['sleep', 'sad', 'roll_over', 'lie_down', 'get_up']);

export const DOG_SLEEP_CYCLE = 24;
const ease = MathUtils.smoothstep;

class BoneOffset {
  private base = new Quaternion();
  private applied = false;
  constructor(readonly bone?: Object3D) {}

  restore() {
    if (this.bone && this.applied) this.bone.quaternion.copy(this.base);
    this.applied = false;
  }

  apply(rotation: Quaternion, attention?: number) {
    if (!this.bone) return;
    this.applied = true;
    this.base.copy(this.bone.quaternion);
    if (attention !== undefined) {
      this.bone.quaternion.slerp(rotation, attention);
    } else {
      this.bone.quaternion.multiply(rotation);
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
  private grounding: DogGrounding;
  private floorY: number;
  private cushionHeight = 0;
  private head: BoneOffset;
  private torso: BoneOffset;
  private forepaw: BoneOffset;
  private chest: BoneOffset;
  private neck: BoneOffset;
  private rump: BoneOffset;
  private tip: BoneOffset;
  private eyes: DogEyes;
  private bend = new DogSpring();
  private leftEar: BoneOffset;
  private rightEar: BoneOffset;
  private tail: BoneOffset;
  private gaze = new Vector2();
  private gazeTarget = new Vector2();
  private gazeWeight = 0;
  private ears = new DogSpring();
  private rightEarSpring = new DogSpring();
  private idleDetailTime = 0;
  private sleepTime = 0;
  private runLean = new DogSpring();
  private runEffort = new DogSpring();
  private wag = new DogSpring();
  private wagPhase = 0;
  private angles = new Euler(0, 0, 0, 'YXZ');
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
    this.grounding = new DogGrounding(group);
    this.head = new BoneOffset(group.getObjectByName('golden_head'));
    this.torso = new BoneOffset(group.getObjectByName('golden_body'));
    this.forepaw = new BoneOffset(group.getObjectByName('golden_pawFL'));
    this.chest = new BoneOffset(group.getObjectByName('golden_chest'));
    this.neck = new BoneOffset(group.getObjectByName('golden_neck'));
    this.rump = new BoneOffset(group.getObjectByName('golden_rump'));
    this.tip = new BoneOffset(group.getObjectByName('golden_tip'));
    this.eyes = new DogEyes(group.getObjectByName('golden_head'));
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
    if (name === 'sleep' && (previous?.name !== name || restart)) this.sleepTime = 0;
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
    this.blendDuration = !previous ? 0 : name === 'sit_idle' ? .16 : name === 'sleep' || previous.name === 'sleep' ? .48 : previous.name === 'lie_down' ? .4 : .28;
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

  get hasExtendedPose() {
    return this.blends.some(blend => blend.weight > .25 && extended.has(blend.name));
  }

  seek(name: DogClip, time: number, once = false) {
    this.restorePose();
    this.mixer.stopAllAction();
    for (const blend of this.blends) { blend.weight = 0; blend.action.setEffectiveTimeScale(1); }
    this.current = null; this.clip = null;
    this.cushionHeight = 0; this.group.position.y = this.floorY;
    this.gazeWeight = 0; this.gaze.set(0, 0);
    this.ears.reset(); this.rightEarSpring.reset(); this.idleDetailTime = 0; this.wag.reset(); this.wagPhase = 0;
    this.runLean.reset(); this.runEffort.reset(); this.bend.reset();
    this.eyes.set(Number(name === 'sleep'));
    this.play(name, once); this.mixer.setTime(time);
    if (name === 'sleep') this.sleepTime = time % DOG_SLEEP_CYCLE;
    this.placeOnGround(Number(grounded.has(name)), 0);
  }

  update(dt: number, speed = 0, size = 1, look: Vector2 | null = null, mood = .35, reduced = false, cushionHeight?: number, turnRate = 0) {
    this.restorePose();
    if (!this.current) return;
    this.blendTime += dt;
    const fraction = this.blendDuration ? Math.min(1, this.blendTime / this.blendDuration) : 1;
    const progress = fraction * fraction * (3 - 2 * fraction);
    let sleepWeight = 0, groundWeight = 0, attentionWeight = 0, gaitWeight = 0;
    for (const blend of this.blends) {
      if (blend !== this.current && blend.from === 0 && blend.weight === 0) continue;
      blend.weight = MathUtils.lerp(blend.from, Number(blend === this.current), progress);
      if (blend.weight === 0 && blend !== this.current) {
        blend.action.stop();
        blend.from = 0;
      } else {
        blend.action.setEffectiveWeight(blend.weight);
        if (blend.name === 'sleep') sleepWeight = blend.weight;
        if (grounded.has(blend.name)) groundWeight += blend.weight;
        if (attentive.has(blend.name)) attentionWeight += blend.weight;
        if (isDogGait(blend.name)) gaitWeight += blend.weight;
        if (isDogGait(blend.name)) blend.action.setEffectiveTimeScale(dogGaitRate(blend.name, speed, size));
        else if (blend.name === 'idle' || blend.name === 'sit_idle' || blend.name === 'sleep' || blend.name === 'sad') {
          blend.action.setEffectiveTimeScale(reduced ? 0 : 1);
        }
      }
    }
    this.mixer.update(dt);
    if (cushionHeight !== undefined) this.cushionHeight = cushionHeight;
    if (!reduced) {
      if (sleepWeight > 0) this.sleepTime = (this.sleepTime + dt) % DOG_SLEEP_CYCLE;
      this.animateDetails(dt, speed, size, look, mood, attentionWeight, gaitWeight, sleepWeight, turnRate);
    }
    else {
      this.gazeWeight = 0;
      this.ears.reset(); this.rightEarSpring.reset(); this.wag.reset();
      this.runLean.reset(); this.runEffort.reset(); this.bend.reset();
    }
    this.eyes.update(dt, MathUtils.smoothstep(sleepWeight, .35, 1), reduced);
    this.placeOnGround(groundWeight, sleepWeight * this.cushionHeight);
  }

  private animateDetails(dt: number, speed: number, size: number, look: Vector2 | null, mood: number, attentionWeight: number, gaitWeight: number, sleepWeight: number, turnRate: number) {
    const { name: clip, action, weight } = this.current!;
    const moving = isDogGait(clip);
    const running = clip === 'run' || clip === 'carry_run';
    const locomotion = moving ? Math.min(1, Math.abs(speed) / size) * gaitWeight : 0;
    const phase = action.time / action.getClip().duration * Math.PI * 2;
    const effort = this.runEffort.update(running ? ease(speed / size, 1.32, 2.45) * weight : 0, 10, dt);
    const bank = this.runLean.update(running ? MathUtils.clamp(turnRate * .034, -.13, .13) * locomotion : 0, 14, dt);
    const carrying = clip === 'carry_run' || clip === 'carry';
    const stridePitch = (.025 + .04 * Math.sin(phase)) * effort * (carrying ? .3 : 1);
    const sleep = this.sleepTime;
    // Ease onto one shoulder, stay there for several breaths, then settle back.
    const tuck = ease(sleep, 3, 5.5) * (1 - ease(sleep, 13, 16)) * sleepWeight;
    const breath = Math.sin(sleep * Math.PI * 2 / 4) * .014 * sleepWeight;
    // Two small dream twitches, with a pause between them and a quiet stretch afterward.
    const dream = (ease(sleep, 9.2, 9.38) * (1 - ease(sleep, 9.38, 9.72))
      + .65 * ease(sleep, 10.1, 10.26) * (1 - ease(sleep, 10.26, 10.6))) * sleepWeight;
    if (effort || bank || sleepWeight) {
      this.torso.apply(this.offset.setFromEuler(this.angles.set(stridePitch + breath, 0, -bank - .23 * tuck)));
      this.forepaw.apply(this.offset.setFromEuler(this.angles.set(.14 * tuck + .11 * dream, 0, 0)));
    }
    // The spine leads into a turn: the forehand and neck bend towards it, the hindquarters follow.
    const bend = this.bend.update(moving ? MathUtils.clamp(turnRate * .055, -.20, .20) * gaitWeight : 0, 9, dt);
    if (Math.abs(bend) > .002) {
      this.chest.apply(this.offset.setFromEuler(this.angles.set(0, bend * .7, 0)));
      this.neck.apply(this.offset.setFromEuler(this.angles.set(0, bend, 0)));
      this.rump.apply(this.offset.setFromEuler(this.angles.set(0, -bend * .6, 0)));
    }
    this.idleDetailTime += dt;
    const relaxed = clip === 'idle' || clip === 'sit_idle' ? weight : 0;
    const t = this.idleDetailTime;
    const focused = !!look && attentive.has(clip);
    this.gazeWeight = MathUtils.damp(this.gazeWeight, focused ? .92 : 0, focused ? 7 : 12, dt);
    if (focused) {
      dogLimitGaze(look.x, look.y, this.gazeTarget);
      this.gaze.lerp(this.gazeTarget, 1 - Math.exp(-6 * dt));
    }
    const headParent = this.head.bone?.parent;
    if (this.gazeWeight > .005 && attentionWeight > 0 && headParent) {
      // The target is in the dog's facing frame. Remove the parent's current
      // rotation after the mixer has posed the torso.
      this.offset.setFromEuler(this.angles.set(this.gaze.y, this.gaze.x, 0, 'YXZ'));
      this.offset.premultiply(this.group.getWorldQuaternion(this.parentRotation));
      this.offset.premultiply(headParent.getWorldQuaternion(this.parentRotation).invert());
      this.angles.setFromQuaternion(this.offset, 'YXZ');
      // The seated torso leans back, so dipping the muzzle needs extra local pitch.
      const pitch = MathUtils.clamp(this.angles.x, -.30, clip === 'sit_idle' ? .78 : .58);
      const yaw = MathUtils.clamp(this.angles.y, -.49, .49);
      const keyedRoll = this.angles.setFromQuaternion(this.head.bone!.quaternion, 'YXZ').z;
      this.head.apply(this.offset.setFromEuler(this.angles.set(pitch, yaw, keyedRoll)), this.gazeWeight * attentionWeight);
    } else if (moving && !carrying) {
      this.head.apply(this.offset.setFromEuler(this.angles.set(
        Math.sin(2 * phase) * .028 * locomotion - stridePitch * .7, bank * .6, bank * .75,
      )));
    } else if (relaxed) {
      // Small, slow weight shifts between the keyed poses, independent of the clip loop.
      this.head.apply(this.offset.setFromEuler(this.angles.set(
        Math.sin(t * 1.4) * .018 * relaxed, Math.sin(t * .81) * .045 * relaxed, Math.sin(t * 1.05) * .024 * relaxed,
      )));
    } else if (sleepWeight) {
      this.head.apply(this.offset.setFromEuler(this.angles.set(-breath, .09 * tuck + .035 * dream, .10 * tuck)));
    }

    const earMotion = locomotion * DOG_EAR_SWING;
    const ear = this.ears.update(Math.sin(phase * 2) * earMotion + Math.sin(t * 1.25) * .026 * relaxed + .05 * dream, 16, dt);
    const right = this.rightEarSpring.update(Math.sin(phase * 2 - .38) * earMotion * .85
      + Math.sin(t * 1.6 + .8) * .021 * relaxed, 13, dt);
    const leftAngle = MathUtils.clamp(ear, -DOG_EAR_SWING, DOG_EAR_SWING);
    const rightAngle = MathUtils.clamp(right, -DOG_EAR_SWING, DOG_EAR_SWING);
    this.leftEar.apply(this.offset.setFromEuler(this.angles.set(leftAngle, 0, leftAngle * .22)));
    this.rightEar.apply(this.offset.setFromEuler(this.angles.set(rightAngle, 0, -rightAngle * .2)));
    const wag = this.wag.update(mood, 6, dt);
    this.wagPhase += dt * (3 + 8 * wag);
    this.tail.apply(this.offset.setFromEuler(this.angles.set(0, Math.sin(this.wagPhase) * .32 * wag + .04 * dream - bank, 0)));
    this.tip.apply(this.offset.setFromEuler(this.angles.set(0, Math.sin(this.wagPhase - .9) * .30 * wag - bend, 0)));
  }

  private placeOnGround(weight: number, cushion: number) {
    this.group.position.y = this.floorY + dogGroundOffset(this.grounding.supportY(), weight, cushion);
  }

  private restorePose() {
    this.torso.restore(); this.chest.restore(); this.neck.restore(); this.rump.restore(); this.tip.restore();
    this.forepaw.restore();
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
