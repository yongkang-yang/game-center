import assert from 'node:assert/strict';
import { newGarden, join, normalize, applyAll, tick, HOUR, fishCapacity, type Garden, type Action } from '../src/sim';
import { airportReady, airportFishReserved, airportImports, TRAVEL_PRICE } from '../src/airport-operations';
import { airportPostcardsHtml, airportVisible } from '../src/airport-ui';
import { applyTestCheat, validateTestCheat } from '../src/test-garden';
import { availableProjects, projectOf, isBuilt } from '../src/expansion';
import { withLedger, type LedgerEvent } from '../src/economy';
import { applyStoryRequest } from '../../../lib/garden-stories';
import { update, type Sql } from '../../../lib/garden-store';
import { passengerFlight, PASSENGER_DEPART_SECONDS, PASSENGER_RETURN_SECONDS } from '../src/airport-passenger-flight';
import { AIRPORT_AT } from '../src/islands';

const now = Date.now();
function make(ready = true) {
  const g = newGarden('Airport acceptance', { id: 'a', nick: 'A' }, now); join(g, { id: 'b', nick: 'B' }, now);
  g.loc = null; g.test = true; g.petals = 10000;
  if (ready) applyTestCheat(g, { kind: 'airport', state: 'ready' }, now);
  return g;
}
const act = (g: Garden, a: Action[], t = now, who = 'a') => applyAll(g, a, who, t);
{
  const g = make(false); delete (g as Partial<Garden>).airport;
  normalize(g, now); assert(!airportVisible(g)); assert(!airportReady(g));
  assert(!availableProjects(g).some(p => p.id.startsWith('airport_')));
  g.test = false; assert.throws(() => applyTestCheat(g, { kind: 'airport', state: 'ready' }, now), /测试花园/);
  assert.throws(() => validateTestCheat({ kind: 'airport', state: 'unknown' }));
  assert.throws(() => act(g, [{ op: 'airportTravel', destination: 'rotterdam', expected: 1 }]), /跑道/);
  assert.equal(g.airport.nextMission, 1);
}
// The airport buildings use the real shared-site flow and preserve the existing airport opening date.
{
  const g = make(); const opened = g.expansion.built.find(p => p.project === 'runway_3')!.at;
  g.expansion.built = g.expansion.built.filter(p => !['airport_terminal', 'airport_tower', 'airport_hangar'].includes(p.project));
  for (const project of ['brick_kiln', 'blacksmith', 'blacksmith_2', 'mixer'] as const) g.expansion.built.push({ project, at: now, by: ['a'], names: ['A'] });
  let t = now;
  assert(!availableProjects(g).some(p => p.id === 'airport_hangar'), 'the tower must be finished first');
  for (const project of ['airport_terminal', 'airport_tower', 'airport_hangar'] as const) {
    const p = projectOf(project)!; assert(availableProjects(g).some(x => x.id === project));
    g.warehouse.stock = { ...p.materials };
    act(g, [{ op: 'layStone', project }], t);
    for (const what of [...Object.keys(p.materials), 'petals']) act(g, [{ op: 'deliver', project, what, n: 999 } as Action], t, 'b');
    assert.equal(g.expansion.site!.readyAt, null);
    act(g, [{ op: 'layStone', project }], t, 'b');
    t += p.hours * HOUR; tick(g, t + HOUR); assert(isBuilt(g, project)); t += HOUR;
  }
  assert(airportReady(g)); assert.equal(g.expansion.built.find(p => p.project === 'runway_3')!.at, opened);
  assert(isBuilt(g, 'airport_hangar'));
}
{
  const a = make(), b = structuredClone(a), ledgerA: LedgerEvent[] = [], ledgerB: LedgerEvent[] = [];
  const travel: Action = { op: 'airportTravel', destination: 'rotterdam', expected: 1 };
  a.lighthouse.fuel = b.lighthouse.fuel = 0; a.warehouse.stock = b.warehouse.stock = { sand: 100 };
  withLedger(e => ledgerA.push(e), () => {
    act(a, [travel]); for (let m = 1; m <= 24 * 60; m++) tick(a, now + m * 60_000);
  });
  withLedger(e => ledgerB.push(e), () => { act(b, [travel]); tick(b, now + 40 * 24 * HOUR); });
  assert.deepEqual(a.airport, b.airport, 'minute and long-offline travel settle to the same keepsake');
  assert.deepEqual(ledgerA.filter(e => e.id.startsWith('airport:')), ledgerB.filter(e => e.id.startsWith('airport:')));
  assert.equal(a.airport.postcards.length, 1); assert.equal(a.airport.postcards[0].firstAt, now + 24 * HOUR);
  assert.equal(a.airport.postcards[0].visits, 1); assert(a.species.includes('rainbow'));
  const petals = a.petals; act(a, [travel], now + 24 * HOUR); assert.equal(a.petals, petals);
  act(a, [{ op: 'airportPostcard', destination: 'rotterdam', text: '<script>A</script>' }], now + 24 * HOUR);
  act(a, [{ op: 'airportPostcard', destination: 'rotterdam', text: 'B was here' }], now + 24 * HOUR, 'b');
  assert.deepEqual(a.airport.postcards[0].notes, { a: '<script>A</script>', b: 'B was here' });
  assert(!airportPostcardsHtml(a).includes('<script>')); assert(airportPostcardsHtml(a).includes('&lt;script&gt;'));
  tick(a, now + 60 * 24 * HOUR); assert.equal(a.airport.postcards[0].visits, 1);
  assert.throws(() => act(a, [{ op: 'airportPostcard', destination: 'rotterdam', text: 'x'.repeat(121) }]), /120/);
}
{
  const g = make(); const p = g.petals;
  act(g, [{ op: 'airportDestination', name: 'Kyoto <3', hours: 48, expected: 1 }]);
  act(g, [{ op: 'airportDestination', name: 'Kyoto <3', hours: 48, expected: 1 }]);
  assert.equal(g.airport.destinations.length, 3);
  // The other member's different city for the same slot is reported, not silently dropped.
  assert.throws(() => act(g, [{ op: 'airportDestination', name: 'Lisbon', hours: 24, expected: 1 }], now, 'b'), /刷新/);
  act(g, [{ op: 'airportTravel', destination: 'place-1', expected: 1 }]);
  assert.equal(g.airport.mission!.arrivesAt, now + 48 * HOUR); assert.equal(g.petals, p - TRAVEL_PRICE);
  assert.throws(() => act(g, [{ op: 'airportImport', item: 'fish:sanke', expected: 2 }]), /正在执行/);
  // Same member's retry is a no-op; the other member's request for the taken slot is not reported as booked.
  act(g, [{ op: 'airportTravel', destination: 'place-1', expected: 1 }]);
  assert.throws(() => act(g, [{ op: 'airportImport', item: 'fish:sanke', expected: 1 }], now, 'b'), /刷新/);
  const saved = structuredClone(g.airport); applyTestCheat(g, { kind: 'airport', state: 'ready' }, now);
  assert.deepEqual(g.airport, saved, 'repeated setup preserves paid work and keepsakes');
}
// Old bookings keep their history and release the passenger plane, even before scheduled arrival.
{
  const g = make();
  const savedArrival = { id: 1, kind: 'import' as const, item: 'fish:sanke', by: 'a', cost: 60, departedAt: now - 2 * 24 * HOUR, arrivesAt: now - 24 * HOUR };
  g.airport.lastArrival = savedArrival;
  const legacy = { id: 2, kind: 'import' as const, item: 'pet:rabbit', by: 'a', cost: 0, departedAt: now, arrivesAt: now + 24 * HOUR };
  g.airport.mission = legacy; g.airport.nextMission = 3;
  const petals = g.petals;
  normalize(g, now);
  assert.equal(g.airport.mission?.id, undefined);
  assert.deepEqual(g.airport.lastArrival, savedArrival);
  assert.deepEqual(g.airport.retiredPetMission, legacy);
  assert.equal(g.airport.nextMission, 3);
  act(g, [{ op: 'airportReceive', id: 2 }]);
  assert.equal(g.companions, undefined);
  assert.equal(g.petals, petals);
  const imports = airportImports();
  assert(imports.every(i => i.id.startsWith('fish:') || i.id.startsWith('flower:')));
  for (const kind of ['rabbit', 'squirrel', 'orange-cat']) {
    assert.throws(() => act(g, [{ op: 'airportImport', item: `pet:${kind}`, expected: 3 }]), /不能进口/);
  }
  act(g, [{ op: 'airportTravel', destination: 'rotterdam', expected: 3 }]);
  assert.equal(g.airport.mission?.kind, 'travel');
}
// Living fish hold a pond slot across ordinary shop actions and both members' requests.
{
  const g = make(); while (g.fish.length < fishCapacity(g) - 1) g.fish.push({ ...g.fish[0], id: `old-${g.fish.length}` });
  const p = g.petals; act(g, [{ op: 'airportImport', item: 'fish:sanke', expected: 1 }]);
  assert.equal(airportFishReserved(g), 1); assert.equal(g.petals, p - 60);
  assert.throws(() => act(g, [{ op: 'buyFish', kind: 'guppy', id: 'ordinary-shop' }]), /留了位置/);
  assert.throws(() => act(g, [{ op: 'airportReceive', id: 1 }]), /还没到/);
  tick(g, now + 50 * 24 * HOUR); assert.equal(airportFishReserved(g), 1);
  act(g, [{ op: 'airportReceive', id: 1 }], now + 50 * 24 * HOUR, 'b');
  act(g, [{ op: 'airportReceive', id: 1 }], now + 50 * 24 * HOUR);
  assert.equal(g.fish.length, fishCapacity(g)); assert.equal(g.fish.filter(f => f.id === 'airport-fish-1').length, 1);
  assert(g.album.fishKinds.includes('sanke')); assert.equal(airportFishReserved(g), 0);
}
{
  const g = make(); const p = g.petals, events: LedgerEvent[] = [];
  withLedger(e => events.push(e), () => {
    act(g, [{ op: 'airportImport', item: 'flower:bluerose', expected: 1 }]);
    // A legacy shop unlock during the flight gets an exact once-only refund at reception.
    g.species.push('bluerose');
    act(g, [{ op: 'airportReceive', id: 1 }], now + 48 * HOUR);
    act(g, [{ op: 'airportReceive', id: 1 }], now + 48 * HOUR);
  });
  assert.equal(g.petals, p); assert.equal(events.filter(e => e.id.endsWith(':refund')).length, 1);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  const q = make(); q.petals = 29;
  assert.throws(() => act(q, [{ op: 'airportTravel', destination: 'rotterdam', expected: 1 }]), /花瓣/);
  assert.equal(q.airport.mission, undefined); assert.equal(q.airport.nextMission, 1);
  assert.throws(() => act(q, [{ op: 'airportImport', item: 'quest:unique', expected: 1 }]), /不能进口/);
}
// The real optimistic update loop elects one mission and one import reception.
async function race(initial: Garden, actions: Action[]) {
  let state = structuredClone(initial), version = 1, reads = 0, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const sql = (async (parts: TemplateStringsArray, ...v: unknown[]) => {
    if (parts[0].startsWith('SELECT')) { const row = { state: structuredClone(state), version }; if (++reads === 1) await gate; else release(); return [row]; }
    if (v[2] !== version) return []; state = JSON.parse(v[0] as string); return [{ version: ++version }];
  }) as unknown as Sql;
  const outcomes = await Promise.allSettled(['a', 'b'].map(who => update(sql, 'AIR123', (copy, t) => applyStoryRequest(copy, actions, who, `airport-race-${who}-001`, t))));
  return { state, outcomes };
}
{
  const g = make(); g.petals = TRAVEL_PRICE;
  const { state, outcomes } = await race(g, [{ op: 'airportTravel', destination: 'rotterdam', expected: 1 }]);
  assert.equal(state.petals, 0); assert.equal(state.airport.nextMission, 2); assert.equal(state.airport.mission?.id, 1);
  // The member who lost the slot is told so instead of seeing a false booking confirmation.
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(String((outcomes.find(r => r.status === 'rejected') as PromiseRejectedResult).reason), /刷新/);
  const q = make(); act(q, [{ op: 'airportImport', item: 'fish:sanke', expected: 1 }], now - 24 * HOUR);
  const { state: arrived, outcomes: received } = await race(q, [{ op: 'airportReceive', id: 1 }]);
  assert(received.every(r => r.status === 'fulfilled'));
  assert.equal(arrived.fish.filter(f => f.kind === 'sanke').length, 1); assert.equal(arrived.airport.mission, undefined); assert.equal(arrived.airport.nextMission, 2);
}
{
  const g = make(); act(g, [{ op: 'airportTravel', destination: 'rotterdam', expected: 1 }]);
  const m = g.airport.mission!;
  for (const seconds of [0, 10, 13, 17, 30]) {
    const a = passengerFlight(m, undefined, now + seconds * 1000 - 1), b = passengerFlight(m, undefined, now + seconds * 1000);
    if (seconds) assert(a.at.distanceTo(b.at) < .02, 'departure phases are continuous');
  }
  assert.equal(passengerFlight(m, undefined, now + (PASSENGER_DEPART_SECONDS + 1) * 1000).visible, false);
  assert.equal(passengerFlight(m, undefined, m.arrivesAt - 1000).phase, 'returning');
  for (let s = 0; s < PASSENGER_RETURN_SECONDS; s += .5) {
    const p = passengerFlight(m, undefined, m.arrivesAt + (s - PASSENGER_RETURN_SECONDS) * 1000);
    assert(p.visible); assert(p.at.toArray().every(Number.isFinite));
    if (s >= 12) assert(Math.abs(p.at.x - AIRPORT_AT.x) <= 18 && Math.abs(p.at.z - AIRPORT_AT.z) <= 3.1, 'ground operations stay at the airport');
  }
  assert.equal(passengerFlight(undefined, m, m.arrivesAt).phase, 'parked');
}
console.log('airport operations: paid construction, one passenger mission, offline keepsakes, pond reservations, imports, refunds and real CAS passed');
