// Passenger presentation follows the saved mission clock and never settles rewards or cargo.
import { Vector3 } from 'three';
import type { AirportMission } from './airport-operations';
import { AIRPORT_AT } from './islands';

export const PASSENGER_STAND = { x: 12, y: .22, z: 3 };
export const PASSENGER_DEPART_SECONDS = 40, PASSENGER_RETURN_SECONDS = 34;
export function passengerFlight(mission: AirportMission | undefined, latest: AirportMission | undefined, now: number) {
  const world = (x: number, y: number, z: number) => new Vector3(AIRPORT_AT.x + x, AIRPORT_AT.y + y, AIRPORT_AT.z + z);
  const parked = () => world(PASSENGER_STAND.x, PASSENGER_STAND.y, PASSENGER_STAND.z);
  const elapsed = mission ? (now - mission.departedAt) / 1000 : Infinity;
  const returning = mission && now >= mission.arrivesAt - PASSENGER_RETURN_SECONDS * 1000 && now < mission.arrivesAt;
  const departing = mission && elapsed >= 0 && elapsed < PASSENGER_DEPART_SECONDS && !returning;
  const phase = returning ? 'returning' : departing ? 'departing' : mission && now < mission.arrivesAt ? 'away' : 'parked';
  const point = (seconds: number) => {
    if (phase === 'departing') {
      if (seconds < 10) return world(12 - Math.max(0, seconds) / 10 * 24, .22, 3);
      if (seconds < 13) { const a = (seconds - 10) / 3 * Math.PI; return world(-12 - Math.sin(a) * 1.5, .22, 1.5 + Math.cos(a) * 1.5); }
      if (seconds < 17) return world(-12 + (seconds - 13) / 4 * 8, .22, 0);
      if (seconds < 30) { const t = (seconds - 17) / 13; return world(-4 + t * 58, .22 + Math.max(0, t - .35) ** 2 * 42, 0); }
      return world(54 + (seconds - 30) * 5, 17.965 + (seconds - 30) * 2, 0);
    }
    if (phase === 'returning') {
      if (seconds < 12) { const t = Math.max(0, seconds) / 12; return world(66 - t * 50, 13 - t * 12.78, 0); }
      if (seconds < 23) { const t = (seconds - 12) / 11; return world(16 - 28 * (1 - (1 - t) ** 2), .22, 0); }
      if (seconds < 26) { const a = (seconds - 23) / 3 * Math.PI; return world(-12 - Math.sin(a) * 1.5, .22, 1.5 - Math.cos(a) * 1.5); }
      return world(-12 + Math.min(1, (seconds - 26) / 8) * 24, .22, 3);
    }
    return parked();
  };
  const seconds = phase === 'returning' ? (now - mission!.arrivesAt) / 1000 + PASSENGER_RETURN_SECONDS : elapsed;
  return { phase, visible: phase !== 'away' && (!!mission || !!latest), at: point(seconds), ahead: point(seconds + .04) };
}
