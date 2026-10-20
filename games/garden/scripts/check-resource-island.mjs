// Local memory API only. Review screenshots stay in ignored work/, never in the PR tree.
import { chromium } from 'playwright';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const output = resolve(process.argv[2] || 'work/bd226/browser'); await mkdir(output, { recursive: true });
const shipsOnly = process.argv[3] === 'ships';
const flowOnly = process.argv[3] === 'flow';
const base = 'http://127.0.0.1:4321';
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const errors = [], frames = [], api = await browser.newContext();
const players = ['甲', '乙'].map((nick) => ({ nick, id: randomUUID(), secret: randomBytes(24).toString('hex') }));
const headers = (player) => ({ 'x-player-id': player.id, 'x-player-secret': player.secret });
try {
  const created = await api.request.post(`${base}/api/garden`, { headers: headers(players[0]), data: { op: 'create', name: '海滩船运验收', nick: '甲' } }); assert(created.ok());
  const { code } = await created.json();
  assert((await api.request.post(`${base}/api/garden`, { headers: headers(players[1]), data: { op: 'join', code, nick: '乙' } })).ok());
  const configure = async (script) => { const res = await api.request.post(`${base}/api/dev/js`, { data: script }); assert(res.ok()); };
  await configure(`g.loc=null;g.weather=null;g.petals=20000;g.warehouse.level=3;g.warehouse.stock={};g.expansion.built=['factory','resource-beach'].map(project=>({project,at:now,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)}));g.islands.push({id:'resource-beach',theme:'resource-beach',region:'industry',at:{x:-58,y:-.5,z:2},rot:0,level:1});`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Amsterdam' });
  await context.addInitScript(({ player, code }) => { localStorage.setItem('gamecenter:player', JSON.stringify(player)); localStorage.setItem('garden:code', code); }, { player: players[0], code });
  const page = await context.newPage(); page.setDefaultTimeout(90000); page.on('pageerror', (e) => { errors.push(e.message); console.error('pageerror', e.message); });
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.goto(`${base}/garden/?h=12&w=clear&low=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => !!window.garden, undefined, { timeout: 90000 });
  await page.evaluate(() => { const w = window.garden.world; w.reviewDraw = w.draw.bind(w); w.draw = () => {}; w.renderer.shadowMap.enabled = false; });
  await page.waitForFunction(() => window.garden?.state && document.querySelector('#loading').classList.contains('gone'), undefined, { timeout: 90000 });
  console.log('initial garden loaded');
  const refresh = () => page.evaluate(() => window.garden.refresh(false));
  const build = async (id) => {
    const pending = page.waitForResponse((response) => {
      if (!response.url().endsWith('/api/garden') || response.request().method() !== 'POST') return false;
      return response.request().postDataJSON()?.actions?.some((a) => a.op === 'buildResourceFacility' && a.facility === id);
    });
    await page.locator(`[data-resource="build:${id}"]`).dispatchEvent('click');
    const response = await pending; assert(response.ok());
    const { garden } = await response.json();
    const startedAt = garden.resourceIsland.facilities[id].construction.startedAt;
    await page.waitForFunction(({ id, startedAt }) => window.garden.state.resourceIsland.facilities[id].construction?.startedAt === startedAt, { id, startedAt });
  };
  const skip = async (h) => { assert((await api.request.post(`${base}/api/dev/skip?h=${h}`)).ok()); await refresh(); };
  const hide = () => page.evaluate(() => {
    document.getElementById('infoClose').click();
    document.querySelectorAll('.modal').forEach((e) => { e.hidden = true; });
    document.getElementById('toasts').replaceChildren();
  });
  const frame = async (name, hour, view, close = false) => {
    if (flowOnly || shipsOnly && !name.includes('ship')) return;
    await hide();
    await page.waitForTimeout(300); // allow viewport ResizeObserver camera framing to settle
    await page.evaluate(({ hour, view, close }) => {
      const w = window.garden.world; w.hourOverride = hour; w.flyTo(view, true); w.applyTime(true);
      // The sailboat pier on the industrial port's rim (WORLD_PLAN.beach.dock), seen from the beach side.
      if (close) { const far = w.camera.aspect < 1 ? 1.8 : 1; w.camera.position.set(-33.3 - 11 * far, 7 * far, -6.8 + 12 * far); w.controls.target.set(-33.3, .4, -6.8); w.controls.update(); }
      if (close === 'ship') {
        w.update(0);
        const ship = w.resourceIsland.boat.position.clone();
        w.controls.target.copy(ship).add({ x: 0, y: 1, z: 0 });
        w.camera.position.copy(ship).add({ x: w.camera.aspect < 1 ? 7 : 4, y: 3.4, z: w.camera.aspect < 1 ? 10 : 6 }); w.controls.update();
      }
      w.update(0); w.reviewDraw();
    }, { hour, view, close });
    const file = `${name}.png`; await page.screenshot({ path: `${output}/${file}` });
    const data = await page.evaluate(() => { const w = window.garden.world, r = w.resourceIsland;
      let triangles = 0; r.group.traverse((o) => { if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
      return { camera: w.camera.position.toArray(), target: w.controls.target.toArray(), detail: r.detail.visible, detailChildren: r.detail.children.length, triangles,
        mounts: r.detail.children.map((c) => c.name).filter(Boolean), renderer: w.renderer.info.render }; });
    frames.push({ file, hour, view, ...data }); console.log(file, JSON.stringify(data));
  };
  await frame('desktop-natural-day', 12, 'island:resource-beach');
  await frame('desktop-natural-night', 22, 'island:resource-beach');
  await page.setViewportSize({ width: 390, height: 844 });
  await frame('mobile-natural-day', 12, 'island:resource-beach');
  await frame('mobile-natural-night', 22, 'island:resource-beach');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('[data-need="resource-island"]').dispatchEvent('click');
  for (const id of ['logging', 'quarry', 'sand', 'port']) {
    await build(id);
  }
  await skip(.5);
  await build('sailboat');
  await skip(.5);
  assert(await page.evaluate(() => Object.values(window.garden.state.resourceIsland.facilities).every((f) => f.level === 1)));
  assert(await page.evaluate(() => window.garden.state.freight.voyages.length > 0));
  await frame('desktop-lv1-day', 12, 'island:resource-beach');
  await frame('desktop-lv1-night', 22, 'island:resource-beach');
  await frame('desktop-lv1-port', 12, 'island:resource-beach', true);
  await skip(1);
  const read = async (player) => { const response = await api.request.get(`${base}/api/garden?code=${code}`, { headers: headers(player) }); assert(response.ok()); return (await response.json()).garden; };
  const a = await read(players[0]), b = await read(players[1]);
  assert.deepEqual(a.warehouse.stock, b.warehouse.stock); assert.deepEqual(a.freight, b.freight);
  assert(Object.values(b.warehouse.stock).some((n) => n > 0), 'actual arrival reaches shared stock');
  const second = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Amsterdam' });
  await second.addInitScript(({ player, code }) => { localStorage.setItem('gamecenter:player', JSON.stringify(player)); localStorage.setItem('garden:code', code); }, { player: players[1], code });
  const secondPage = await second.newPage(); secondPage.on('pageerror', (e) => errors.push(e.message));
  await secondPage.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await secondPage.goto(`${base}/garden/?h=12&w=clear&low=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await secondPage.waitForFunction(() => !!window.garden, undefined, { timeout: 90000 });
  await secondPage.evaluate(() => { window.garden.world.draw = () => {}; });
  await secondPage.waitForFunction(() => window.garden?.state && document.querySelector('#loading').classList.contains('gone'), undefined, { timeout: 90000 });
  assert.deepEqual(await secondPage.evaluate(() => window.garden.state.warehouse.stock), b.warehouse.stock);
  await second.close();
  // Real UI upgrades, retaining the issue's independent levels and construction times.
  for (const [level, hours] of [[2, 2], [3, 4]]) {
    await hide(); await page.locator('[data-need="resource-island"]').dispatchEvent('click');
    for (const id of ['logging', 'quarry', 'sand', 'port', 'sailboat']) {
      await build(id);
    }
    await skip(hours);
    assert(await page.evaluate((level) => Object.values(window.garden.state.resourceIsland.facilities).every((f) => f.level === level), level));
  }
  for (const [device, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const [period, hour] of [['day', 12], ['night', 22]]) {
      await frame(`${device}-default-${period}`, hour, 'overview');
      await frame(`${device}-lv3-${period}`, hour, 'island:resource-beach');
      await frame(`${device}-port-${period}`, hour, 'island:resource-beach', true);
    }
    if (!shipsOnly && !flowOnly) {
      await page.locator('[data-need="resource-island"]').dispatchEvent('click');
      await page.screenshot({ path: `${output}/${device}-panel.png` });
      await page.locator('#info').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.screenshot({ path: `${output}/${device}-panel-transport.png` });
    }
  }
  await skip(.6);
  for (const [device, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await frame(`${device}-ship-day`, 12, 'island:resource-beach', 'ship');
    await frame(`${device}-ship-night`, 22, 'island:resource-beach', 'ship');
  }
  await hide(); await page.locator('#btnWarehouse').dispatchEvent('click');
  await page.locator('[data-wh-item="sand"]').dispatchEvent('click');
  await page.locator('[data-wh-purchase-quantity]').selectOption('2');
  const beforePurchase = await page.evaluate(() => ({ stock: window.garden.state.warehouse.stock.sand, petals: window.garden.state.petals }));
  await page.locator('[data-wh-purchase="sand"]').dispatchEvent('click');
  await page.waitForFunction((before) => window.garden.state.petals === before.petals - 70, beforePurchase);
  assert.equal(await page.evaluate(() => window.garden.state.warehouse.stock.sand), beforePurchase.stock + 2);
  await page.locator('[data-wh-purchase="sand"]').scrollIntoViewIfNeeded();
  if (!flowOnly) await page.screenshot({ path: `${output}/mobile-purchase.png` });
  assert.deepEqual(errors, []);
  assert(frames.filter((f) => f.view === 'overview').every((f) => !f.detail && f.detailChildren === 0), 'returning home releases detail geometry');
  await writeFile(`${output}/report${shipsOnly ? '-ships' : flowOnly ? '-flow' : ''}.json`, JSON.stringify({ errors, frames, synchronizedStock: b.warehouse.stock,
    note: 'Local memory API, real UI construction/upgrades/purchase, two player contexts, software Chromium, frozen draw during captures, shadow maps disabled; no production writes or physical-device FPS claim.' }, null, 2));
} finally { await browser.close(); }
