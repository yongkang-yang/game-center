import assert from 'node:assert/strict';
import { classify, weatherFrom, listStations, buienradarMeasurement } from '../src/weather';
import { newGarden, join, apply, applyAll, applyWeather, HOUR, petAge, petHungry, petGuards, GardenError, Weather, CRITTERS } from '../src/sim';

assert.equal(buienradarMeasurement('2026-10-17T15:00:00'), '2026-10-17T13:00:00.000Z');
assert.equal(buienradarMeasurement('2026-01-17T15:00:00'), '2026-01-17T14:00:00.000Z');
assert.equal(buienradarMeasurement('2026-10-17T15:00:00+02:00'), '2026-10-17T13:00:00.000Z');
assert.equal(buienradarMeasurement('2026-10-25T02:30:00'), '', 'ambiguous DST hour is not cargo-loss evidence');
assert.equal(buienradarMeasurement('2026-03-29T02:30:00'), '', 'nonexistent civil hour is rejected');
assert.equal(buienradarMeasurement(''), '');

// ---------- Buienradar parsing ----------
assert.equal(classify('Zwaar bewolkt met regen en kans op onweer', '', 2), 'thunder');
assert.equal(classify('Zwaar bewolkt en lichte sneeuwval', '', 0), 'snow');
assert.equal(classify('Natte sneeuw', '', 0), 'sleet');
assert.equal(classify('Zwaar bewolkt met zware regen', '', 5), 'heavy');
assert.equal(classify('Afwisselend bewolkt met lichte regen', '', 0.3), 'drizzle');
assert.equal(classify('Zwaar bewolkt met regen', '', 1.2), 'rain');
assert.equal(classify('Mist', '', 0), 'fog');
assert.equal(classify('Zwaar bewolkt', '', 0), 'cloudy');
assert.equal(classify('Mix van opklaringen en hoge bewolking', '', 0), 'partly');
assert.equal(classify('Zonnig', '', 0), 'clear');
assert.equal(classify('Helder', '', 0), 'clear');
assert.equal(classify('Vrijwel onbewolkt (zonnig/helder)', '', 0), 'clear');
assert.equal(classify('Afwisselend bewolkt met zonnige perioden', '', 0), 'partly');
assert.equal(classify('Licht bewolkt', '', 0), 'partly');
assert.equal(classify('', 'https://cdn.buienradar.nl/resources/images/icons/weather/30x30/q.png', null), 'heavy');
assert.equal(classify('', '', 0.2), 'drizzle');

const feed = {
  actual: {
    stationmeasurements: [
      { stationid: 6344, stationname: 'Meetstation Rotterdam', regio: 'Rotterdam', lat: 51.95, lon: 4.45, timestamp: '2026-10-14T15:00:00',
        weatherdescription: 'Zwaar bewolkt met lichte regen', iconurl: 'https://cdn.buienradar.nl/resources/images/icons/weather/30x30/m.png',
        temperature: 12.4, windspeed: 6.1, windgusts: 9.8, precipitation: 0.4 },
      { stationid: 6240, stationname: 'Meetstation Schiphol', regio: 'Amsterdam', lat: 52.3, lon: 4.77, weatherdescription: 'Zonnig', temperature: 13, windspeed: 4 },
      { stationid: 6330, stationname: 'Meetstation Hoek van Holland', regio: 'Hoek van Holland', lat: 51.98, lon: 4.1, temperature: 11.9 }, // no description
    ],
  },
};
const w = weatherFrom(feed, 51.92, 4.48, 1000)!;
assert.equal(w.station, 'Rotterdam');
assert.equal(w.kind, 'drizzle');
assert.equal(w.temp, 12.4);
assert.equal(weatherFrom(feed, 52.3, 4.8, 0)!.kind, 'clear');
assert.equal(weatherFrom({}, 52, 4, 0), null);
assert.deepEqual(listStations(feed).map((s) => s.name), ['Schiphol', 'Hoek van Holland', 'Rotterdam']); // sorted by region

