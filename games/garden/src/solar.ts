// Sunrise and sunset for the garden's location, from the standard NOAA solar approximation.
// Pure functions so the scene and tests share them. No network: the garden already knows its
// lat/lon from the weather location (sim.ts Loc), and the sun math runs locally.

export interface Solar { sunrise: number; sunset: number } // local civil hours, e.g. 18.25 = 18:15

const RAD = Math.PI / 180;

/** The sun's angle in the year (radians) on `date`. */
const yearAngle = (date: Date) => ((2 * Math.PI) / 365) * (Math.floor((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000) - 1);
/** How far north of the equator the sun stands (radians). */
const declination = (g: number) => 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);

/** The sun's height at noon, in degrees above the horizon (below 0 in polar night). */
export const noonAltitude = (lat: number, date: Date) => 90 - Math.abs(lat - declination(yearAngle(date)) / RAD);

/** Minutes between sunrise and sunset, or null where the sun does not rise or set that day. */
export function dayMinutes(lat: number, lon: number, date: Date): number | null {
  const s = solarUTC(lat, lon, date);
  return s && s.sunsetMin - s.sunriseMin;
}

/** UTC minutes of sunrise/sunset at (lat, lon) on `date`, or null during polar night / midnight sun. */
export function solarUTC(lat: number, lon: number, date: Date): { sunriseMin: number; sunsetMin: number } | null {
  const g = yearAngle(date);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = declination(g);
  const cosH = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
  if (cosH > 1 || cosH < -1) return null; // the sun never rises / never sets today
  const h = Math.acos(cosH) / RAD;
  return { sunriseMin: 720 - 4 * (lon + h) - eqtime, sunsetMin: 720 - 4 * (lon - h) - eqtime };
}

/**
 * Sunrise/sunset as local civil hours on the viewer's clock (the same basis as Date.getHours()).
 * null without a usable location, in polar day/night, or when the times fall outside this civil day
 * (a garden far from the viewer's timezone) - the caller then keeps its fixed hours.
 */
export function solarTimes(lat: number | null | undefined, lon: number | null | undefined, date = new Date()): Solar | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const utc = solarUTC(lat, lon, date);
  if (!utc) return null;
  const offsetMin = -date.getTimezoneOffset();
  const sunrise = (utc.sunriseMin + offsetMin) / 60, sunset = (utc.sunsetMin + offsetMin) / 60;
  if (!(sunrise > 0 && sunrise < 24 && sunset > sunrise && sunset < 24)) return null;
  return { sunrise, sunset };
}
