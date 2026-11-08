// Device sign-in with pairing codes (api/identity.ts) and the one-active-device rule in checkPlayer,
// against an in-memory identity store and an in-memory game players table (no real database).
import assert from 'node:assert/strict';
import { GET, POST } from '../../../api/identity.js';
import { checkPlayer, fail, sha256, setIdentityStoreForTests, setLegacyDbsForTests, HttpError } from '../../../lib/game-db.js';
import { MemoryStore } from '../../../lib/identity-memory-store.js';
import { normalizePairCode, newPairCode, PAIR_ALPHABET, MAX_DEVICES, PAIR_FAIL_LIMIT } from '../../../lib/identity.js';

const realNow = Date.now;
let clock = Date.UTC(2026, 10, 1, 12);
Date.now = () => clock;

/** A game database's players table, answering exactly the two queries checkPlayer sends. */
function gameSql() {
  const players = new Map<string, string>();
  const sql = (async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const text = parts.join('?');
    if (text.startsWith('SELECT secret_hash FROM players')) {
      const h = players.get(values[0] as string);
      return h === undefined ? [] : [{ secret_hash: h }];
    }
    if (text.startsWith('INSERT INTO players')) {
      if (!players.has(values[0] as string)) players.set(values[0] as string, values[1] as string);
      return [];
    }
    throw new Error(`Unexpected SQL: ${text}`);
  }) as unknown as Parameters<typeof checkPlayer>[0];
  return { sql, players };
}

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const newSecret = () => hex(24);
const A = { id: crypto.randomUUID(), secret: newSecret() };

