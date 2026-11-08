// Exercise real client transports with isolated fetch/storage/event doubles, without a browser or database.
import assert from 'node:assert/strict';
import { api, getPlayer, ApiError, identityApi } from '../src/net';
import * as shapeline from '../../shapeline/src/cloud';
import * as woodslide from '../../woodslide/src/cloud';

const originalFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent');
const storage = new Map<string, string>();
const player = { id: crypto.randomUUID(), secret: 'a'.repeat(48) };
const events: string[] = [];
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
} });
Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: (event: Event) => { events.push(event.type); return true; } });
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
try {
  storage.set('gamecenter:player', JSON.stringify(player));
  globalThis.fetch = async () => response({ error: '已在其他设备上登录', code: 'device_inactive' }, 409);
  for (let i = 0; i < 2; i++) await assert.rejects(api.get('ABCDEF'), (e: unknown) => e instanceof ApiError && e.code === 'device_inactive');
  assert.deepEqual(events, ['garden:device-inactive'], 'server inactivity dispatches only once');

  // A mid-request local identity switch retains its old 409 meaning and does not dispatch inactivity.
  events.length = 0;
  globalThis.fetch = async () => {
    storage.set('gamecenter:player', JSON.stringify({ ...player, secret: 'b'.repeat(48) }));
    return response({});
  };
  await assert.rejects(api.get('ABCDEF'), (e: unknown) => e instanceof ApiError && e.status === 409 && e.code === undefined && e.message.includes('玩家已切换'));
  assert.deepEqual(events, []);
  storage.set('gamecenter:player', JSON.stringify(player));

  let probes = 0;
  globalThis.fetch = async (_url, options) => {
    probes++;
    const id = new Headers(options?.headers).get('x-player-id');
    return id === player.id ? response({ error: '同步码不匹配' }, 401) : response({ enabled: true, active: true });
  };
  assert.deepEqual(await identityApi.status(), { enabled: true, active: false, revoked: true }, 'a removed device is reported, so it can pair again');
  assert.equal(probes, 1); assert.deepEqual(getPlayer(), player, 'status itself does not replace credentials');
  globalThis.fetch = async () => response({ enabled: false, active: true });
  assert.equal((await identityApi.status()).enabled, false);

  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/identity/pair/redeem', 'no code in a URL');
    assert.equal(options?.cache, 'no-store');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.code, 'ABCD-EFGH'); assert.match(body.secret, /^[a-f0-9]{48}$/);
    assert.notEqual(body.secret, player.secret);
    return response({ playerId: player.id });
  };
  const paired = await identityApi.redeem('ABCD-EFGH');
  assert.equal(paired.id, player.id); assert.deepEqual(getPlayer(), paired);

  for (const cloud of [shapeline, woodslide]) {
    const imported = cloud.playerFromCode(cloud.syncCode(player));
    assert.deepEqual(imported, player, '80-character sync imports remain compatible');
    globalThis.fetch = async () => response({ error: '已在其他设备上登录', code: 'device_inactive' }, 409);
    const result = await cloud.cloudLoad(player);
    assert.ok(!result.ok && result.inactive && !result.offline);
    assert.equal(await cloud.cloudSave(player, { v: 1 }, 1), 'device_inactive');
    globalThis.fetch = async () => response({ error: 'different conflict' }, 409);
    const conflict = await cloud.cloudLoad(player);
    assert.ok(!conflict.ok && !conflict.inactive);
    assert.equal(await cloud.cloudSave(player, { v: 1 }, 1), false);
    globalThis.fetch = async () => response({ save: null });
    assert.deepEqual(await cloud.cloudLoad(player), { ok: true, save: null });
    assert.equal(await cloud.cloudSave(player, { v: 1 }, 1), true);
  }
  console.log('identity client: inactive event, local switch, revoked discovery, body-only pairing and puzzle sync compatibility passed');
} finally {
  globalThis.fetch = originalFetch;
  for (const [name, descriptor] of [['localStorage', originalStorage], ['dispatchEvent', originalDispatch]] as const) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
}
