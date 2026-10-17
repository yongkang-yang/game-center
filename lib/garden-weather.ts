// A fetched observation belongs to the location that requested it. Recheck inside the row CAS:
// a second member may change/disable weather while the network request is in flight.
import { applyWeather, type Garden, type Loc, type Weather } from '../games/garden/src/sim.js';
import { weatherFrom } from '../games/garden/src/weather.js';
import { buienradarFeed } from './buienradar.js';

const WEATHER_TTL = 10 * 60_000;
export const weatherStale = (g: Garden, now: number) => !!g.loc && (!g.weather || now - g.weather.at > WEATHER_TTL);
export interface PendingWeather { location: Pick<Loc, 'lat' | 'lon'>; weather: Weather }

export async function freshGardenWeather(g: Garden, now: number): Promise<PendingWeather | null> {
  if (!g.loc || !weatherStale(g, now)) return null;
  const location = { lat: g.loc.lat, lon: g.loc.lon };
  try {
    const feed = await buienradarFeed();
    if (!feed) return null;
    const weather = weatherFrom(feed, location.lat, location.lon, now);
    return weather ? { location, weather } : null;
  } catch { return null; }
}

export function commitGardenWeather(g: Garden, pending: PendingWeather | null, now: number) {
  if (!pending || !g.loc || !weatherStale(g, now)
    || g.loc.lat !== pending.location.lat || g.loc.lon !== pending.location.lon) return;
  applyWeather(g, { ...pending.weather, at: now }, now);
}
