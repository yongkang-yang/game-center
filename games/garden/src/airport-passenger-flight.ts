// Passenger presentation follows the saved mission clock and never settles rewards or cargo.
import { Vector3 } from 'three';
import type { AirportMission } from './airport-operations';
import { AIRPORT_AT } from './islands';
import { HANGAR_STAND, PARK_SECONDS, rollIn, TOWED_OUT, towOut, TOW_RELEASE, tugPose, TURN_IN, type GroundPose } from './airport-hangar';

/** The open-air stand, used until the hangar is finished. */
export const PASSENGER_STAND = { x: 12, y: .22, z: 3 };
/** Longest movement at the field: with the hangar, the tow out comes before the taxi. */
export const PASSENGER_DEPART_SECONDS = 40 + TOW_RELEASE, PASSENGER_RETURN_SECONDS = 34 + PARK_SECONDS;
interface Spot { x: number; y: number; z: number; heading?: { hx: number; hz: number } }
const ground = (p: GroundPose): Spot => ({ x: p.x, y: .22, z: p.z, heading: p });
/** Even speed with a gentle start: covers 0–1 as `t` does. */
const pullAway = (t: number, a = .18) => t < a ? t * t / (2 * a * (1 - a / 2)) : (t - a / 2) / (1 - a / 2);

/** `housed` gardens have the hangar: the airliner parks inside, nose to the garden, and a tug draws it out. */
export function passengerFlight(mission: AirportMission | undefined, latest: AirportMission | undefined, now: number, housed = false) {
  const elapsed = mission ? (now - mission.departedAt) / 1000 : Infinity, tow = housed ? TOW_RELEASE : 0;
  const returning = mission && now >= mission.arrivesAt - PASSENGER_RETURN_SECONDS * 1000 && now < mission.arrivesAt;
  const departing = mission && elapsed >= 0 && elapsed < 40 + tow && !returning;
  const phase = returning ? 'returning' : departing ? 'departing' : mission && now < mission.arrivesAt ? 'away' : 'parked';
  const parked = (): Spot => housed ? ground({ ...HANGAR_STAND, hx: 0, hz: 1 }) : { ...PASSENGER_STAND, heading: { hx: -1, hz: 0 } };
  const point = (seconds: number): Spot => {
    if (phase === 'departing') {
      if (seconds < tow) return ground(towOut(seconds));
      const s = seconds - tow, x0 = housed ? TOWED_OUT.x : PASSENGER_STAND.x;
      if (s < 10) return { x: x0 - pullAway(Math.max(0, s) / 10) * (x0 + 12), y: .22, z: 3, heading: { hx: -1, hz: 0 } };
      if (s < 13) { const a = (s - 10) / 3 * Math.PI; return { x: -12 - Math.sin(a) * 1.5, y: .22, z: 1.5 + Math.cos(a) * 1.5 }; }
      if (s < 17) return { x: -12 + (s - 13) / 4 * 8, y: .22, z: 0 };
      if (s < 30) { const t = (s - 17) / 13; return { x: -4 + t * 58, y: .22 + Math.max(0, t - .35) ** 2 * 42, z: 0 }; }
      return { x: 54 + (s - 30) * 5, y: 17.965 + (s - 30) * 2, z: 0 };
    }
    if (phase === 'returning') {
      if (seconds < 12) { const t = Math.max(0, seconds) / 12; return { x: 66 - t * 50, y: 13 - t * 12.78, z: 0 }; }
      if (seconds < 23) { const t = (seconds - 12) / 11; return { x: 16 - 28 * (1 - (1 - t) ** 2), y: .22, z: 0 }; }
      if (seconds < 26) { const a = (seconds - 23) / 3 * Math.PI; return { x: -12 - Math.sin(a) * 1.5, y: .22, z: 1.5 - Math.cos(a) * 1.5 }; }
      const x1 = housed ? TURN_IN.x : PASSENGER_STAND.x;
      if (seconds < 34) return { x: x1 - pullAway(1 - (seconds - 26) / 8) * (x1 + 12), y: .22, z: 3, heading: { hx: 1, hz: 0 } };
      if (housed) return ground(rollIn(seconds - 34));
      // in the open it turns on the spot, ready to leave again
      const a = Math.min(1, (seconds - 34) / 5) * Math.PI; return { ...PASSENGER_STAND, heading: { hx: Math.cos(a), hz: -Math.sin(a) } };
    }
    return parked();
  };
  const world = (p: Spot) => new Vector3(AIRPORT_AT.x + p.x, AIRPORT_AT.y + p.y, AIRPORT_AT.z + p.z);
  const seconds = phase === 'returning' ? (now - mission!.arrivesAt) / 1000 + PASSENGER_RETURN_SECONDS : elapsed;
  const spot = point(seconds), at = world(spot), ahead = spot.heading ? at.clone().add(new Vector3(spot.heading.hx, 0, spot.heading.hz)) : world(point(seconds + .04));
  // a trip that has just ended counts before the save has filed it as the latest arrival
  const ended = mission && now >= mission.arrivesAt ? mission : latest, home = ended ? (now - ended.arrivesAt) / 1000 : Infinity;
  const tug = !housed ? null : phase === 'departing' ? tugPose('leaving', seconds) : phase === 'parked' ? tugPose('home', Math.max(0, home)) : tugPose('away', 0);
  return { phase, visible: phase !== 'away' && (!!mission || !!latest), at, ahead, tug };
}
