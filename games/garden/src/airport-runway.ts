// Passenger and resource aircraft are distinct, but share the airport's short runway windows.
import type { Garden } from './sim.js';
/** Longer than one departure and one arrival together, so the two aircraft are never on or near the runway at once. */
export const RUNWAY_WINDOW_MS = 100_000;
export const AIRPORT_CARGO = 'airport-cargo';
/** Delay a prospective cargo airport movement without changing its in-flight arrival time. */
export function cargoRunwayReadyAt(g: Garden, now: number, flightToAirport: number) {
  const m = g.airport?.mission, last = g.airport?.lastArrival;
  const times = [...(m ? [m.departedAt, m.arrivesAt] : []), ...(last ? [last.arrivesAt] : [])];
  let ready = now;
  for (const t of times.sort((a, b) => a - b)) {
    const event = ready + flightToAirport;
    if (event >= t - RUNWAY_WINDOW_MS && event < t + RUNWAY_WINDOW_MS) ready = t + RUNWAY_WINDOW_MS - flightToAirport;
  }
  return ready;
}
/** A passenger request never charges while a previously committed cargo movement owns the runway. */
export function passengerRunwayReadyAt(g: Garden, now: number) {
  let ready = now;
  const events = g.freight?.voyages.flatMap(v => v.route.vehicle !== 'cargo-plane' ? []
    : [...(v.route.from === AIRPORT_CARGO ? [v.departedAt] : []), ...(v.route.to === AIRPORT_CARGO ? [v.arrivesAt] : [])]) ?? [];
  for (const t of events.sort((a, b) => a - b)) if (ready >= t - RUNWAY_WINDOW_MS && ready < t + RUNWAY_WINDOW_MS) ready = t + RUNWAY_WINDOW_MS;
  return ready;
}
