import { AIRPORT_AT } from './islands.js';
// Presentation only: replaying this path never creates a voyage, cargo, reward or discovery.
// Layout D: the runway lies east-west with its cargo end (east) toward the industrial port. The plane
// approaches from the far west, lands rolling east, turns at the cargo end and takes off heading west,
// away from the manor; only then does it climb round and circle the main island once at altitude.
export const FLIGHT_SECONDS = 112;
export interface FlightPoint { x: number; y: number; z: number }
export type FlightPhase = 'approach' | 'landing' | 'taxi' | 'takeoff' | 'transfer' | 'circuit' | 'outbound' | 'departed';
/** Phase start times, in seconds; `departed` begins at FLIGHT_SECONDS. */
export const FLIGHT_PHASES: [FlightPhase, number][] = [['approach', 0], ['landing', 12], ['taxi', 23], ['takeoff', 33], ['transfer', 46], ['circuit', 66], ['outbound', 96]];
/**
 * Circuit round the main island, world metres. Centred a little behind the manor and kept low (its
 * tallest scenery is under 5 m) so most of the loop stays inside the default home framing.
 */
export const CIRCUIT = { x: 0, z: -4, radius: 16, y: 8.5 } as const;
const TURN = 8;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};
export function inauguralFlight(seconds: number): { at: FlightPoint; ahead: FlightPoint; phase: FlightPhase; visible: boolean } {
  const airport = (x: number, y: number, z = 0): FlightPoint => ({ x: AIRPORT_AT.x + x, y: AIRPORT_AT.y + y, z: AIRPORT_AT.z + z });
  const climbed = airport(-54, .22 + .65 ** 2 * 42);
  const point = (s: number): FlightPoint => {
    if (s < 12) { const t = Math.max(0, s) / 12; return airport(-66 + t * 50, 13 - t * 12.78); }
    if (s < 23) { const t = (s - 12) / 11; return airport(-16 + 28 * (1 - (1 - t) ** 2), .22); }
    if (s < 25) { const a = (s - 23) / 2 * Math.PI; return airport(12 + Math.sin(a) * 1.5, .22, 1.5 - Math.cos(a) * 1.5); }
    if (s < 31) { const t = (s - 25) / 6; return airport(12 - t * 6, .22, 1.5 + Math.cos(t * Math.PI) * 1.5); }
    if (s < 33) { const t = (s - 31) / 2; return airport(6 - t * 2, .22); }
    if (s < 46) { const t = (s - 33) / 13; return airport(4 - t * 58, .22 + Math.max(0, t - .35) ** 2 * 42); }
    if (s < 52) {
      // A climbing half turn to the south (between the beach island and the port, well above both).
      const a = (s - 46) / 6 * Math.PI;
      return { x: climbed.x - Math.sin(a) * TURN, y: climbed.y + (s - 46) * .05, z: climbed.z + TURN - Math.cos(a) * TURN };
    }
    if (s < 66) {
      // Cruise east, easing onto the circuit at its northern point so the heading never snaps.
      const t = (s - 52) / 14, x0 = climbed.x, z0 = climbed.z + 2 * TURN, y0 = climbed.y + .3;
      const north = CIRCUIT.z - CIRCUIT.radius;
      return { x: cubic(x0, x0 + 45, CIRCUIT.x - 45, CIRCUIT.x, t), y: lerp(y0, CIRCUIT.y, t), z: cubic(z0, z0, north, north, t) };
    }
    if (s < 96) {
      const a = -Math.PI / 2 + (s - 66) / 30 * Math.PI * 2;
      return { x: CIRCUIT.x + Math.cos(a) * CIRCUIT.radius, y: CIRCUIT.y + Math.sin((s - 66) / 30 * Math.PI * 2) * 1.4, z: CIRCUIT.z + Math.sin(a) * CIRCUIT.radius };
    }
    // Climb out east into the distance before the visual ends.
    const t = (s - 96) / (FLIGHT_SECONDS - 96);
    return { x: CIRCUIT.x + t * 90, y: CIRCUIT.y + t * t * 36, z: CIRCUIT.z - CIRCUIT.radius - t * 20 };
  };
  const phase = seconds >= FLIGHT_SECONDS ? 'departed' : [...FLIGHT_PHASES].reverse().find(([, from]) => seconds >= from)?.[0] ?? 'approach';
  return { at: point(seconds), ahead: point(seconds + .04), phase, visible: seconds >= 0 && seconds < FLIGHT_SECONDS };
}
