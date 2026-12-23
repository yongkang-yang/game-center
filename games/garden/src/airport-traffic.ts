// The opening flight can be watched again at any time, but it is only a picture: it never takes the runway from an
// aircraft that is really about to use it.
import type { Garden } from './sim';
import { PASSENGER_DEPART_SECONDS, PASSENGER_RETURN_SECONDS } from './airport-passenger-flight';
import { flightWindow } from './tropical-flight';
import { TROPICAL_LINE } from './tropical-island';

/** The replay is on or near the runway for its first minute; after that it is high above the manor. */
export const REPLAY_RUNWAY_MS = 60_000;
/** When a replay asked for now may start: at once, or when the movement in its way is over. */
export function replayReadyAt(g: Garden, now: number) {
  const m = g.airport?.mission, line = g.freight?.lines?.[TROPICAL_LINE];
  const busy = [
    ...(m ? [{ from: m.departedAt, to: m.departedAt + PASSENGER_DEPART_SECONDS * 1000 }, { from: m.arrivesAt - PASSENGER_RETURN_SECONDS * 1000, to: m.arrivesAt }] : []),
    ...(g.freight?.voyages ?? []).filter(v => v.route.vehicle === 'cargo-plane' && v.arrivesAt > now).map(flightWindow),
    // the next cargo departure, once it is due
    ...(line && !line.voyage && line.readyAt > now ? [{ from: line.readyAt, to: line.readyAt + 50_000 }] : []),
  ].sort((a, b) => a.from - b.from);
  let ready = now;
  for (const w of busy) if (w.from < ready + REPLAY_RUNWAY_MS && w.to > ready) ready = w.to;
  return ready;
}
