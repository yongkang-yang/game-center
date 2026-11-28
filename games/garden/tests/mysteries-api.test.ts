// Opt-in integration test against the real API handlers and an isolated garden database.
// Provision db/garden.sql, db/garden-economy.sql and db/api-rate-limits.sql in a TEST database.
// Set GARDEN_DATABASE_URL and leave IDENTITY_DATABASE_URL unset.
// node --import tsx games/garden/tests/mysteries-api.test.ts
import assert from 'node:assert/strict';
import { GET, POST } from '../../../api/garden/index';
import { gameDb } from '../../../lib/game-db';
import type { Garden, Action } from '../src/sim';

if (!process.env.GARDEN_DATABASE_URL) throw new Error('Set GARDEN_DATABASE_URL to an isolated test database');
const a = { id: crypto.randomUUID(), secret: crypto.randomUUID() }, b = { id: crypto.randomUUID(), secret: crypto.randomUUID() };
const outsider = { id: crypto.randomUUID(), secret: crypto.randomUUID() };
const ip = `2001:db8::${crypto.randomUUID().slice(0, 4)}`;
let code = '';
async function call(who: typeof a, body?: unknown, expected = 200) {
  const req = new Request(`http://localhost/api/garden?code=${code}`, { method: body ? 'POST' : 'GET',
    headers: { 'x-player-id': who.id, 'x-player-secret': who.secret, 'x-forwarded-for': ip }, body: body ? JSON.stringify(body) : undefined });
  const res = await (body ? POST(req) : GET(req)), json = await res.json();
  assert.equal(res.status, expected, JSON.stringify(json));
  return json as { code: string; garden: Garden; error?: string };
}
const act = (who: typeof a, actions: Action[], expected = 200, requestId = crypto.randomUUID()) => call(who, { op: 'act', code, actions, requestId }, expected);
const quest = (g: Garden, name: string) => g.mysteries!.instances.find((q) => q.questId === name)!;
const step = async (who: typeof a, name: string, verb: string) => {
  const { garden } = await call(who);
  return act(who, [{ op: 'quest', instanceId: quest(garden, name).id, verb } as Action]);
};
try {
  ({ code } = await call(a, { op: 'create', name: 'BD207 integration', nick: '甲' }));
  await call(b, { op: 'join', code, nick: '乙' });
  await act(a, [{ op: 'setLoc', loc: null }]);
  await call({ ...a, secret: 'wrong-secret-that-is-long-enough-123' }, undefined, 401);
  await call(outsider, undefined, 404);
  const requestId = crypto.randomUUID();
  const cleanup = [{ op: 'clearLandscape', id: 'native-rock:large' }] as Action[];
  await Promise.all([act(a, cleanup, 200, requestId), act(a, cleanup, 200, requestId)]);
  const first = (await call(a)).garden, other = (await call(b)).garden;
  assert.equal(first.petals, 42); assert.equal(first.landscapeEvents.length, 1);
  assert.equal(first.mysteries!.instances.length, 2); assert.equal(other.mysteries!.instances.length, 0);
  assert.deepEqual(other.mysteries!.fragments, {}); assert.deepEqual(other.mysteries!.receipts, {});
  for (const verb of ['clue', 'open', 'claim']) await act(b, [{ op: 'quest', instanceId: quest(first, 'stone_secret').id, verb } as Action], 400);
  await act(a, cleanup, 400);
  await step(a, 'stone_secret', 'clue'); await step(a, 'stone_secret', 'open');
  const q1 = quest((await call(a)).garden, 'stone_secret').id;
  await Promise.all(Array.from({ length: 3 }, () => act(a, [{ op: 'quest', instanceId: q1, verb: 'claim' }])));
  assert.equal((await call(a)).garden.inventory.ancient_chest, 1);
  const bView = JSON.stringify((await call(b)).garden);
  assert(!bView.includes(q1)); assert(!bView.includes('old_key_record'));
  await act(a, [{ op: 'plant', plot: 0, species: 'daisy', seed: 1 }, { op: 'water', plots: [0] }]);
  await act(a, [{ op: 'water', plots: [0] }]);
  await step(a, 'lost_map', 'dig'); await step(a, 'lost_map', 'claim');
  await step(a, 'two_stars', 'seed'); await step(a, 'two_stars', 'water');
  assert.equal(quest((await call(a)).garden, 'two_stars').status, 'active');
  await step(b, 'two_stars', 'seed'); await step(b, 'two_stars', 'water');
  const qa = quest((await call(a)).garden, 'two_stars'), qb = quest((await call(b)).garden, 'two_stars');
  assert.deepEqual(qa, qb); assert.equal(qa.status, 'claimable');
  await Promise.all([act(a, [{ op: 'quest', instanceId: qa.id, verb: 'claim' }]), act(b, [{ op: 'quest', instanceId: qb.id, verb: 'claim' }])]);
  await act(a, [{ op: 'place', id: 'integration-chest', kind: 'ancient_chest', x: 4.5, z: 2, rot: 0 }]);
  assert((await call(b)).garden.decor.some((d) => d.id === 'integration-chest'));
  await act(b, [{ op: 'pickup', id: 'integration-chest' }]);
  await act(a, [{ op: 'questRead', at: Date.now() }]);
  const final = (await call(a)).garden, finalB = (await call(b)).garden;
  assert.equal(final.mysteries!.instances.filter((q) => q.status === 'completed').length, 3);
  assert.equal(finalB.mysteries!.instances.length, 1);
  assert.equal(final.inventory.ancient_chest, 1); assert.equal(final.inventory.twin_star_lamp, 1); assert.equal(final.inventory.crystal_tree, 1);
  assert.equal(final.mysteries!.grants.filter((x) => x.itemId === 'twin_star_badge').length, 1);
  assert.deepEqual(finalB.mysteries!.seen, { [b.id]: 0 });
  const sql = gameDb('garden');
  const rows = await sql`SELECT state, version FROM gardens WHERE code=${code}`;
  assert(rows[0].version > 15);
  assert.equal(rows[0].state.mysteries.instances.filter((q: { status: string }) => q.status === 'completed').length, 3);
  assert.equal(new Set(rows[0].state.mysteries.grants.map((x: { grantId: string }) => x.grantId)).size, rows[0].state.mysteries.grants.length);
  console.log('Real API + Postgres: two accounts, private response filtering, forged access rejection, concurrent cleanup/claims, Q1/Q2/Q3, placement and persisted reload passed.');
} finally {
  const sql = gameDb('garden');
  if (code) await sql`DELETE FROM gardens WHERE code=${code}`;
  for (const who of [a, b, outsider]) await sql`DELETE FROM players WHERE id=${who.id}`;
}
