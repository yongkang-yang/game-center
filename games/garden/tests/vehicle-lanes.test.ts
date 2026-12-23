// Every craft moves believably, stops where its berth is, and never meets another craft or a building on the way.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { AIRPORT_AT, ISLAND_DESIGN } from '../src/islands';
import { FACTORIES } from '../src/industry';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { doorHeight, HANGAR } from '../src/airport-hangar';
import { passengerFlight, PASSENGER_STAND } from '../src/airport-passenger-flight';
import { inauguralFlight } from '../src/airport-flight';
import { REPLAY_RUNWAY_MS, replayReadyAt } from '../src/airport-traffic';
import { AIRPORT_CARGO, RUNWAY_WINDOW_MS } from '../src/airport-runway';
import { FREIGHTER_BACK_MS, FREIGHTER_OUT_MS, flightWindow, tropicalFlight } from '../src/tropical-flight';
import { CARGO_STAND, TROPICAL_STAND } from '../src/tropical-island-assets';
import { RAIL_CONTROL_POINTS } from '../src/rail-layout';
import { SNOW_CABLE_TO, PORT_GROUND_Y } from '../src/snow-island-assets';
import { AIRSHIP_LANE, AIRSHIP_OUT, AIRSHIP_QUAY, CABLE_LANE, PORT_AIR_BERTH, SAILBOAT_LANE, lanePhase, lanePose, mooredPose, runMs, type Lane } from '../src/vehicle-lanes';
import type { Garden } from '../src/sim';

const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
const LEG = 30 * 60_000;
for (const [name, lane, top] of [['sailboat', SAILBOAT_LANE, .4], ['airship', AIRSHIP_LANE, .45], ['cable car', CABLE_LANE, .6]] as [string, Lane, number][]) for (const toPort of [true, false]) {
  const run = runMs(lane, LEG), from = mooredPose(lane, !toPort), to = mooredPose(lane, toPort);
  assert(run < LEG / 2, `${name} runs at its own pace, not stretched over the whole voyage`);
  const start = lanePose(lane, toPort, 0, LEG), end = lanePose(lane, toPort, run, LEG);
  assert(start.position.distanceTo(from.position) < 1e-6 && end.position.distanceTo(to.position) < 1e-6);
  if (lane.backing) assert(turn(start.heading, from.heading) < 1e-3, `${name} leaves with the heading it moored at`);
  assert.deepEqual(lanePose(lane, toPort, run + 60_000, LEG).position, to.position, `${name} stays at the berth while its cargo is handled`);
  let last = start;
  for (let t = 100; t <= run; t += 100) {
    const p = lanePose(lane, toPort, t, LEG);
    assert(p.position.distanceTo(last.position) / .1 < top, `${name} keeps a calm speed`);
    if (lane.backing) assert(turn(p.heading, last.heading) / .1 < .35, `${name} swings round slowly`);
    last = p;
  }
  // a very short leg (test tools) still arrives on time
  assert(lanePose(lane, toPort, 5000, 5000).position.distanceTo(to.position) < 1e-6);
  assert.equal(lanePhase(lane, { departedAt: 0, arrivesAt: LEG }, 1000), 'sailing'); assert.equal(lanePhase(lane, { departedAt: 0, arrivesAt: LEG }, run + 1), 'handling');
}

// --- swept clearance: the three port lines run independently, so their whole paths have to stay apart
const sweep = (lane: Lane, lift: number) => Array.from({ length: 121 }, (_, i) => lane.curve.getPointAt(i / 120).add(new Vector3(0, lift, 0)));
const gap = (a: Vector3[], b: Vector3[]) => Math.min(...a.flatMap(p => b.map(q => p.distanceTo(q))));
const boat = sweep(SAILBOAT_LANE, 1.2), ship = sweep(AIRSHIP_LANE, 2.1), car = sweep(CABLE_LANE, -.8);
const BOAT = 2, SHIP = 3.1, CAR = 1.1;
assert(gap(boat, ship) > BOAT + SHIP, `boat and airship ${gap(boat, ship)}`);
assert(gap(boat, car) > BOAT + CAR, `boat and cable car ${gap(boat, car)}`);
assert(gap(ship, car) > SHIP + CAR, `airship and cable car ${gap(ship, car)}`);
const flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
const port = ISLAND_DESIGN.factory.at, tower = { x: -33, z: -30.5 };
for (const p of ship) assert(flat(p, tower) > SHIP + 1.2, `the airship keeps off the lighthouse ${flat(p, tower)}`);
for (const f of FACTORIES) { const at = { x: port.x + f.x, z: port.z + f.z }; for (const p of [...ship, ...boat]) assert(flat(p, at) > 3.6, `${f.id} is not overflown at the berth`); }
for (const [x, , z] of RAIL_CONTROL_POINTS) for (const p of [...ship, ...boat]) assert(flat(p, { x, z }) > 2.4, 'the railway stays clear');
// the moored airship's nose reaches the mast's cup and no further
const nose = PORT_AIR_BERTH.clone().addScaledVector(AIRSHIP_OUT, -2.6), mast = AIRSHIP_QUAY.clone().addScaledVector(AIRSHIP_OUT, .98);
assert(flat(nose, mast) > .2 && flat(nose, mast) < .9);
// the cable car clears the port's turf on its way in, and settles near it
for (let u = .9; u <= 1; u += .005) assert(CABLE_LANE.curve.getPointAt(u).y - 1.55 > PORT_GROUND_Y - .05);
assert(SNOW_CABLE_TO.y - 1.55 - PORT_GROUND_Y < 1.2, 'a docked car stands on a landing, not in mid-air');