// ---------- real rain waters the garden ----------
const t0 = Date.UTC(2026, 9, 14, 8);
const g = newGarden('w', { id: 'a', nick: 'a' }, t0, 120);
join(g, { id: 'b', nick: 'b' }, t0);
apply(g, { op: 'plant', plot: 0, species: 'tulip', seed: 1 }, 'a', t0);
assert(g.loc, 'weather on by default');
const rain: Weather = { kind: 'rain', desc: 'Regen', temp: 10, wind: 5, gust: 8, rain: 1, station: 'Rotterdam', at: t0 + HOUR, measured: '' };
applyWeather(g, rain, t0 + HOUR);
assert.equal(g.plots[0]!.wateredUntil, t0 + HOUR + (4 / 3) * HOUR, 'rain counts as one watering');
const until = g.plots[0]!.wateredUntil;
applyWeather(g, { ...rain, at: t0 + 2 * HOUR }, t0 + 2 * HOUR);
assert.equal(g.plots[0]!.wateredUntil, until, 'not again within 3 hours');
apply(g, { op: 'setLoc', loc: null }, 'a', t0);
assert.equal(g.loc, null);
assert.throws(() => apply(g, { op: 'setLoc', loc: { lat: 200, lon: 0, name: 'x' } }, 'a', t0), GardenError);

// ---------- the dog ----------
const d = newGarden('d', { id: 'a', nick: 'a' }, t0, 120);
join(d, { id: 'b', nick: 'b' }, t0);
assert.throws(() => apply(d, { op: 'feedPet' }, 'a', t0), /还没有小狗/);
apply(d, { op: 'adopt', name: '  旺财  ' }, 'a', t0);
assert.equal(d.pet!.name, '旺财');
assert.throws(() => apply(d, { op: 'adopt', name: 'x' }, 'b', t0), /已经有/);
assert.equal(petAge(d.pet!, t0).stage, 0);
assert.equal(petAge(d.pet!, t0 + 6 * 24 * HOUR).stage, 1);
assert.equal(petAge(d.pet!, t0 + 15 * 24 * HOUR).stage, 2);
const petals = d.petals;
apply(d, { op: 'petPet' }, 'b', t0);
assert.equal(d.petals, petals + 2, 'first pat of the day gives petals');
apply(d, { op: 'petPet' }, 'b', t0 + HOUR); // no cooldown any more
assert.equal(d.petals, petals + 2, 'later pats that day give no petals');
apply(d, { op: 'ball' }, 'a', t0);
apply(d, { op: 'feedPet' }, 'a', t0);
assert.throws(() => apply(d, { op: 'feedPet' }, 'a', t0), /今天已经喂过/);
assert(!petHungry(d, t0 + 35 * HOUR) && petHungry(d, t0 + 37 * HOUR));
assert.throws(() => apply(d, { op: 'ball' }, 'b', t0 + 37 * HOUR), /饿/);
apply(d, { op: 'feedPet' }, 'b', t0 + 37 * HOUR);
assert(petGuards(d, t0 + 50 * HOUR));

// A well-fed dog keeps critters out over many days; a hungry one doesn't.
const run = (fed: boolean) => {
  const x = newGarden('c', { id: 'a', nick: 'a' }, t0, 120);
  join(x, { id: 'b', nick: 'b' }, t0);
  apply(x, { op: 'adopt', name: 'Lucky' }, 'a', t0);
  let critters = 0, chases = 0;
  const chased = new Set<string>();
  for (let day = 0; day < 120; day++) {
    const t = t0 + day * 24 * HOUR;
    const acts: Parameters<typeof applyAll>[1] = [];
    for (let i = 0; i < 16; i++) if (!x.plots[i]) acts.push({ op: 'plant', plot: i, species: 'rose', seed: day * 16 + i });
    acts.push({ op: 'water', plots: [...Array(16).keys()] });
    if (x.plots.some((p) => p && p.bloomed)) acts.push({ op: 'harvest', plots: x.plots.map((p, i) => (p && p.bloomed ? i : -1)).filter((i) => i >= 0) });
    if (fed && (!x.pet || x.pet.fedUntil <= t + 12 * HOUR)) acts.push({ op: 'feedPet' });
    applyAll(x, acts, 'a', t);
    critters += x.problems.filter((p) => CRITTERS.includes(p.kind)).length;
    for (const h of x.happenings) if (h.kind === 'chase') chased.add(h.id);
    for (const p of [...x.problems]) apply(x, { op: 'fix', id: p.id }, 'a', t); // clear everything daily
  }
  chases = chased.size;
  return { critters, chases };
};
const fedRun = run(true), hungryRun = run(false);
console.log('dog fed:', fedRun, '| dog hungry:', hungryRun);
assert.equal(fedRun.critters, 0, 'fed dog: no critters get in');
assert(hungryRun.critters > 0, 'hungry dog: critters get in');
assert(fedRun.chases > 0, 'fed dog: chases them off');

console.log('garden weather + pet tests passed');
