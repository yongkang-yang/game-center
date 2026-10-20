// Buienradar (https://data.buienradar.nl/2.0/feed/json) → the garden's weather.
// Pure functions so the API and tests share them; the API does the fetching and caching.
import type { Weather, WeatherKind } from './sim';

export const BUIENRADAR_URL = 'https://data.buienradar.nl/2.0/feed/json';

export interface Station { id: number; name: string; lat: number; lon: number; region: string }
interface RawStation {
  stationid?: number; stationname?: string; regio?: string; lat?: number; lon?: number; timestamp?: string;
  weatherdescription?: string; iconurl?: string; temperature?: number | null; windspeed?: number | null; windgusts?: number | null;
  precipitation?: number | null; rainFallLastHour?: number | null; visibility?: number | null;
}

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const stationsOf = (feed: unknown): RawStation[] => {
  const list = (feed as { actual?: { stationmeasurements?: RawStation[] } })?.actual?.stationmeasurements;
  return Array.isArray(list) ? list.filter((s) => typeof s?.lat === 'number' && typeof s?.lon === 'number') : [];
};
const dist = (a: { lat: number; lon: number }, lat: number, lon: number) => {
  const dx = (a.lon - lon) * Math.cos((lat * Math.PI) / 180), dy = a.lat - lat;
  return dx * dx + dy * dy;
};

export function listStations(feed: unknown): Station[] {
  return stationsOf(feed)
    .map((s) => ({ id: s.stationid ?? 0, name: cleanName(s.stationname ?? ''), lat: s.lat!, lon: s.lon!, region: s.regio ?? '' }))
    .sort((a, b) => a.region.localeCompare(b.region));
}
const cleanName = (n: string) => n.replace(/^Meetstation\s+/i, '');

/** Buienradar station timestamps without an offset are Dutch civil time, NOT the function host's zone.
 * Reject the ambiguous hour at the autumn DST switch instead of guessing evidence for a cargo loss. */
export function buienradarMeasurement(value: string): string {
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const at = Date.parse(value); return Number.isFinite(at) ? new Date(at).toISOString() : '';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(value);
  if (!match) return '';
  const [, year, month, day, hour, minute, second, ms = '0'] = match;
  const civil = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second, +ms.padEnd(3, '0'));
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const candidates = [60, 120].map((offset) => civil - offset * 60_000).filter((at) => {
    const parts = Object.fromEntries(formatter.formatToParts(at).map((p) => [p.type, p.value]));
    return parts.year === year && parts.month === month && parts.day === day && parts.hour === hour && parts.minute === minute && parts.second === second;
  });
  return candidates.length === 1 ? new Date(candidates[0]).toISOString() : '';
}

/**
 * Buienradar's icon letters (iconurl ends in e.g. ".../30x30/q.png"), as documented by its users:
 * a/aa clear · b/j/o/r partly cloudy · c/p cloudy · d/n fog · f/h/k drizzle-showers · l/q rain (q heavy)
 * g/s thunder · i/u/t snow · v sleet · w winter mix · m light rain.
 */
const ICONS: Record<string, WeatherKind> = {
  // BD-334: partly/cloudy icons play as clear.
  // a: 'clear', aa: 'clear', b: 'partly', bb: 'partly', j: 'partly', jj: 'partly', o: 'partly', oo: 'partly', r: 'partly', rr: 'partly',
  // c: 'cloudy', cc: 'cloudy', p: 'cloudy', pp: 'cloudy',
  a: 'clear', aa: 'clear', b: 'clear', bb: 'clear', j: 'clear', jj: 'clear', o: 'clear', oo: 'clear', r: 'clear', rr: 'clear',
  c: 'clear', cc: 'clear', p: 'clear', pp: 'clear',
  d: 'fog', dd: 'fog', n: 'fog', nn: 'fog',
  f: 'drizzle', ff: 'drizzle', h: 'drizzle', hh: 'drizzle', k: 'drizzle', kk: 'drizzle', m: 'rain', mm: 'rain',
  l: 'rain', ll: 'rain', q: 'heavy', qq: 'heavy', g: 'thunder', gg: 'thunder', s: 'thunder', ss: 'thunder',
  i: 'snow', ii: 'snow', u: 'snow', uu: 'snow', t: 'snow', tt: 'snow', v: 'sleet', vv: 'sleet', w: 'sleet', ww: 'sleet',
};

