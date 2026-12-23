// Where the port's own craft are, as pure functions of the voyage clock. The freight scheduler alone decides when a
// voyage leaves and lands; these lanes only show it: a calm run at a believable pace, then a stay at the berth while
// the cargo is handled until the arrival time. Shared by the scenes, the panels' status lines and the clearance test.
import { CubicBezierCurve3, CatmullRomCurve3, Vector3, type Curve } from 'three';
import { ISLAND_DESIGN } from './islands';
import { PORT_SAILBOAT_BERTH, PORT_SAILBOAT_PIER, RESOURCE_PADS } from './resource-island-assets';
import { VOLCANO_PADS } from './island-placement';
import { SNOW_CABLE_FROM, SNOW_CABLE_TO } from './snow-island-assets';

export interface Lane {
  /** From the resource island's berth to the port's. */
  curve: Curve<Vector3>; length: number;
  /** Mean speed of a run, m/s. */
  speed: number;
  /** Metres covered stern-first before the craft swings round onto its course; 0 for a cable car. */
  backing: number; swing: number;
}
export interface LanePose { position: Vector3; heading: number; moving: boolean; /** 0..1 along the run in travel direction. */ progress: number; speed: number }

const v = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const flatten = (p: Vector3) => p.setY(0).normalize();
/** Both ends run straight out of their berth, so a craft always noses in and backs out along the same line. */
function berthLane(a: Vector3, outA: Vector3, b: Vector3, outB: Vector3, reach: number, lift: number, speed: number, reachB = reach): Lane {
  const curve = new CubicBezierCurve3(a, a.clone().addScaledVector(outA, reach).setY(a.y + lift), b.clone().addScaledVector(outB, reachB).setY(b.y + lift), b);
  curve.arcLengthDivisions = 400;
  return { curve, length: curve.getLength(), speed, backing: 2.6, swing: 7 };
}
const PORT = v(ISLAND_DESIGN.factory.at), BEACH = ISLAND_DESIGN['resource-beach'].at, VOLCANO = ISLAND_DESIGN['resource-volcano'].at;

/** Outward through the sailboat pier, along which the boat lies. */
export const PIER_OUT = flatten(v(PORT_SAILBOAT_PIER).sub(PORT));
export const BEACH_BOAT_OUT = flatten(new Vector3(.72, 0, .7));
/** Off the bay, alongside the beach jetty. */
export const BEACH_BERTH = new Vector3(BEACH.x + RESOURCE_PADS.sailboat.x - BEACH_BOAT_OUT.z * .45, BEACH.y + RESOURCE_PADS.sailboat.y, BEACH.z + RESOURCE_PADS.sailboat.z + BEACH_BOAT_OUT.x * .45).addScaledVector(BEACH_BOAT_OUT, 1.1);
export const SAILBOAT_LANE = berthLane(BEACH_BERTH, BEACH_BOAT_OUT,
  v(PORT_SAILBOAT_BERTH), PIER_OUT, 10, 3.4, .2);

/** The airship moors nose-in to a mast that stands out over the port's northern rim, behind the smithy. */
export const AIRSHIP_OUT = flatten(new Vector3(-.5, 0, -.866));
export const AIRSHIP_HALF = 2.6;
/** Where the mast's quay meets the turf. */
export const AIRSHIP_QUAY = PORT.clone().addScaledVector(AIRSHIP_OUT, 7.1);
export const PORT_AIR_BERTH = PORT.clone().addScaledVector(AIRSHIP_OUT, 11.2).setY(1.05);
export const VOLCANO_SHIP_OUT = flatten(new Vector3(VOLCANO_PADS.airship[0], 0, VOLCANO_PADS.airship[1]));
export const VOLCANO_AIR_BERTH = new Vector3(VOLCANO.x + VOLCANO_PADS.airship[0], VOLCANO.y + 1.5, VOLCANO.z + VOLCANO_PADS.airship[1]).addScaledVector(VOLCANO_SHIP_OUT, 1.2);
export const AIRSHIP_LANE = berthLane(VOLCANO_AIR_BERTH, VOLCANO_SHIP_OUT, PORT_AIR_BERTH, AIRSHIP_OUT, 9, 5.6, .24, 6);

export const cableCurve = () => {
  const a = v(SNOW_CABLE_FROM), b = v(SNOW_CABLE_TO), middle = a.clone().lerp(b, .5);
  middle.y -= .45;
  return new CatmullRomCurve3([a, middle, b]);
};
const wire = cableCurve();
export const CABLE_LANE: Lane = { curve: wire, length: wire.getLength(), speed: .32, backing: 0, swing: 0 };

/** How long the visible run takes; never longer than the voyage itself. */
export const runMs = (lane: Lane, leg: number) => Math.min(leg, lane.length / lane.speed * 1000);
const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** `toPort`: the direction of travel. `elapsed` in ms since departure; before 0 the craft is still at its berth. */
export function lanePose(lane: Lane, toPort: boolean, elapsed: number, leg: number): LanePose {
  const run = runMs(lane, leg), k = elapsed === Infinity ? 1 : Math.max(0, Math.min(1, elapsed / Math.max(1, run))), progress = smooth(k);
  const u = toPort ? progress : 1 - progress, position = lane.curve.getPointAt(u), tangent = lane.curve.getTangentAt(u);
  if (!toPort) tangent.negate();
  let heading = Math.atan2(tangent.x, tangent.z);
  // Leaving a berth: stern first, then a slow swing round to face the way ahead. It turns through open sky, the same way every time.
  if (lane.backing) heading += Math.PI * (1 - smooth((progress * lane.length - lane.backing) / lane.swing));
  return { position, heading, moving: k > 0 && k < 1, progress, speed: k > 0 && k < 1 ? 6 * k * (1 - k) * lane.length / run * 1000 : 0 };
}
/** At rest: bow in at the island's berth, or at the port's. */
export const mooredPose = (lane: Lane, atPort: boolean): LanePose => lanePose(lane, atPort, Infinity, Infinity);

/** What a voyage on this lane is doing now, for the panels. */
export function lanePhase(lane: Lane, voyage: { departedAt: number; arrivesAt: number }, now: number): 'sailing' | 'handling' {
  return now - voyage.departedAt < runMs(lane, voyage.arrivesAt - voyage.departedAt) ? 'sailing' : 'handling';
}
