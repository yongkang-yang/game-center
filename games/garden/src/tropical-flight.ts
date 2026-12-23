// Geometry-only flight phases; the freight scheduler alone creates cargo, time and arrivals. The crossing is short, so
// the plane flies it at an aeroplane's pace and spends the rest of the voyage loading or unloading at a stand:
// leaving the airport it takes off at once; bound for the airport it waits on the island and lands on the arrival time.
import { CatmullRomCurve3, CubicBezierCurve3, LineCurve3, Vector3, type Curve } from 'three';
import type { Voyage } from './lighthouse-freight';
import { AIRPORT_AT } from './islands';
import { AIRPORT_CARGO } from './airport-runway';
import { CARGO_APRON, CARGO_STAND, TROPICAL_STAND } from './tropical-island-assets';

const v = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const airport = (x: number, y: number, z = 0) => new Vector3(AIRPORT_AT.x + x, AIRPORT_AT.y + y, AIRPORT_AT.z + z);
const island = (x: number, y: number, z = 0) => v(TROPICAL_STAND).add(new Vector3(x, y, z));

/** A piece of the route with the speed (m/s) it is entered and left at. */
interface Piece { curve: Curve<Vector3>; from: number; to: number; phase: 'taxi' | 'takeoff' | 'cruise' | 'landing' }
const line = (a: Vector3, b: Vector3) => new LineCurve3(a, b);
const curved = (...points: Vector3[]) => new CatmullRomCurve3(points, false, 'centripetal');
interface Timeline { points: Float64Array; phases: Piece['phase'][]; ms: number; step: number }
/** Samples the route every `step` ms, accelerating evenly inside each piece. */
function timeline(pieces: Piece[], step = 50): Timeline {
  const out: number[] = [], phases: Piece['phase'][] = [];
  let carry = 0;
  for (const p of pieces) {
    p.curve.arcLengthDivisions = 300;
    const length = p.curve.getLength(), time = 2 * length / (p.from + p.to) * 1000, accel = (p.to - p.from) / (time / 1000);
    let t = carry;
    for (; t < time; t += step) {
      const s = t / 1000, d = p.from * s + accel * s * s / 2, at = p.curve.getPointAt(Math.min(1, d / length));
      out.push(at.x, at.y, at.z); phases.push(p.phase);
    }
    carry = t - time;
  }
  // The last sample is the stand itself.
  const end = pieces.at(-1)!.curve.getPointAt(1); out.splice(-3, 3, end.x, end.y, end.z);
  return { points: Float64Array.from(out), phases, ms: (phases.length - 1) * step, step };
}
const at = (t: Timeline, ms: number) => {
  const k = Math.max(0, Math.min(t.phases.length - 1, ms / t.step)), i = Math.min(t.phases.length - 2, Math.floor(k)), f = k - i, p = t.points;
  return new Vector3(...([0, 1, 2] as const).map(c => p[i * 3 + c] + (p[i * 3 + 3 + c] - p[i * 3 + c]) * f) as [number, number, number]);
};

