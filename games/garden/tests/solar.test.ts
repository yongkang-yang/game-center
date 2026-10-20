import assert from 'node:assert/strict';
import { solarUTC, solarTimes } from '../src/solar';

// Reference values are the published times for each place and date, in UTC minutes.
// The approximation may sit a few minutes off the almanac, so assertions use ranges.
const OCT20 = new Date(Date.UTC(2026, 9, 20)), DEC21 = new Date(Date.UTC(2026, 11, 21)), JUN21 = new Date(Date.UTC(2026, 5, 21));

// Amsterdam, 20 Oct 2026: sunrise 08:13 CEST (373 min UTC), sunset 18:38 CEST (998 min UTC)
const amsOct = solarUTC(52.37, 4.9, OCT20)!;
assert.ok(amsOct.sunriseMin >= 365 && amsOct.sunriseMin <= 385, `Amsterdam Oct sunrise ${amsOct.sunriseMin}`);
assert.ok(amsOct.sunsetMin >= 990 && amsOct.sunsetMin <= 1010, `Amsterdam Oct sunset ${amsOct.sunsetMin}`);

// Amsterdam, 21 Dec 2026: sunrise 08:48 CET (468 min UTC), sunset 16:29 CET (929 min UTC) - a 7h41m day
const amsDec = solarUTC(52.37, 4.9, DEC21)!;
assert.ok(amsDec.sunriseMin >= 460 && amsDec.sunriseMin <= 480, `Amsterdam Dec sunrise ${amsDec.sunriseMin}`);
assert.ok(amsDec.sunsetMin >= 920 && amsDec.sunsetMin <= 940, `Amsterdam Dec sunset ${amsDec.sunsetMin}`);
assert.ok(amsDec.sunsetMin - amsDec.sunriseMin > 6 * 60 && amsDec.sunsetMin - amsDec.sunriseMin < 9 * 60, 'short winter day');

// Amsterdam, 21 Jun 2026: sunrise 05:17 CEST (197 min UTC), sunset 22:06 CEST (1206 min UTC) - a 16h49m day
const amsJun = solarUTC(52.37, 4.9, JUN21)!;
assert.ok(amsJun.sunriseMin >= 190 && amsJun.sunriseMin <= 210, `Amsterdam Jun sunrise ${amsJun.sunriseMin}`);
assert.ok(amsJun.sunsetMin >= 1195 && amsJun.sunsetMin <= 1215, `Amsterdam Jun sunset ${amsJun.sunsetMin}`);

// Singapore, 20 Oct 2026: sunrise 06:47 +08 (previous-day UTC, negative minutes), sunset 18:52 +08 (652 min UTC)
const sin = solarUTC(1.35, 103.8, OCT20)!;
assert.ok(sin.sunsetMin - sin.sunriseMin > 11.5 * 60 && sin.sunsetMin - sin.sunriseMin < 12.5 * 60, 'equatorial day is about 12 h');
assert.ok(sin.sunsetMin >= 645 && sin.sunsetMin <= 660, `Singapore sunset ${sin.sunsetMin}`);

// Polar day and night both report null so callers keep fixed hours
assert.equal(solarUTC(80, 0, DEC21), null, 'polar night');
assert.equal(solarUTC(80, 0, JUN21), null, 'midnight sun');

// solarTimes: missing or junk locations fall back, polar falls back
assert.equal(solarTimes(null, null), null);
assert.equal(solarTimes(52.37, Number.NaN), null);
assert.equal(solarTimes(80, 0, DEC21), null);

// A real location gives ordered times inside the civil day on the viewer's clock
const local = solarTimes(52.37, 4.9, OCT20)!;
assert.ok(local.sunrise > 0 && local.sunrise < 24 && local.sunset > local.sunrise && local.sunset < 24, 'ordered local hours');

console.log('garden solar tests passed');
