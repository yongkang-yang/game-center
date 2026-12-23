import assert from 'node:assert/strict';
import { isWateringRain } from '../src/sim';
import { previewDate } from '../src/preview-date';
import { dayMinutes, noonAltitude } from '../src/solar';
import { SOLAR_TERMS, daylightText, nextTerm, sunLongitude, termFor } from '../src/solar-terms';
import { sunPeak } from '../src/scene/sky-light';

const HOUR = 3_600_000, DAY = 24 * HOUR, name = (i: number) => SOLAR_TERMS[i].name;
assert.equal(new Set(SOLAR_TERMS.map(t => t.name)).size, 24);

// Published instants (UTC), to within half an hour.
for (const [term, at] of [
  ['春分', Date.UTC(2024, 2, 20, 3, 6)], ['立春', Date.UTC(2025, 1, 3, 14, 10)], ['夏至', Date.UTC(2025, 5, 21, 2, 42)], ['冬至', Date.UTC(2025, 11, 21, 15, 3)],
  ['冬至', Date.UTC(2026, 11, 21, 20, 50)], ['春分', Date.UTC(2027, 2, 20, 20, 25)], ['夏至', Date.UTC(2027, 5, 21, 14, 11)], ['秋分', Date.UTC(2027, 8, 23, 6, 2)],
] as [string, number][]) {
  const found = nextTerm(at - 3 * DAY);
  assert.equal(name(found.index), term);
  assert.ok(Math.abs(found.at - at) < HOUR / 2, `${term}: ${new Date(found.at).toISOString()}`);
}

// Over three years the terms come in order, about two weeks apart, each with the sun on its own longitude.
let last = nextTerm(Date.UTC(2026, 0, 1));
for (let i = 0; i < 72; i++) {
  const next = nextTerm(last.at + HOUR), gap = (next.at - last.at) / DAY;
  assert.equal(next.index, (last.index + 1) % 24);
  assert.ok(gap > 14.5 && gap < 16, `gap ${gap}`);
  assert.ok(Math.abs(((sunLongitude(next.at) - next.index * 15 + 540) % 360) - 180) < .01);
  last = next;
}

// The term belongs to the garden's own day, all day long: this solstice is the 21st in Rotterdam and the 22nd in Beijing.
const days = (hours: number) => (t: number) => Math.floor((t + hours * HOUR) / DAY), local = (hours: number, d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h, m) - hours * HOUR;
for (const [hours, d] of [[1, 21], [8, 22]]) {
  for (const h of [0, 12, 23]) { const t = termFor(local(hours, d, h, 30), days(hours)); assert.equal(t.term.name, '冬至'); assert.equal(t.days, 0, `UTC+${hours}, ${h}:30`); }
  assert.deepEqual([termFor(local(hours, d - 1, 23, 59), days(hours))].map(t => [t.term.name, t.days]), [['冬至', 1]]);
  assert.equal(termFor(local(hours, d + 1, 0), days(hours)).term.name, '小寒');
}
// every year has each term on exactly one day
const seen = new Map<string, number>();
for (let t = Date.UTC(2027, 0, 1, 11); t < Date.UTC(2028, 0, 1); t += DAY) { const s = termFor(t, days(1)); if (!s.days) seen.set(s.term.name, (seen.get(s.term.name) ?? 0) + 1); }
assert.equal(seen.size, 24); assert.ok([...seen.values()].every(n => n === 1));

// A term's own sky is only for the eye, so it is never a kind that waters the beds.
for (const t of SOLAR_TERMS) assert.ok(!isWateringRain(t.sky), t.name);

// The sun: highest and longest at midsummer, lowest and shortest at midwinter, and the scene follows without a jump.
const lat = 51.92, lon = 4.48, at = (m: number, d: number) => new Date(Date.UTC(2027, m - 1, d, 11));
assert.ok(Math.abs(noonAltitude(lat, at(6, 21)) - 61.5) < .5); assert.ok(Math.abs(noonAltitude(lat, at(12, 22)) - 14.6) < .5); assert.ok(Math.abs(noonAltitude(lat, at(3, 21)) - 38.1) < 1);
let longest = 0, high = 0, before = sunPeak(noonAltitude(lat, at(1, 1)));
const light: number[] = [];
for (let i = 0; i < 365; i++) {
  const d = new Date(at(1, 1).getTime() + i * DAY), m = dayMinutes(lat, lon, d)!, p = sunPeak(noonAltitude(lat, d));
  light.push(m); if (m > light[longest]) longest = i; high = Math.max(high, p);
  assert.ok(Math.abs(p - before) < .01, 'the scene sun never jumps from one day to the next'); before = p;
}
assert.ok(Math.abs(longest - 171) <= 2, `longest day ${longest}`);
assert.equal(high, sunPeak(noonAltitude(lat, new Date(at(1, 1).getTime() + longest * DAY)))); 
assert.ok(sunPeak(-10) > .3 && sunPeak(90) < 1.3, 'stays inside a readable range anywhere on earth');

assert.equal(daylightText(1002, 1001.9, '夏至'), '白天 16 小时 42 分，全年最长');
assert.equal(daylightText(700, 696.2), '白天 11 小时 40 分，比昨天长 4 分钟');
assert.equal(daylightText(700, 703.8), '白天 11 小时 40 分，比昨天短 4 分钟');
assert.equal(daylightText(479.8, 479.7), '白天 8 小时 0 分');

assert.equal(previewDate('?date=2027-06-21')!.getDate(), 21); assert.equal(previewDate('?month=6')!.getMonth(), 5);
for (const junk of ['', '?date=2027-02-31', '?date=x', '?month=13', '?month=0', '?month=1.5']) assert.equal(previewDate(junk), null, junk);
console.log('solar terms ok');