const RUN = .22, APRON = CARGO_APRON.y, NORTH = CARGO_APRON.z, CLIMB = 5.4;
const bezier = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => new CubicBezierCurve3(a, b, c, d);
// Both routes are written in airport-local metres; the island's flight deck lies at z = -19.65 there, 2.15 m up.
/** Airport → island: out of the apron, east down the runway, then a wide left-hand circuit round the island's far side. */
// It is off the ground before the passenger stand (x = 12), so its wing passes over the parked airliner's.
const OUT = timeline([
  { curve: bezier(v(CARGO_STAND), airport(-5.4, APRON, NORTH), airport(-6.6, RUN), airport(-2.4, RUN)), from: .6, to: 1.1, phase: 'taxi' },
  { curve: line(airport(-2.4, RUN), airport(7.4, RUN)), from: 1.1, to: CLIMB, phase: 'takeoff' },
  { curve: curved(airport(7.4, RUN), airport(9, .56), airport(12, 1.9), airport(20, 4.4), airport(29, 7, -1), airport(36.4, 9, -6), airport(40, 10.8, -14.5), airport(38, 12, -24), airport(31, 12.4, -31.4), airport(20, 12.5, -35.4),
    airport(6, 12.2, -36.6), airport(-8, 11.4, -36.6), airport(-20, 10, -35.6), airport(-28.4, 8.8, -32), airport(-31.8, 7.4, -26.6), airport(-29.4, 6, -21.6), airport(-23, 4.6, -19.65), airport(-17, 3.4, -19.65), island(-6, .85), island(-3.6, .02)), from: CLIMB, to: 3, phase: 'cruise' },
  { curve: line(island(-3.6, .02), island(0, 0)), from: 3, to: .5, phase: 'landing' },
]);
/** Island → airport: a short hop off the flight deck, a right-hand turn south and a straight-in approach from the east. */
const BACK = timeline([
  { curve: line(island(0, 0), island(3.6, .02)), from: .6, to: 4, phase: 'takeoff' },
  { curve: curved(island(3.6, .02), island(6.4, .6), island(12, 2.6), island(20, 5, 0), airport(20, 8, -18.6), airport(26.6, 8.6, -15.2), airport(29.8, 8.2, -9.8), airport(28.6, 7.2, -4.4), airport(24, 5.6, -.7), airport(18, 3.4), airport(12, 1.2), airport(7.5, RUN)), from: 4, to: 4.2, phase: 'cruise' },
  { curve: line(airport(7.5, RUN), airport(-9, RUN)), from: 4.2, to: 1, phase: 'landing' },
  { curve: bezier(airport(-9, RUN), airport(-15.4, RUN), airport(-15.4, APRON, NORTH), v(CARGO_STAND)), from: 1, to: .6, phase: 'taxi' },
]);
export const FREIGHTER_OUT_MS = OUT.ms, FREIGHTER_BACK_MS = BACK.ms;
/** When the plane is actually in the air or on the runway during a voyage. */
export function flightWindow(voyage: Pick<Voyage, 'departedAt' | 'arrivesAt'> & { route: { to: string } }) {
  return voyage.route.to === AIRPORT_CARGO
    ? { from: Math.max(voyage.departedAt, voyage.arrivesAt - BACK.ms), to: voyage.arrivesAt }
    : { from: voyage.departedAt, to: Math.min(voyage.arrivesAt, voyage.departedAt + OUT.ms) };
}
export function tropicalFlight(voyage: Voyage | undefined, now: number, atAirport: boolean) {
  const parked = (airportSide: boolean) => { const p = v(airportSide ? CARGO_STAND : TROPICAL_STAND); return { at: p, ahead: p.clone().add(new Vector3(1, 0, 0)), phase: 'parked' as const, bank: 0 }; };
  if (!voyage || voyage.settledAt !== undefined && !Object.values(voyage.cargo).some(n => n! > 0)) return parked(atAirport);
  const toAirport = voyage.route.to === AIRPORT_CARGO, window = flightWindow(voyage), track = toAirport ? BACK : OUT;
  if (now <= window.from) return parked(!toAirport);
  if (now >= window.to) return parked(toAirport);
  const ms = (now - window.from) * track.ms / (window.to - window.from), here = at(track, ms), phase = track.phases[Math.floor(ms / track.step)];
  // Look along the path travelled so far when there is nothing left ahead.
  const ahead = ms + 60 < track.ms ? at(track, ms + 60) : here.clone().multiplyScalar(2).sub(at(track, ms - 60));
  const horizontal = Math.hypot(ahead.x - here.x, ahead.z - here.z);
  ahead.y = here.y + Math.max(-horizontal * .3, Math.min(horizontal * .3, ahead.y - here.y));
  // Lean into a turn: how far the course swings over the next moment, eased out near the ground.
  const later = at(track, ms + 500), next = at(track, ms + 700), turn = Math.atan2(next.x - later.x, next.z - later.z) - Math.atan2(ahead.x - here.x, ahead.z - here.z);
  const bank = phase === 'cruise' ? Math.max(-.5, Math.min(.5, Math.atan2(Math.sin(turn), Math.cos(turn)) * -1.3)) : 0;
  return { at: here, ahead, phase, bank };
}
