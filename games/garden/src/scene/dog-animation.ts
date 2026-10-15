import { AnimationAction, AnimationMixer, LoopOnce, LoopRepeat, Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel } from '../loading';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export type DogStage = 'puppy' | 'young' | 'adult';
export type DogClip = 'idle' | 'walk' | 'run' | 'sit' | 'sit_idle' | 'sleep' | 'happy' | 'bark'
  | 'sniff' | 'eat' | 'sad' | 'carry' | 'carry_run' | 'pet' | 'shake' | 'roll_over';
const templates = new Map<DogStage, Promise<GLTF>>();

export function loadDog(stage: DogStage): Promise<DogAnimation> {
  let pending = templates.get(stage);
  if (!pending) {
    pending = loadModel(`${import.meta.env.BASE_URL}models/dog/golden-${stage}.glb`, 'dog');
    templates.set(stage, pending);
    void pending.catch(() => templates.delete(stage));
  }
  return pending.then((gltf) => new DogAnimation(clone(gltf.scene), gltf));
}

/** Clips own the pose; the containing Dog group owns navigation. */
export class DogAnimation {
  readonly mixer: AnimationMixer;
  readonly socket: Object3D;
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private fading = new Map<AnimationAction, number>();
  clip: DogClip | null = null;

  constructor(readonly group: Object3D, gltf: Pick<GLTF, 'animations'>) {
    this.mixer = new AnimationMixer(group);
    let socket: Object3D | undefined;
    group.traverse((obj) => {
      obj.castShadow = true; obj.userData.dog = true;
      if ('isSkinnedMesh' in obj) obj.frustumCulled = false;
      if (obj.name.endsWith('_carry_socket')) socket = obj;
    });
    if (!socket) throw new Error('Golden retriever carry socket is missing');
    this.socket = socket;
    for (const clip of gltf.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
  }

  play(name: DogClip, once = false, restart = false) {
    if (this.clip === name && !restart) return;
    const next = this.actions.get(name);
    if (!next) throw new Error(`Golden retriever clip is missing: ${name}`);
    this.fading.delete(next);
    next.stopFading().reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    if (this.current && this.current !== next) {
      this.current.fadeOut(.18); this.fading.set(this.current, .18); next.fadeIn(.18);
    }
    next.play(); this.current = next; this.clip = name;
  }

  get finished() {
    return !!this.current && this.current.loop === LoopOnce && this.current.time >= this.current.getClip().duration;
  }

  seek(name: DogClip, time: number, once = false) {
    this.mixer.stopAllAction(); this.fading.clear(); this.current = null; this.clip = null;
    this.play(name, once); this.mixer.setTime(time);
  }

  update(dt: number) {
    this.mixer.update(dt);
    for (const [action, remaining] of this.fading) {
      if (remaining <= dt) { action.stop(); this.fading.delete(action); }
      else this.fading.set(action, remaining - dt);
    }
  }

  dispose() {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.group); this.group.removeFromParent();
    // Cached geometry/materials may still be used by another instance.
  }
}
