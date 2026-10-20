import assert from 'node:assert/strict';
import { classify, playableWeather, forcedWeatherKind, weatherFrom, listStations, buienradarMeasurement, WEATHER_NAMES, WEATHER_ICONS } from '../src/weather';
import { newGarden, join, apply, applyAll, applyWeather, needsWaterFrom, raining, isWet, waterHours, HOUR, petAge, petHungry, petGuards, GardenError, Weather, CRITTERS } from '../src/sim';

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
// BD-334: cloudy/partly are switched off and play as clear
// assert.equal(classify('Zwaar bewolkt', '', 0), 'cloudy');
assert.equal(classify('Zwaar bewolkt', '', 0), 'clear');
// assert.equal(classify('Mix van opklaringen en hoge bewolking', '', 0), 'partly');
assert.equal(classify('Mix van opklaringen en hoge bewolking', '', 0), 'clear');
assert.equal(classify('Zonnig', '', 0), 'clear');
assert.equal(classify('Helder', '', 0), 'clear');
assert.equal(classify('Vrijwel onbewolkt (zonnig/helder)', '', 0), 'clear');
// assert.equal(classify('Afwisselend bewolkt met zonnige perioden', '', 0), 'partly');
// assert.equal(classify('Licht bewolkt', '', 0), 'partly');
assert.equal(classify('Afwisselend bewolkt met zonnige perioden', '', 0), 'clear');
assert.equal(classify('Licht bewolkt', '', 0), 'clear');
assert.equal(classify('', 'https://cdn.buienradar.nl/resources/images/icons/weather/30x30/c.png', null), 'clear');
assert.equal(classify('', 'https://cdn.buienradar.nl/resources/images/icons/weather/30x30/b.png', null), 'clear');
assert.equal(classify('', '', 0), 'clear');
assert.equal(playableWeather('partly'), 'clear');
assert.equal(playableWeather('cloudy'), 'clear');
assert.equal(playableWeather('rain'), 'rain');

// BD-334 review fixes: old saves can still carry partly/cloudy, and ?w= takes any string.
// Every legacy kind must resolve to one the chip can render with a defined icon and name.
for (const legacy of ['partly', 'cloudy'] as const) {
  const k = playableWeather(legacy);
  assert.ok(WEATHER_NAMES[k], `old-save ${legacy}: weather chip has a name for ${k}`);
  assert.ok(WEATHER_ICONS[k], `old-save ${legacy}: weather chip has an icon for ${k}`);
}
assert.equal(forcedWeatherKind('snow'), 'snow', '?w=snow still previews snow');
assert.equal(forcedWeatherKind('partly'), 'clear', '?w=partly plays as clear');
assert.equal(forcedWeatherKind('cloudy'), 'clear', '?w=cloudy plays as clear');
assert.equal(forcedWeatherKind('tornado'), null, 'unknown ?w= values are ignored instead of breaking the scene');
assert.equal(forcedWeatherKind(''), null);
assert.equal(forcedWeatherKind(null), null, 'no ?w= param means no forced weather');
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
assert.equal(g.plots[0]!.wateredUntil, until + HOUR, 'each report resets even wet soil within 3 hours');
apply(g, { op: 'setLoc', loc: null }, 'a', t0 + 2 * HOUR);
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

// #68: while it keeps raining, beds stay wet and nobody is asked to water them.
{
  const t0 = Date.UTC(2026, 9, 17, 10);
  const g = newGarden('rain', { id: 'a', nick: 'A' }, t0, 0);
  join(g, { id: 'b', nick: 'B' }, t0);
  g.loc = { lat: 52, lon: 4.5, name: 'Test station' };
  const rain = (at: number): Weather => ({ kind: 'rain', desc: '雨', temp: 12, wind: 3, gust: 5, rain: 2, station: '测试站', at, measured: new Date(at).toISOString() });
  apply(g, { op: 'plant', plot: 0, species: 'daisy', seed: 1 }, 'a', t0);
  applyWeather(g, rain(t0), t0);
  assert(isWet(g.plots[0]!, t0), 'the first rain report waters the bed');
  // still raining two hours later: the daisy's one watering (1h) has run out
  const later = t0 + 2 * HOUR;
  assert(!isWet(g.plots[0]!, later));
  applyWeather(g, rain(later), later);
  assert(isWet(g.plots[0]!, later), 'a later rain report waters it again (no 3-hour gap)');
  assert.equal(g.happenings.filter((h) => h.kind === 'realrain').length, 1, 'the 下雨了 happening still comes at most every 3 hours');
  // planted mid-shower and dry between two reports: it is raining, so no nudge
  apply(g, { op: 'plant', plot: 1, species: 'tulip', seed: 2 }, 'a', later + 0.6 * HOUR);
  const p = g.plots[1]!, t = later + 0.6 * HOUR;
  assert(raining(g, t) && !isWet(p, t));
  assert(!needsWaterFrom(p, 'a', t, raining(g, t)), 'no 浇水 nudge while it rains');
  assert(needsWaterFrom(p, 'a', t, false), 'dry and no rain: still nudged');
  assert(!raining(g, t0 + 3.5 * HOUR + 2 * HOUR), 'an old rain report stops counting');
  // The starlight cannot drink rain, so its gardener is still asked.
  const star = { ...p, species: 'starlight' as const, plantedBy: 'a' };
  assert(needsWaterFrom(star, 'a', t, true));
  applyWeather(g, rain(t0 + 3 * HOUR), t0 + 3 * HOUR);
  assert.equal(g.happenings.filter((h) => h.kind === 'realrain').length, 1, 'the existing strict 3-hour boundary is unchanged');
  applyWeather(g, rain(t0 + 3.5 * HOUR), t0 + 3.5 * HOUR);
  assert.equal(g.happenings.filter((h) => h.kind === 'realrain').length, 2);
}

