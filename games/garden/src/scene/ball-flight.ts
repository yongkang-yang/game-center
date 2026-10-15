import { Vector3 } from 'three';

export const BALL_RADIUS = 0.07;
export const THROW_FROM = new Vector3(1.4, 1.2, 5.3);
export const FETCH_RETURN = new Vector3(1.4, 0, 5.3);
export const flightDuration = (to: Vector3) => 1 + Math.min(1, THROW_FROM.distanceTo(to) * 0.07);

/** Analytic parabola: preview and animation share the exact same landing point, at any frame rate. */
export function ballPoint(to: Vector3, elapsed: number, out = new Vector3()) {
  const duration = flightDuration(to), u = Math.max(0, Math.min(1, elapsed / duration));
  out.lerpVectors(THROW_FROM, to, u);
  out.y = THROW_FROM.y * (1 - u) + (to.y + BALL_RADIUS) * u + 4.9 * duration ** 2 * u * (1 - u);
  return out;
}
