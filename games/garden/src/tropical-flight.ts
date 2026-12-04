// Geometry-only flight phases; the freight scheduler alone creates cargo, time and arrivals.
import { Vector3 } from 'three';
import type { Voyage } from './lighthouse-freight';
import { AIRPORT_AT } from './islands';
import { AIRPORT_CARGO } from './airport-runway';
import { CARGO_APRON, CARGO_STAND, TROPICAL_STAND } from './tropical-island-assets';
const v = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const mix = (a: Vector3, b: Vector3, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));
const bezier = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: number) => a.clone().multiplyScalar((1 - t) ** 3)
  .addScaledVector(b, 3 * (1 - t) ** 2 * t).addScaledVector(c, 3 * (1 - t) * t * t).addScaledVector(d, t ** 3);
export function tropicalFlight(voyage: Voyage | undefined, now: number, atAirport: boolean) {
  const airport = (x: number, y: number, z = 0) => new Vector3(AIRPORT_AT.x + x, AIRPORT_AT.y + y, AIRPORT_AT.z + z);
  const island = (x: number, y: number) => v(TROPICAL_STAND).add(new Vector3(x, y, 0));
  if (!voyage || voyage.settledAt !== undefined && !Object.values(voyage.cargo).some(n => n! > 0)) {
    const at = v(atAirport ? CARGO_STAND : TROPICAL_STAND); return { at, ahead: at.clone().add(new Vector3(1, 0, 0)), phase: 'parked' };
  }
  const arrivingAirport = voyage.route.to === AIRPORT_CARGO, duration = voyage.arrivesAt - voyage.departedAt;
  const elapsed = Math.max(0, Math.min(duration, now - voyage.departedAt));
  const point = (ms: number) => {
    const t = Math.max(0, Math.min(duration, ms));
    if (t < 40_000) {
      const k = t / 40_000;
      if (arrivingAirport) return island(5 * k, Math.max(0, k - .4) ** 2 * 20);
      if (k < .25) return bezier(v(CARGO_STAND), airport(-7.6, CARGO_APRON.y, CARGO_APRON.z), airport(-7.2, .22, 0), airport(-4, .22), k * 4);
      const q = (k - .25) / .75; return airport(-4 + q * 24, .22 + Math.max(0, q - .3) ** 2 * 16);
    }
    if (t <= duration - 60_000) {
      const k = (t - 40_000) / (duration - 100_000);
      return arrivingAirport
        ? bezier(island(5, 7.2), island(18, 12), airport(24, 12), airport(16, 6), k)
        : bezier(airport(20, 8.06), airport(28, 13, -8), island(-12, 12), island(-5, 6), k);
    }
    const k = (t - duration + 60_000) / 60_000;
    if (!arrivingAirport) return mix(island(-5, 6), island(0, 0), k);
    if (k < .36) return mix(airport(16, 6), airport(4, .22), k / .36);
    if (k < .72) {
      const r = (k - .36) / .36;
      return mix(airport(4, .22), airport(-10.5, .22), 1 - (1 - r) ** 2);
    }
    const q = (k - .72) / .28;
    if (q < .55) {
      const a = q / .55 * Math.PI, north = (1 - Math.cos(a)) / 2;
      return airport(-10.5 - Math.sin(a) * 2.2, .22 + (CARGO_APRON.y - .22) * north, CARGO_APRON.z * north);
    }
    return mix(airport(-10.5, CARGO_APRON.y, CARGO_APRON.z), v(CARGO_STAND), (q - .55) / .45);
  };
  const phase = elapsed < 40_000 ? 'takeoff' : elapsed > duration - 60_000 ? 'landing' : 'cruise';
  const at = point(elapsed), ahead = elapsed >= duration ? at.clone().add(new Vector3(1, 0, 0)) : point(elapsed + 40);
  const horizontal = Math.hypot(ahead.x - at.x, ahead.z - at.z);
  ahead.y = at.y + Math.max(-horizontal * .25, Math.min(horizontal * .25, ahead.y - at.y));
  return { at, ahead, phase };
}