function req(path: string, opts: { player?: { id: string; secret: string }; body?: unknown; ip?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': `${opts.ip ?? '203.0.113.7'}, 10.0.0.1` };
  if (opts.player) { headers['x-player-id'] = opts.player.id; headers['x-player-secret'] = opts.player.secret; }
  return new Request(`https://games.test/api/identity/${path}`, opts.body === undefined ? { method: 'GET', headers } : { method: 'POST', headers, body: JSON.stringify(opts.body) });
}
async function call(path: string, opts: Parameters<typeof req>[1] = {}) {
  const r = req(path, opts);
  const res = await (r.method === 'GET' ? GET(r) : POST(r));
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}
/** checkPlayer turned into the HTTP answer an endpoint would give. */
async function check(sql: Parameters<typeof checkPlayer>[0], p: { id: string; secret: string }, register = true) {
  try { return { status: 200, body: { exists: await checkPlayer(sql, p.id, p.secret, register) } as Record<string, unknown> }; }
  catch (e) { const res = fail(e); return { status: res.status, body: await res.json() as Record<string, unknown> }; }
}
const start = (p: { id: string; secret: string }) => call('pair/start', { player: p, body: {} });
const redeem = (code: unknown, secret = newSecret(), ip?: string) => call('pair/redeem', { body: { code, secret }, ip });

try {
  // ---------- pairing code shape ----------
  for (let i = 0; i < 50; i++) { const c = newPairCode(); assert.equal(c.length, 8); assert.ok([...c].every((ch) => PAIR_ALPHABET.includes(ch))); }
  assert.equal(normalizePairCode(' ab2c-d3ef '), 'AB2CD3EF', 'case and separators are ignored');
  assert.equal(normalizePairCode('O0I1L-xyz'), 'XYZ', 'characters outside the alphabet are dropped');

  // ---------- IDENTITY_DATABASE_URL unset: exactly the old behaviour ----------
  delete process.env.IDENTITY_DATABASE_URL;
  setIdentityStoreForTests(undefined);
  {
    const { sql, players } = gameSql();
    assert.equal((await check(sql, A, false)).body.exists, false, 'unknown player without register');
    assert.equal(players.size, 0);
    assert.equal((await check(sql, A)).body.exists, true, 'registers');
    assert.equal(players.get(A.id), await sha256(A.secret));
    assert.equal((await check(sql, A, false)).body.exists, true);
    const wrong = await check(sql, { id: A.id, secret: newSecret() });
    assert.equal(wrong.status, 401); assert.equal(wrong.body.code, undefined);
    assert.deepEqual((await call('status', { player: A })).body, { enabled: false, active: true });
    assert.equal((await start(A)).status, 503, 'pairing needs the identity database');
    assert.equal((await redeem('ABCD-EFGH')).status, 503);
    assert.equal((await call('takeover', { player: A, body: {} })).status, 503);
  }

  // ---------- lazy migration of an existing player ----------
  let store = new MemoryStore();
  setIdentityStoreForTests(store);
  const garden = gameSql(), shapeline = gameSql();
  garden.players.set(A.id, await sha256(A.secret));
  assert.equal((await check(garden.sql, { id: A.id, secret: newSecret() })).status, 401, 'legacy hash still guards migration');
  assert.equal(store.players.size, 0, 'a wrong secret migrates nothing');
  assert.equal((await check(garden.sql, A)).body.exists, true);
  const legacy = [...store.devices.values()];
  assert.equal(legacy.length, 1); assert.equal(legacy[0].label, 'legacy');
  assert.equal(store.players.get(A.id)!.active, [...store.devices.keys()][0], 'the migrated device is active');
  assert.equal((await check(garden.sql, A)).status, 200, 'second request uses the identity database');
  assert.equal(store.players.size, 1);
  // once the player exists, a different game's legacy row is never consulted again
  shapeline.players.set(A.id, await sha256('some-other-secret-value-0000000000'));
  assert.equal((await check(shapeline.sql, A)).status, 200);
  assert.equal((await check(shapeline.sql, { id: A.id, secret: 'some-other-secret-value-0000000000' })).status, 401);

  // ---------- registering a brand-new player ----------
  const B = { id: crypto.randomUUID(), secret: newSecret() };
  {
    const { sql, players } = gameSql();
    assert.equal((await check(sql, B, false)).body.exists, false);
    assert.ok(!store.players.has(B.id), 'register=false creates nothing');
    assert.equal((await check(sql, B)).body.exists, true);
    assert.ok(store.players.has(B.id)); assert.equal(players.get(B.id), await sha256(B.secret), 'game row kept for game tables');
    assert.equal([...store.devices.values()].find((d) => d.player === B.id)!.label, 'first');
  }
  // two concurrent first requests: one player, one device
  {
    const C = { id: crypto.randomUUID(), secret: newSecret() }, { sql } = gameSql();
    const results = await Promise.all([check(sql, C), check(sql, C), check(sql, C)]);
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results));
    assert.equal([...store.devices.values()].filter((d) => d.player === C.id).length, 1);
  }

  // Competing first requests with different secrets must never leave the losing secret in the game DB.
  {
    const id = crypto.randomUUID(), { sql, players } = gameSql();
    const candidates = [{ id, secret: newSecret() }, { id, secret: newSecret() }];
    const results = await Promise.all(candidates.map((p) => check(sql, p)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
    const winner = candidates[results.findIndex((r) => r.status === 200)];
    assert.equal(players.get(id), await sha256(winner.secret));
  }

  // ---------- status ----------
  assert.deepEqual((await call('status', { player: A })).body, { enabled: true, active: true });
  assert.deepEqual((await call('status', { player: { id: crypto.randomUUID(), secret: newSecret() } })).body, { enabled: true, active: true }, 'not migrated yet');
  assert.equal((await call('status', { player: { id: A.id, secret: newSecret() } })).status, 401);
  assert.equal((await call('status')).status, 401, 'needs player headers');

  // ---------- pair: start and redeem ----------
  assert.equal((await start({ id: crypto.randomUUID(), secret: newSecret() })).status, 401, 'unknown player cannot pair');
  assert.equal((await start({ id: A.id, secret: newSecret() })).status, 401);
  const s1 = await start(A);
  assert.equal(s1.status, 200);
  assert.match(String(s1.body.code), /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  assert.equal(s1.body.expiresAt, clock + 10 * 60_000);
  assert.ok(![...store.codes.keys()].includes(String(s1.body.code).replace('-', '')), 'only the hash is stored');
  const s2 = await start(A);
  assert.equal(store.codes.size, 1, 'a new code replaces the unused one');
  assert.equal((await redeem(s1.body.code)).status, 400, 'the replaced code no longer works');

  const A2 = { id: A.id, secret: newSecret() };
  const r1 = await redeem(String(s2.body.code).toLowerCase().replace('-', ' '), A2.secret);
  assert.equal(r1.status, 200, JSON.stringify(r1.body)); assert.deepEqual(r1.body, { playerId: A.id });
  assert.equal((await check(garden.sql, A2)).status, 200, 'the new device plays');
  assert.equal([...store.devices.values()].find((d) => d.hash === legacy[0].hash)!.revoked, null, 'the old device stays signed in');

  // the old device is now inactive everywhere
  const inactive = await check(garden.sql, A);
  assert.equal(inactive.status, 409); assert.equal(inactive.body.code, 'device_inactive'); assert.equal(inactive.body.error, '已在其他设备上登录');
  assert.equal((await check(shapeline.sql, A, false)).status, 409);
  assert.deepEqual((await call('status', { player: A })).body, { enabled: true, active: false });
  const inactiveStart = await start(A);
  assert.equal(inactiveStart.status, 409, 'only the active device creates codes'); assert.equal(inactiveStart.body.code, 'device_inactive');

  // ---------- takeover ----------
  assert.equal((await call('takeover', { player: { id: A.id, secret: newSecret() }, body: {} })).status, 401);
  assert.deepEqual((await call('takeover', { player: A, body: {} })).body, { ok: true });
  assert.equal((await check(garden.sql, A)).status, 200);
  assert.equal((await check(garden.sql, A2)).body.code, 'device_inactive', 'the other device is out now');
  assert.deepEqual((await call('takeover', { player: A2, body: {} })).body, { ok: true });
  assert.equal((await check(garden.sql, A2)).status, 200);

  // a device paired through the garden gets the players row other games' tables need
  {
    const woodslide = gameSql();
    assert.equal((await check(woodslide.sql, A2, false)).body.exists, true);
    assert.equal(woodslide.players.size, 0, 'reads never write');
    assert.equal((await check(woodslide.sql, A2)).status, 200);
    assert.equal(woodslide.players.get(A.id), await sha256(A2.secret));
  }

  // ---------- expired, used and wrong codes: one generic answer ----------
  const used = String((await start(A2)).body.code);
  assert.equal((await redeem(used)).status, 200);
  const usedAgain = await redeem(used);
  const expiredCode = String((await call('takeover', { player: A2, body: {} }), (await start(A2)).body.code));
  clock += 10 * 60_000 + 1;
  const expired = await redeem(expiredCode);
  const wrong = await redeem('2345-6789');
  const short = await redeem('ABC');
  for (const r of [usedAgain, expired, wrong, short]) {
    assert.equal(r.status, 400); assert.deepEqual(r.body, { error: usedAgain.body.error }, 'never reveals whether a code existed');
  }
  assert.equal((await call('pair/redeem', { body: { code: 'ABCD-EFGH', secret: 'short' } })).status, 400, 'secret must be 48 hex');
  assert.equal((await call('pair/redeem', { body: { code: 'ABCD-EFGH', secret: A2.secret.toUpperCase() } })).status, 400);

  // ---------- concurrent redeem of one code: exactly one device wins ----------
  store.attempts = [];
  const race = String((await start(A2)).body.code);
  const raced = await Promise.all([redeem(race), redeem(race), redeem(race)]);
  assert.equal(raced.filter((r) => r.status === 200).length, 1, JSON.stringify(raced));
  const winner = store.players.get(A.id)!.active!;
  assert.equal(store.devices.get(winner)!.label, 'paired');

  // a secret that already belongs to a device fails like a bad code and does not burn the code
  await call('takeover', { player: A2, body: {} });
  const reuse = String((await start(A2)).body.code);
  assert.equal((await redeem(reuse, A2.secret)).status, 400);
  assert.equal((await redeem(reuse)).status, 200, 'code still usable after the rejected secret');

  // ---------- device cap ----------
  store.attempts = [];
  await call('takeover', { player: A2, body: {} });
  const paired: { id: string; secret: string }[] = [];
  for (let i = 0; i < MAX_DEVICES + 2; i++) {
    clock += 60_000;
    const active = paired.at(-1) ?? A2;
    const code = String((await start(active)).body.code);
    const p = { id: A.id, secret: newSecret() };
    assert.equal((await redeem(code, p.secret)).status, 200);
    paired.push(p);
  }
  const live = [...store.devices.values()].filter((d) => d.player === A.id && d.revoked === null);
  assert.equal(live.length, MAX_DEVICES, 'at most 10 signed-in devices');
  assert.equal((await check(garden.sql, paired.at(-1)!)).status, 200, 'the newest device is active');
  assert.equal((await check(garden.sql, A)).status, 401, 'the least recently seen device was signed out');
  assert.equal((await call('takeover', { player: A, body: {} })).status, 401, 'revoked devices cannot take over');
  assert.equal((await check(garden.sql, paired[paired.length - 2])).body.code, 'device_inactive', 'recent devices stay signed in');

  // ---------- rate limit on failed redeems ----------
  store.attempts = [];
  for (let i = 0; i < 10; i++) assert.equal((await redeem('2222-2222', undefined, '198.51.100.9')).status, 400);
  const good = String((await start(paired.at(-1)!)).body.code);
  const limited = await redeem(good, undefined, '198.51.100.9');
  assert.equal(limited.status, 429, 'even a valid code is refused while limited');
  assert.ok(store.attempts.every((a) => !a.key.includes('198.51')), 'only the IP hash is stored');
  assert.equal((await redeem('2222-2222', undefined, '192.0.2.1')).status, 400, 'other clients are unaffected');
  clock += 15 * 60_000 + 1;
  const fresh = String((await start(paired.at(-1)!)).body.code);
  assert.equal((await redeem(fresh, undefined, '198.51.100.9')).status, 200, 'the window passes');

  // Concurrent failures cannot all pass a separate read-before-write limit check.
  store.attempts = [];
  const failures = await Promise.all(Array.from({ length: 25 }, () => redeem('2222-2222', undefined, '192.0.2.2')));
  assert.equal(failures.filter((r) => r.status === 400).length, PAIR_FAIL_LIMIT);
  assert.equal(failures.filter((r) => r.status === 429).length, 15);
  assert.equal(store.attempts.length, PAIR_FAIL_LIMIT);

  // ---------- last_seen_at is written at most every 5 minutes ----------
  store = new MemoryStore(); setIdentityStoreForTests(store);
  const D = { id: crypto.randomUUID(), secret: newSecret() }, { sql } = gameSql();
  await check(sql, D); await check(sql, D); await check(sql, D);
  assert.equal(store.touches, 0);
  clock += 5 * 60_000 + 1;
  await check(sql, D); await check(sql, D);
  assert.equal(store.touches, 1);

  // ---------- an un-migrated player's id cannot be claimed through a game they never played ----------
  {
    store = new MemoryStore(); setIdentityStoreForTests(store);
    const g = gameSql(), w = gameSql();
    setLegacyDbsForTests([g.sql, w.sql]);
    const V = { id: crypto.randomUUID(), secret: newSecret() };
    g.players.set(V.id, await sha256(V.secret)); // the victim only ever played the garden
    const attacker = { id: V.id, secret: newSecret() };
    assert.equal((await check(w.sql, attacker)).status, 401, 'another game\'s legacy row guards registration');
    assert.equal((await check(w.sql, attacker, false)).status, 401);
    assert.ok(!store.players.has(V.id), 'nothing was registered for the attacker');
    assert.ok(!w.players.has(V.id));
    assert.equal((await check(w.sql, V)).status, 200, 'the real player migrates from any game');
    assert.equal(w.players.get(V.id), await sha256(V.secret), 'and gets this game\'s row');
    // an old reset may have left different legacy secrets: either one is accepted for migration
    const R = { id: crypto.randomUUID(), secret: newSecret() }, old = newSecret();
    g.players.set(R.id, await sha256(old)); w.players.set(R.id, await sha256(R.secret));
    assert.equal((await check(g.sql, R)).status, 200);
    setLegacyDbsForTests(undefined);
  }

  // ---------- a secret already used by another player's device is rejected, not a 500 ----------
  {
    store = new MemoryStore(); setIdentityStoreForTests(store);
    const { sql } = gameSql();
    const X = { id: crypto.randomUUID(), secret: newSecret() };
    assert.equal((await check(sql, X)).status, 200);
    assert.equal((await check(sql, { id: crypto.randomUUID(), secret: X.secret })).status, 401);
  }

  // ---------- an inactive device polling status does not count as seen ----------
  {
    store = new MemoryStore(); setIdentityStoreForTests(store);
    const { sql } = gameSql();
    const Y = { id: crypto.randomUUID(), secret: newSecret() };
    await check(sql, Y);
    const code = (await start(Y)).body.code;
    assert.equal((await redeem(code)).status, 200);
    const before = store.touches;
    clock += 10 * 60_000;
    assert.deepEqual((await call('status', { player: Y })).body, { enabled: true, active: false });
    assert.equal(store.touches, before, 'inactive device was not touched');
  }

  // HttpError keeps older callers working: no code means no code field
  assert.deepEqual(await fail(new HttpError(403, 'x')).json(), { error: 'x' });
  console.log('identity: legacy fallback, migration, pairing, one active device, takeover, cap and rate limit passed');
} finally {
  Date.now = realNow;
  setIdentityStoreForTests(undefined);
  setLegacyDbsForTests(undefined);
}