// Frequent reports reset wet soil without stacking, and settle growth before resetting.
{
  const g = newGarden('continuous-rain', { id: 'a', nick: 'A' }, t0, 0);
  for (const [plot, species] of (['daisy', 'tulip', 'rose'] as const).entries()) {
    g.species.push(species);
    apply(g, { op: 'plant', plot, species, seed: plot }, 'a', t0);
  }
  for (let minute = 0; minute <= 120; minute += 10) {
    const at = t0 + minute / 60 * HOUR;
    applyWeather(g, { ...rain, at }, at);
    for (const p of g.plots) {
      if (!p) continue;
      assert.equal(p.wateredUntil, at + waterHours(p) * HOUR, 'exactly one watering from each report');
      assert(Math.abs(p.growth - minute / 60) < 1e-9, 'continuous wet growth is settled once');
    }
  }
  assert.equal(g.happenings.filter((h) => h.kind === 'realrain').length, 1);
}

// A brief shower after manual watering moves the drying time to the shower's timestamp.
{
  const g = newGarden('brief-shower', { id: 'a', nick: 'A' }, t0, 0);
  apply(g, { op: 'plant', plot: 0, species: 'tulip', seed: 1 }, 'a', t0);
  apply(g, { op: 'water', plots: [0] }, 'a', t0);
  const p = g.plots[0]!, originalUntil = p.wateredUntil;
  const at = t0 + HOUR / 6;
  applyWeather(g, { ...rain, at }, at);
  assert.equal(p.wateredUntil, originalUntil + HOUR / 6, 'short rain extends wet soil without adding a full extra watering');
  const until = p.wateredUntil;
  applyWeather(g, { ...rain, kind: 'clear', rain: 0, at: at + HOUR / 60 }, at + HOUR / 60);
  assert.equal(p.wateredUntil, until, 'the reset survives the end of the shower');
  assert(isWet(p, until - 1));
  assert(!isWet(p, until));
  assert(needsWaterFrom(p, 'a', until, raining(g, until)), 'watering resumes when the reset timer expires');
}

// Watering and client nudges depend only on weather kind, never the numeric precipitation.
for (const kind of ['rain', 'heavy', 'thunder', 'drizzle', 'snow', 'hail', 'sleet', 'clear', /* 'partly', 'cloudy', (BD-334) */ 'fog'] as const) {
  const effective = kind === 'rain' || kind === 'heavy' || kind === 'thunder';
  for (const amount of [null, 0, 20]) {
    const g = newGarden('rain-kind', { id: 'a', nick: 'A' }, t0, 0);
    apply(g, { op: 'plant', plot: 0, species: 'tulip', seed: 1 }, 'a', t0);
    apply(g, { op: 'plant', plot: 1, species: 'tulip', seed: 2 }, 'a', t0);
    apply(g, { op: 'water', plots: [1] }, 'a', t0);
    // Quest setup without depending on the hidden unlock sequence.
    g.plots[2] = { ...g.plots[0]!, species: 'starlight' };
    g.plots[3] = { ...g.plots[1]!, species: 'starlight' };
    const stars = [structuredClone(g.plots[2]), structuredClone(g.plots[3])];
    const before = g.plots.slice(0, 2).map((p) => p!.wateredUntil);
    const at = t0 + HOUR / 6;
    applyWeather(g, { ...rain, kind, rain: amount, at }, at);
    for (let plot = 0; plot < 2; plot++) {
      const p = g.plots[plot]!;
      assert.equal(p.wateredUntil, effective ? at + waterHours(p) * HOUR : before[plot], `${kind}: reset dry and wet soil only for effective rain`);
    }
    assert.equal(raining(g, at), effective, `${kind}: client uses the same rain definition`);
    // A flower planted between reports remains dry, so the client must hide its nudge only for effective rain.
    apply(g, { op: 'plant', plot: 4, species: 'tulip', seed: 4 }, 'a', at);
    assert.equal(needsWaterFrom(g.plots[4]!, 'a', at, raining(g, at)), !effective);
    assert.equal(g.happenings.filter((h) => h.kind === 'realrain').length, Number(effective));
    assert.deepEqual([g.plots[2], g.plots[3]], stars, 'rain leaves both dry and wet starlights untouched');
    assert(needsWaterFrom(g.plots[2]!, 'a', at, raining(g, at)), 'the owner still sees the dry starlight nudge');
    assert(!needsWaterFrom(g.plots[2]!, 'b', at, raining(g, at)), 'the partner never sees the starlight nudge');
    assert.throws(() => apply(g, { op: 'water', plots: [2] }, 'b', at), GardenError);
    apply(g, { op: 'water', plots: [2] }, 'a', at);
    assert(isWet(g.plots[2]!, at), 'the owner can still water the starlight');
  }
}

console.log('garden weather + pet tests passed');
