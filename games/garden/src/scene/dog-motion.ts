import { MathUtils, Vector2 } from 'three';

export const DOG_SCALE_FACTOR = .9;
export const DOG_MODEL_SCALE = 1.8 * DOG_SCALE_FACTOR;
const ARRIVAL_DISTANCE = .075;
const TURN_RATE = 4.8;
const TURN_ACCELERATION = 34;
const ACCELERATION = 3.4;
const BRAKING = 5.5;
const GAZE_YAW = .46;
const GAZE_PITCH_UP = -.24;
const GAZE_PITCH_DOWN = .30;
export const DOG_EAR_SWING = .055;

export function dogTurnDelta(heading: number, target: number) {
  return MathUtils.euclideanModulo(target - heading + Math.PI, 2 * Math.PI) - Math.PI;
}

export function dogTurn(heading: number, target: number, dt: number) {
  const difference = dogTurnDelta(heading, target);
  return heading + MathUtils.clamp(difference, -TURN_RATE * dt, TURN_RATE * dt);
}

/** The next turning speed: eases into and out of a turn, so the dog swings round instead of snapping. */
export function dogTurnSpeed(current: number, difference: number, dt: number) {
  const target = MathUtils.clamp(difference * 9, -TURN_RATE, TURN_RATE);
  const speed = current + MathUtils.clamp(target - current, -TURN_ACCELERATION * dt, TURN_ACCELERATION * dt);
  return Math.abs(speed * dt) > Math.abs(difference) ? difference / dt : speed;
}

export function dogTravelSpeed(current: number, cruise: number, distance: number, turn: number, dt: number, finalWaypoint = true) {
  const alignment = Math.max(0, Math.cos(turn)) ** 2;
  const stoppingDistance = finalWaypoint ? Math.max(0, distance - ARRIVAL_DISTANCE) : distance;
  const stoppingSpeed = Math.sqrt(2 * BRAKING * stoppingDistance);
  const target = Math.min(cruise * alignment, stoppingSpeed);
  return MathUtils.clamp(target, Math.max(0, current - BRAKING * dt), current + ACCELERATION * dt);
}

export function dogArrived(distance: number) { return distance <= ARRIVAL_DISTANCE; }

export type DogGaitClip = 'walk' | 'run' | 'carry' | 'carry_run';
export function dogGaitClip(carrying: boolean, mayRun: boolean, wasRunning: boolean, speed: number, size: number): DogGaitClip {
  const running = mayRun && speed > (wasRunning ? 1.12 : 1.32) * size;
  if (carrying) return running ? 'carry_run' : 'carry';
  return running ? 'run' : 'walk';
}

export function dogGaitRate(clip: DogGaitClip, speed: number, size: number) {
  // Approximate backwards paw travel during the contact sections of golden.glb, in model units/second.
  const referenceSpeed = clip === 'run' || clip === 'carry_run' ? 1.5 : .42;
  return MathUtils.clamp(speed / (referenceSpeed * DOG_MODEL_SCALE * size), -1.8, 1.8);
}

export function isDogGait(clip: string): clip is DogGaitClip {
  return clip === 'walk' || clip === 'run' || clip === 'carry' || clip === 'carry_run';
}

export function dogLookAngles(dx: number, dy: number, dz: number, heading: number, out: Vector2) {
  const yaw = MathUtils.euclideanModulo(Math.atan2(dx, dz) - heading + Math.PI, 2 * Math.PI) - Math.PI;
  const horizontal = Math.max(.25, Math.hypot(dx, dz));
  return dogLimitGaze(yaw, -Math.atan2(dy, horizontal), out);
}

export function dogLimitGaze(yaw: number, pitch: number, out: Vector2) {
  return out.set(MathUtils.clamp(yaw, -GAZE_YAW, GAZE_YAW), MathUtils.clamp(pitch, GAZE_PITCH_UP, GAZE_PITCH_DOWN));
}

export function dogIdleMode(roll: number) {
  if (roll < .52) return 'walk';
  if (roll < .70) return 'sit';
  if (roll < .84) return 'sniff';
  if (roll < .88) return 'shake';
  if (roll < .93) return 'rest';
  return 'idle';
}

export function dogIdleDuration(mode: ReturnType<typeof dogIdleMode>, random: number) {
  switch (mode) {
    case 'walk': return 15;
    case 'sit': return 4 + 5 * random;
    case 'sniff': return 2 + 2 * random;
    case 'shake': return 1.5;
    case 'rest': return 7 + 7 * random;
    case 'idle': return 3 + 4 * random;
  }
}

/** A critically damped spring evaluated analytically, so a slow frame cannot make it overshoot. */
export class DogSpring {
  value = 0;
  private velocity = 0;

  update(target: number, frequency: number, dt: number) {
    const displacement = this.value - target;
    const carry = this.velocity + frequency * displacement;
    const decay = Math.exp(-frequency * dt);
    this.value = target + (displacement + carry * dt) * decay;
    this.velocity = (this.velocity - frequency * carry * dt) * decay;
    return this.value;
  }

  reset() { this.value = this.velocity = 0; }
}