/** Decides the weather from the Dutch description first (most specific), then the icon, then the rain gauge. */
export function classify(desc: string, icon: string, rain: number | null): WeatherKind {
  const d = desc.toLowerCase();
  if (/onweer|bliksem/.test(d)) return 'thunder';
  if (/hagel/.test(d)) return 'hail';
  if (/natte sneeuw|ijzel|winterse neerslag|sneeuw.*regen|regen.*sneeuw/.test(d)) return 'sleet';
  if (/sneeuw/.test(d)) return 'snow';
  if (/zware (regen|buien)|stortbui|zware neerslag|veel regen/.test(d)) return 'heavy';
  if (/motregen|lichte regen|lichte bui|kans op (een )?(bui|regen)|enkele buien/.test(d)) return 'drizzle';
  if (/regen|bui/.test(d)) return 'rain';
  if (/mist|nevel/.test(d)) return 'fog';
  // careful: "onbewolkt" (cloudless) contains "bewolkt" (cloudy)
  // BD-334: partly/cloudy are switched off, so those descriptions play as clear.
  // if (/opklaring|half bewolkt|licht bewolkt|afwisselend|wolkenvelden|perioden/.test(d)) return 'partly';
  if (/opklaring|half bewolkt|licht bewolkt|afwisselend|wolkenvelden|perioden/.test(d)) return 'clear';
  if (/onbewolkt|wolkenloos|zonnig|helder/.test(d)) return 'clear';
  // if (/zwaar bewolkt|geheel bewolkt|betrokken|bewolkt/.test(d)) return 'cloudy';
  if (/zwaar bewolkt|geheel bewolkt|betrokken|bewolkt/.test(d)) return 'clear';
  if (/zon/.test(d)) return 'clear';
  const letter = /\/([a-z]{1,2})\.png/i.exec(icon)?.[1]?.toLowerCase() ?? '';
  const k = ICONS[letter];
  if (k) return k;
  if (rain !== null && rain > 0) return rain > 4 ? 'heavy' : rain > 0.6 ? 'rain' : 'drizzle';
  // return 'partly';
  return 'clear';
}

/** The measurement of the station nearest to (lat, lon), as the garden's Weather. */
export function weatherFrom(feed: unknown, lat: number, lon: number, now: number): Weather | null {
  const list = stationsOf(feed);
  if (!list.length) return null;
  // nearest station that actually reports a description (some only measure wind/temperature)
  const sorted = [...list].sort((a, b) => dist(a as never, lat, lon) - dist(b as never, lat, lon));
  const s = sorted.find((x) => x.weatherdescription) ?? sorted[0];
  const near = sorted.slice(0, 4);
  const pick = <K extends keyof RawStation>(k: K) => num(s[k]) ?? near.map((x) => num(x[k])).find((v) => v !== null) ?? null;
  const rain = pick('precipitation') ?? pick('rainFallLastHour');
  const desc = s.weatherdescription ?? '';
  return {
    kind: classify(desc, s.iconurl ?? '', rain),
    desc,
    temp: pick('temperature'),
    wind: pick('windspeed'),
    gust: pick('windgusts'),
    rain,
    station: cleanName(s.stationname ?? ''),
    at: now,
    measured: buienradarMeasurement(s.timestamp ?? ''),
  };
}

export const WEATHER_NAMES: Record<WeatherKind, string> = {
  // BD-334: partly: '多云', cloudy: '阴' are switched off.
  clear: '晴', fog: '雾', drizzle: '小雨', rain: '雨', heavy: '大雨',
  thunder: '雷暴', snow: '雪', sleet: '雨夹雪', hail: '冰雹',
};
export const WEATHER_ICONS: Record<WeatherKind, string> = {
  // BD-334: partly: '⛅', cloudy: '☁' are switched off.
  clear: '☀', fog: '🌫', drizzle: '🌦', rain: '🌧', heavy: '🌧', thunder: '⛈', snow: '❄', sleet: '🌨', hail: '🌨',
};

/** Weather saved before BD-334 can still say 'partly' or 'cloudy'; those two now play as clear. */
export const playableWeather = <K extends string | null>(kind: K): K | 'clear' =>
  (kind as string) === 'partly' || (kind as string) === 'cloudy' ? 'clear' : kind;

/** The ?w= preview override: legacy partly/cloudy play as clear, and anything unknown is ignored
 * instead of breaking the scene (OVERCAST/FOG lookups would go undefined). */
export const forcedWeatherKind = (param: string | null): WeatherKind | null => {
  if (!param) return null;
  const k = playableWeather(param);
  return k in WEATHER_NAMES ? (k as WeatherKind) : null;
};