// --- aircraft
const voyage = (to: string, departedAt = 0) => ({ departedAt, arrivesAt: departedAt + LEG, route: { to, from: to === AIRPORT_CARGO ? 'island' : AIRPORT_CARGO, vehicle: 'cargo-plane' }, cargo: { seed: 1 } }) as never;
const out = voyage('island'), back = voyage(AIRPORT_CARGO);
assert.deepEqual(flightWindow(out), { from: 0, to: FREIGHTER_OUT_MS }); assert.deepEqual(flightWindow(back), { from: LEG - FREIGHTER_BACK_MS, to: LEG });
const stand = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
assert(tropicalFlight(out, FREIGHTER_OUT_MS + 5000, false).at.equals(stand(TROPICAL_STAND)), 'it waits on the island once it has landed');
assert(tropicalFlight(back, LEG - FREIGHTER_BACK_MS - 5000, false).at.equals(stand(TROPICAL_STAND)), 'it waits on the island until its landing slot');
assert(tropicalFlight(back, LEG, true).at.equals(stand(CARGO_STAND)));
for (const [v, at] of [[out, 0], [back, LEG - FREIGHTER_BACK_MS]] as const) {
  const ms = v === out ? FREIGHTER_OUT_MS : FREIGHTER_BACK_MS; let last = tropicalFlight(v, at + 50, false);
  for (let t = 150; t < ms; t += 100) {
    const p = tropicalFlight(v, at + t, false), head = (f: typeof p) => Math.atan2(f.ahead.x - f.at.x, f.ahead.z - f.at.z);
    assert(p.at.distanceTo(last.at) / .1 < 6.5, 'no jump in the flight path');
    assert(turn(head(p), head(last)) / .1 < 1.2, `the plane turns, it does not snap (${t})`);
    last = p;
  }
}
// freighter against each port line, and against the parked airliner (wings pass over, bodies stay apart)
const freighter = [...Array.from({ length: 500 }, (_, i) => tropicalFlight(out, FREIGHTER_OUT_MS * i / 500, false).at), ...Array.from({ length: 400 }, (_, i) => tropicalFlight(back, LEG - FREIGHTER_BACK_MS * (1 - i / 400), false).at)];
for (const line of [boat, ship, car]) assert(gap(freighter, line) > 5);
const parked = new Vector3(AIRPORT_AT.x + PASSENGER_STAND.x, AIRPORT_AT.y + PASSENGER_STAND.y, AIRPORT_AT.z + PASSENGER_STAND.z);
for (const p of freighter) if (Math.abs(p.x - parked.x) < 2.6 && Math.abs(p.z - parked.z) < 4.1) assert(p.y + .92 > parked.y + 1.0, 'the freighter wing passes above the parked airliner wing');
// two real movements a runway window apart are never near each other
const mission = (departedAt: number, arrivesAt: number) => ({ departedAt, arrivesAt }) as never;
const HOUR = 3600_000;
for (const housed of [false, true]) for (const cargo of [out, back]) for (const sign of [-1, 1]) for (const kind of ['leaves', 'returns']) {
  const event = (cargo === out ? 0 : LEG) + sign * RUNWAY_WINDOW_MS, m = kind === 'leaves' ? mission(event, event + HOUR) : mission(event - HOUR, event), window = flightWindow(cargo);
  for (let t = window.from - 60_000; t < window.to + 60_000; t += 250) {
    const a = tropicalFlight(cargo, t, cargo === back ? false : t < 0), b = passengerFlight(m, m, t, housed);
    if (!b.visible || a.phase === 'parked' && b.phase === 'parked') continue;
    // while one is moving at the field the other is parked or gone
    if (a.phase !== 'parked') assert(b.phase === 'parked' || a.at.distanceTo(b.at) > 6, `cargo and passenger flights apart (${kind} ${sign} ${t}: ${a.at.distanceTo(b.at)})`);
    else if (flat(a.at, CARGO_STAND) < .1) assert(flat(a.at, b.at) > 3.2, 'the taxiing airliner passes the cargo stand');
  }
}
// The hangar: the airliner is measured from its own model, then swept along both movements.
{
  await MeshoptDecoder.ready;
  const model = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(new URL('../public/models/airport/passenger.lod.glb', import.meta.url).pathname);
  const hull: [number, number, number][] = [];
  for (const node of model.getRoot().listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const m = node.getWorldMatrix(), positions = primitive.getAttribute('POSITION')!, e: number[] = [];
    for (let i = 0; i < positions.getCount(); i += 5) { positions.getElement(i, e); hull.push([0, 1, 2].map(k => m[k] * e[0] + m[k + 4] * e[1] + m[k + 8] * e[2] + m[k + 12]) as [number, number, number]); }
  }
  assert(Math.max(...hull.map(p => p[0])) > 1.9 && Math.max(...hull.map(p => p[2])) > 2.3, 'the measured airliner is the full-size one');
  const front = HANGAR.z - HANGAR.halfDepth, rear = HANGAR.z + HANGAR.halfDepth, north = AIRPORT_AT.z, west = AIRPORT_AT.x;
  const trip = mission(0, HOUR), pose = (t: number) => passengerFlight(trip, undefined, t, true);
  const facing = (p: ReturnType<typeof pose>) => { const d = p.ahead.clone().sub(p.at); return Math.atan2(d.x, d.z); };
  const frames = [...Array.from({ length: 200 }, (_, i) => i * 100), ...Array.from({ length: 161 }, (_, i) => HOUR - 16_000 + i * 100)];
  let last: ReturnType<typeof pose> | null = null, lastAt = 0, inside = 0;
  for (const t of frames) {
    const p = pose(t), yaw = facing(p), c = Math.cos(yaw), s = Math.sin(yaw);
    if (last && t - lastAt === 100) {
      assert(p.at.distanceTo(last.at) < .5, `no jump round the hangar (${t})`); assert(turn(yaw, facing(last)) < .2, `the airliner turns, it does not snap (${t})`);
      assert(Math.hypot(p.tug!.x - last.tug!.x, p.tug!.z - last.tug!.z) < .35, `the tug drives, it does not jump (${t})`);
    }
    for (const [x, y, z] of hull) {
      const wx = p.at.x - west + x * c + z * s, wz = p.at.z - north - x * s + z * c, across = wx - HANGAR.x, up = y + .03;
      if (wz < front - .2 || wz > rear + .2) continue;
      if (Math.abs(across) > HANGAR.halfWidth + 1) continue;
      inside++;
      assert(Math.abs(across) < HANGAR.door.half - .1 && up < doorHeight(across) - .05, `the airliner clears the doorway and the vault (${t}: ${across.toFixed(2)}, ${up.toFixed(2)})`);
    }
    // the tug keeps out from under the wheels and the tail
    const dx = p.tug!.x - (p.at.x - west), dz = p.tug!.z - (p.at.z - north), along = dx * s + dz * c, beside = dx * c - dz * s;
    assert(Math.abs(along) > 2.8 || Math.abs(beside) > 1, `the tug stays clear of the airliner (${t})`);
    last = p; lastAt = t;
  }
  assert(inside > 1000, 'the sweep passes through the hall');
  const parkedInside = passengerFlight(undefined, trip, HOUR, true);
  assert(parkedInside.at.distanceTo(pose(HOUR - 1).at) < .01 && turn(facing(parkedInside), facing(pose(HOUR - 1))) < .01, 'it comes to rest exactly where it is parked');
  assert(Math.hypot(passengerFlight(undefined, trip, HOUR + 60_000, true).tug!.x - pose(0).tug!.x, passengerFlight(undefined, trip, HOUR + 60_000, true).tug!.z - pose(0).tug!.z) < .01, 'the tug is waiting at the tail before the next trip');
  for (const p of freighter) assert(p.y - AIRPORT_AT.y > 5 || Math.abs(p.x - west - HANGAR.x) > 5.5 || p.z - north + 2.2 < front, 'the freighter flies clear of the hangar');
}
// the replay waits for real traffic
const field = (o: object) => ({ airport: {}, freight: { voyages: [], lines: {} }, ...o }) as unknown as Garden;
assert.equal(replayReadyAt(field({}), 1000), 1000);
assert.equal(replayReadyAt(field({ freight: { voyages: [back], lines: {} } }), LEG - FREIGHTER_BACK_MS - 30_000), LEG);
assert.equal(replayReadyAt(field({ freight: { voyages: [back], lines: {} } }), 0), 0, 'a landing far ahead does not block it');
assert(replayReadyAt(field({ airport: { mission: mission(0, HOUR) } }), 10_000) > 10_000);
for (let s = REPLAY_RUNWAY_MS / 1000; s < 112; s++) assert(inauguralFlight(s).at.y > 5, 'by then the replay is high above the runway');
console.log('vehicles: natural pace, docking, headings, swept clearance, runway separation and replay traffic passed');
