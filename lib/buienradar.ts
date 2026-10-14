// Fetches the Buienradar feed (all Dutch stations in one JSON) with a 10-minute in-memory cache per function instance.
import { BUIENRADAR_URL } from '../games/garden/src/weather.js';

let cached: { at: number; feed: unknown } | null = null;
let inflight: Promise<unknown> | null = null;
const TTL = 10 * 60_000;

export async function buienradarFeed(): Promise<unknown | null> {
  if (cached && Date.now() - cached.at < TTL) return cached.feed;
  inflight ??= (async () => {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      const res = await fetch(BUIENRADAR_URL, { signal: ctl.signal, headers: { accept: 'application/json' } });
      clearTimeout(t);
      if (!res.ok) throw new Error(`buienradar ${res.status}`);
      const feed = await res.json();
      cached = { at: Date.now(), feed };
      return feed;
    } catch (e) {
      console.warn('[buienradar]', (e as Error).message);
      return cached?.feed ?? null; // stale is better than nothing
    } finally { inflight = null; }
  })();
  return inflight;
}
