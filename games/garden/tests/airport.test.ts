import assert from 'node:assert/strict';
import { HANGAR, HANGAR_APRON, hangarGround } from '../src/airport-hangar';
import { newGarden, join, apply, tick, normalize, boardToday, HOUR } from '../src/sim';
import { PROJECTS, availableProjects, airportOpened, shownIslands } from '../src/expansion';
import { ISLAND_DESIGN, RUNWAYS, AIRPORT_AT, WORLD_PLAN } from '../src/islands';
import { homeNews } from '../src/home-news';
import { inauguralFlight, FLIGHT_SECONDS, FLIGHT_PHASES, CIRCUIT } from '../src/airport-flight';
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
for (const project of ['mixer', 'blacksmith'] as const) g.expansion.built.push({ project, at: start, by: ['a', 'b'], names: ['A', 'B'] });
assert(!availableProjects(g).some(p => p.id === 'runway_1'), 'the required steel and asphalt recipes are locked at level one');
for (const project of ['mixer_2', 'blacksmith_2'] as const) g.expansion.built.push({ project, at: start, by: ['a', 'b'], names: ['A', 'B'] });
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
    withLedger(e => events.push(e), () => apply(g, { op: 'deliver', project, what, n: 999 }, 'b', now));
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
g.memos = [{ id: 'together', title: '在一起', date: '2026-10-01', kind: 'together' }];
const board = boardToday(g, opened.at);
assert.equal(board.small, '在一起'); assert.equal(board.big, '第 20 天');
assert.equal(board.theme, 'plain'); assert.equal(board.fireworks, false);
for (const who of ['a', 'b']) {
  const entries = homeNews(g, who).filter(e => e.title === '跑道通航啦');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].category, 'memories');
  assert.equal(entries[0].at, opened.at);
}
const saved = JSON.stringify(g); normalize(g, now); assert.equal(airportOpened(g)!.at, opened.at);
assert.deepEqual(JSON.parse(saved).expansion, g.expansion, 'normalization preserves paid sites and dates');
assert.deepEqual(RUNWAYS.map(id => [ISLAND_DESIGN[id].at.x, ISLAND_DESIGN[id].at.z]), [[-10, -36], [2, -36], [14, -36]], 'three east-west segments 12 m apart north of the manor');
assert.deepEqual([AIRPORT_AT.x, AIRPORT_AT.z], [WORLD_PLAN.airport.x, WORLD_PLAN.airport.z]);
assert.equal(ISLAND_DESIGN['runway-1'].at.x - WORLD_PLAN.airport.segment / 2, WORLD_PLAN.airport.cargoEnd.x, 'the first segment ends at the west cargo end');
assert(RUNWAYS.every(id => ISLAND_DESIGN[id].region === 'airport'));
{
  const legacy = structuredClone(g);
  for (const i of legacy.islands.filter(i => i.theme === 'runway')) i.at = { x: i.at.x - 5, y: 0, z: -85 };
  normalize(legacy, now);
  assert.deepEqual(legacy.islands.filter(i => i.theme === 'runway').map(i => i.at.x), [-10, 2, 14], 'saved runway poses follow the design');
  assert.equal(airportOpened(legacy)!.at, opened.at, 'moving the airport keeps the opening date');
}
const at = (s: number) => inauguralFlight(s).at;
for (let s = 0; s < FLIGHT_SECONDS; s += .5) {
  const f = inauguralFlight(s);
  assert(f.visible); assert(Object.values(f.at).every(Number.isFinite));
}
for (const [, boundary] of FLIGHT_PHASES.slice(1)) {
  const a = at(boundary - .001), b = at(boundary);
  assert(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .1, 'flight phases meet without teleporting');
}
for (const s of [25, 31]) {
  const a = at(s - .001), b = at(s + .001);
  assert(Math.hypot(a.x - b.x, a.z - b.z) < .1, 'taxi turns meet without teleporting');
}
assert.equal(inauguralFlight(FLIGHT_SECONDS).visible, false);
assert.equal(inauguralFlight(FLIGHT_SECONDS).phase, 'departed');
for (let s = 12; s <= 36; s += .5) {
  const f = at(s);
  assert(Math.abs(f.x - AIRPORT_AT.x) <= 18 && Math.abs(f.z - AIRPORT_AT.z) <= 3.1, 'ground operations stay on the airport');
}
for (let s = 0; s < 46; s += .5) assert(at(s).x >= WORLD_PLAN.airport.cargoEnd.x, 'approach, landing and takeoff stay on the open side of the west cargo end');
assert(at(0).x > ISLAND_DESIGN['runway-3'].at.x + 6, 'the plane arrives from the far east');
for (let s = 12; s < 22; s += .5) assert(at(s + .5).x < at(s).x, 'landing rolls west, toward the cargo end');
for (let s = 33; s < 45.5; s += .5) assert(at(s + .5).x > at(s).x, 'takeoff heads east into open sky');
for (const s of [66, 73.5, 81, 88.5, 95.9]) {
  const p = at(s);
  assert(Math.abs(Math.hypot(p.x - CIRCUIT.x, p.z - CIRCUIT.z) - CIRCUIT.radius) < .01, 'the circuit rounds the main island');
}
for (let s = 46; s < FLIGHT_SECONDS; s += .5) {
  const p = at(s), overManor = Math.hypot(p.x, p.z) < 26;
  assert(p.y > (overManor ? 6.5 : 9), 'away from the runway the plane stays clear of the islands (manor scenery is under 5 m)');
}
console.log('airport: gates, three paid milestones, offline completion, two-member memories, ledger, layout D position and flight path passed');
{
  // Rim dressing stays below the deck: runway shoulders, taxiway and the middle segment's apron.
  const { runwayGround } = await import('../src/scene/airport-scene');
  const ground = runwayGround([true, true, true], 'summer');
  const distant = runwayGround([true, true, true], 'summer', false, true);
  const vertexCount = (terrain: typeof ground) => [...terrain.g.values()].reduce((sum, positions) => sum + positions.length / 3, 0);
  assert(vertexCount(distant) < vertexCount(ground) / 3, 'distant runways use substantially simpler island bodies');
  const withHangar = runwayGround([true, true, true], 'summer', false, false, true);
  const covered = (x: number, z: number) => Math.abs(x) < 18 && (Math.abs(z) < 2.2 || z > 2.45 && z < 3.55) || Math.abs(x) < 4.3 && z > 3.2 && z < 7.2;
  for (const terrain of [ground, distant, withHangar]) {
    let checked = 0;
    for (const tris of terrain.g.values()) for (let k = 0; k < tris.length; k += 3) {
      if (!covered(tris[k], tris[k + 2])) continue;
      checked++;
      assert(tris[k + 1] < .04, 'no island dressing pokes through the runway deck or apron');
    }
    assert(checked > 1000, 'the deck footprint sits on island ground');
  }
  // The hangar's lot lies on solid ground, and nothing grows up through its floor or apron.
  const lot = (x: number, z: number) => Math.abs(x - HANGAR.x) < HANGAR.halfWidth && Math.abs(z - HANGAR.z) < HANGAR.halfDepth || Math.abs(x - HANGAR_APRON.x) < HANGAR_APRON.width / 2 && Math.abs(z - HANGAR_APRON.z) < HANGAR_APRON.depth / 2;
  for (const tris of withHangar.g.values()) for (let k = 0; k < tris.length; k += 3) if (lot(tris[k], tris[k + 2])) assert(tris[k + 1] < .04, 'the hangar floor stays clear');
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const px = x * HANGAR.halfWidth, pz = HANGAR.z + z * HANGAR.halfDepth;
    assert(Math.hypot(px, pz) < hangarGround(Math.atan2(pz, px)) - .5, 'the hall stands well inside the rim');
  }
}
console.log('airport: runway island bodies stay under the deck');
