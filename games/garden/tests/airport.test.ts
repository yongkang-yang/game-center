import assert from 'node:assert/strict';
import { newGarden, join, apply, tick, normalize, boardToday, HOUR } from '../src/sim';
import { PROJECTS, availableProjects, airportOpened, shownIslands } from '../src/expansion';
import { ISLAND_DESIGN, RUNWAYS, AIRPORT_AT } from '../src/islands';
import { homeNews } from '../src/home-news';
import { inauguralFlight, FLIGHT_SECONDS } from '../src/airport-flight';
import { withLedger, type LedgerEvent } from '../src/economy';

const start = Date.UTC(2026, 9, 17, 9);
const make = () => {
  const g = newGarden('Test', { id: 'a', nick: 'A' }, start);
  join(g, { id: 'b', nick: 'B' }, start);
  return g;
};
const g = make();
assert(!airportOpened(g));
assert(!availableProjects(g).some(p => p.id.startsWith('runway')));
assert(!homeNews(g, 'a').some(e => /通航|跑道/.test(e.title)));
assert.throws(() => apply(g, { op: 'layStone', project: 'runway_3' }, 'a', start));
for (const project of ['farm', 'pigsty', 'barn', 'factory'] as const) g.expansion.built.push({ project, at: start, by: ['a', 'b'], names: ['A', 'B'] });
for (const id of ['farm', 'factory']) g.islands.push({ ...ISLAND_DESIGN[id], at: { ...ISLAND_DESIGN[id].at }, level: id === 'farm' ? 3 : 1 });
assert(!availableProjects(g).some(p => p.id === 'runway_1'), 'no dead-end site before tier-three supply');
g.warehouse.stock = { cement: 24, asphalt: 18, steel: 12 };
assert(availableProjects(g).some(p => p.id === 'runway_1'));
const noSatellites = structuredClone(g); noSatellites.islands = noSatellites.islands.filter(i => i.region === 'manor' && i.theme !== 'farm');
assert(!availableProjects(noSatellites).some(p => p.id === 'runway_1'));
let now = start;
const events: LedgerEvent[] = [];
for (const n of [1, 2, 3] as const) {
  const project = `runway_${n}` as const;
  const plan = PROJECTS.find(p => p.id === project)!;
  g.petals = 1000; g.warehouse.stock = { ...plan.materials };
  apply(g, { op: 'layStone', project }, 'a', now);
  assert(shownIslands(g).some(i => i.id === `runway-${n}` && i.level === 0));
  assert.throws(() => apply(g, { op: 'layStone', project }, 'a', now), /已经放过/);
  for (const what of ['cement', 'steel', 'asphalt', 'petals'] as const)
    withLedger(e => events.push(e), () => apply(g, { op: 'deliver', what, n: 999 }, 'b', now));
  assert.equal(g.expansion.site!.startedAt, null, 'each member has an independent foundation stone');
  apply(g, { op: 'layStone', project }, 'b', now);
  assert.deepEqual(g.warehouse.stock, {}, 'paid materials leave the single shared warehouse');
  const ready = now + plan.hours * HOUR;
  tick(g, ready - 1); assert(g.expansion.site);
  tick(g, ready + 5 * HOUR); // offline catch-up preserves scheduled completion time
  const built = g.expansion.built.find(b => b.project === project)!;
  assert.equal(built.at, ready); assert.deepEqual(built.names, ['A', 'B']);
  assert.equal(airportOpened(g)?.at, n === 3 ? ready : undefined);
  tick(g, ready + 6 * HOUR);
  assert.equal(g.expansion.built.filter(b => b.project === project).length, 1, 'retry never duplicates a completed milestone');
  now = ready + 6 * HOUR;
}
assert(events.some(e => e.resource === 'cement' && e.kind === 'donate'));
assert.equal(new Set(events.map(e => e.id)).size, events.length, 'same-time deliveries of different materials have distinct business IDs');
assert.equal(g.islands.filter(i => i.theme === 'runway').length, 3);
const opened = airportOpened(g)!;
const board = boardToday(g, opened.at);
assert.equal(board.big, '跑道通航啦'); assert.equal(board.theme, 'flight'); assert(board.fireworks);
for (const who of ['a', 'b']) assert.equal(homeNews(g, who).filter(e => e.title === '跑道通航啦').length, 1);
const saved = JSON.stringify(g); normalize(g, now); assert.equal(airportOpened(g)!.at, opened.at);
assert.deepEqual(JSON.parse(saved).expansion, g.expansion, 'normalization preserves paid sites and dates');
assert.deepEqual(RUNWAYS.map(id => ISLAND_DESIGN[id].at.x - AIRPORT_AT.x), [-12, 0, 12], 'segments stay aligned when the airport satellite moves');
assert(RUNWAYS.every(id => ISLAND_DESIGN[id].region === 'airport'));
for (const seconds of [0, 11.999, 12, 22.999, 23, 32.999, 33, 45.999, 46, 59.999, 60, 89.999]) {
  const f = inauguralFlight(seconds);
  assert(f.visible); assert(Object.values(f.at).every(Number.isFinite));
}
for (const boundary of [12, 23, 25, 31, 33, 46, 60]) {
  const a = inauguralFlight(boundary - .001).at, b = inauguralFlight(boundary).at;
  assert(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .1, 'flight phases meet without teleporting');
}
assert.equal(inauguralFlight(FLIGHT_SECONDS).visible, false);
for (const s of [12, 17, 22, 25, 32, 33, 35]) {
  const f = inauguralFlight(s);
  assert(Math.abs(f.at.x - AIRPORT_AT.x) <= 18 && Math.abs(f.at.z - AIRPORT_AT.z) <= 3.1, 'ground operations stay on the airport');
}
console.log('airport: gates, three paid milestones, offline completion, two-member memories, ledger and flight continuity passed');
