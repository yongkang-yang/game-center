import { AIRPORT_AT } from './islands.js';
// Presentation only: replaying this path never creates a voyage, cargo, reward or discovery.
export const FLIGHT_SECONDS = 90;
export interface FlightPoint { x: number; y: number; z: number }
export type FlightPhase = 'approach' | 'landing' | 'taxi' | 'takeoff' | 'transfer' | 'circuit' | 'departed';
export function inauguralFlight(seconds: number): { at: FlightPoint; ahead: FlightPoint; phase: FlightPhase; visible: boolean } {
  const airport = (x: number, y: number, z = 0): FlightPoint => ({ x: AIRPORT_AT.x + x, y: AIRPORT_AT.y + y, z: AIRPORT_AT.z + z });
  const point = (s: number): FlightPoint => {
    if (s < 12) { const t = Math.max(0, s) / 12; return airport(-48 + t * 34, 13 - t * 12.78); }
    if (s < 23) { const t = (s - 12) / 11; return airport(-14 + t * 26, .22); }
    if (s < 25) { const a = (s - 23) / 2 * Math.PI; return airport(12 + Math.sin(a) * 1.5, .22, 1.5 - Math.cos(a) * 1.5); }
    if (s < 31) { const t = (s - 25) / 6; return airport(12 - t * 24, .22, 3); }
    if (s < 33) { const a = (s - 31) / 2 * Math.PI; return airport(-12 - Math.sin(a) * 1.5, .22, 1.5 + Math.cos(a) * 1.5); }
    if (s < 46) { const t = (s - 33) / 13; return airport(-12 + t * 52, .22 + Math.max(0, t - .35) ** 2 * 42); }
    if (s < 60) { const t = (s - 46) / 14; return { x: (AIRPORT_AT.x + 40) * (1 - t) + 18 * t, y: (AIRPORT_AT.y + 17.965) * (1 - t) + 15 * t, z: AIRPORT_AT.z * (1 - t) }; }
    const a = Math.min(1, (s - 60) / 30) * Math.PI * 2;
    return { x: Math.cos(a) * 18, y: 15 + Math.sin(a) * 1.4, z: Math.sin(a) * 18 };
  };
  const phase: FlightPhase = seconds < 12 ? 'approach' : seconds < 23 ? 'landing' : seconds < 33 ? 'taxi' : seconds < 46 ? 'takeoff' : seconds < 60 ? 'transfer' : seconds < 90 ? 'circuit' : 'departed';
  return { at: point(seconds), ahead: point(seconds + .04), phase, visible: seconds >= 0 && seconds < FLIGHT_SECONDS };
}
