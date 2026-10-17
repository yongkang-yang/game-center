// Local-only interaction and visual evidence; screenshots belong to tmp/bd-188-shots, never the feature PR.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = resolve(process.argv[2] || 'work/bd188/shots'); await mkdir(output, { recursive: true });
const base = 'http://localhost:4321';
const player = { id: randomUUID(), secret: randomBytes(24).toString('hex') };
const headers = { 'x-player-id': player.id, 'x-player-secret': player.secret };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], requests = [], frames = [];
try {
  const api = await browser.newContext();
  const reply = await api.request.post(`${base}/api/garden`, { headers, data: { op: 'create', name: '宠物验收', nick: '甲' } });
  assert(reply.ok()); const { code } = await reply.json();
  const setup = async (data) => { assert((await api.request.post(`${base}/api/dev/js`, { data })).ok()); };
  await setup('g.loc=null; g.weather=null; g.happenings=[]; g.problems=[]; g.lastTick=now;');
  for (const [device, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Europe/Amsterdam' });
    await context.addInitScript(({ player, code }) => { localStorage.setItem('gamecenter:player', JSON.stringify(player)); localStorage.setItem('garden:code', code); }, { player, code });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (/models\/pets\//.test(r.url())) requests.push({ file: new URL(r.url()).pathname, status: r.status() }); });
    await page.goto(`${base}/garden/?h=12&low=1`, { timeout: 60000 });
    await page.locator('#loading.gone').waitFor({ state: 'attached', timeout: 60000 });
    await page.waitForFunction(() => !!window.garden?.state);
    if (device === 'desktop') {
      assert(!requests.length, 'unused companion assets must not join startup loading');
      await page.evaluate(() => window.garden.openShop('pet'));
      assert.equal(await page.locator('[data-adoptcompanion="bird"]').count(), 0);
      for (const kind of ['squirrel', 'rabbit', 'orange-cat']) {
        if (await page.locator('#shopModal').getAttribute('hidden') !== null) await page.evaluate(() => window.garden.openShop('pet'));
        await page.locator(`[data-adoptcompanion="${kind}"]`).click();
        await page.waitForFunction((kind) => !!window.garden.state.companions?.[kind], kind);
        await page.locator(`[data-companionpet="${kind}"]`).click();
        await page.waitForFunction(({ kind, id }) => !!window.garden.state.companions[kind].petted[id], { kind, id: player.id });
        await page.locator('#infoClose').click();
      }
      await setup('for(const p of Object.values(g.companions))p.fedUntil=now-1;');
      await page.evaluate(() => window.garden.refresh(false));
      await page.locator('[data-need="companion:rabbit"]').click();
      await page.locator('[data-companionfeed="rabbit"]').click();
      await page.waitForFunction(() => window.garden.state.companions.rabbit.fedUntil > Date.now());
      await page.screenshot({ path: `${output}/desktop-care-panel.png` });
      await page.locator('#infoClose').click();
      const persisted = await api.request.get(`${base}/api/garden?code=${code}`, { headers });
      assert((await persisted.json()).garden.companions.rabbit.petted[player.id]);
      // An unguarded bird stays visible and has a real server seed target.
      await setup("for(const p of Object.values(g.companions))p.fedUntil=now-1;g.plots[0]={species:'tulip',seed:42,plantedAt:now,plantedBy:g.members[0].id,growth:0,updatedAt:now,wateredUntil:now};g.problems=[{id:'review-bird',kind:'bird',target:0,at:now}];");
    }
    await page.evaluate(() => window.garden.refresh(false));
    await page.waitForFunction(() => [...window.garden.world.companions.group.children].every((g) => g.children[0].children.find((o) => o.type === 'LOD')?.levels.length === 2));
    await page.waitForFunction(() => window.garden.world.problems.children.some((g) => g.userData.pid === 'review-bird'));
    await page.evaluate(() => {
      const w = window.garden.world;
      window.drawPetReview = w.update.bind(w); w.update = () => {};
      const positions = [[2.3, 0, 5.3], [3.4, 0, 5.1], [4.5, 0, 4.6]];
      w.companions.group.children.forEach((g, i) => { g.position.set(...positions[i]); g.rotation.y = .6; });
      for (const p of w.companions.pets.values()) { p.timer = 999; p.path = []; p.mode = 'idle'; }
    });
    for (const hour of [12, 0]) for (const close of [false, true]) {
      await page.evaluate(({ hour, close, mobile }) => {
        const w = window.garden.world;
        w.hourOverride = hour;
        if (close) { w.controls.target.set(3.4, .35, 4.9); w.camera.position.set(mobile ? 7 : 7, mobile ? 4.8 : 3.7, mobile ? 12.5 : 10.5); }
        else w.flyTo('overview', true);
        w.applyTime(true); w.t = 3; window.drawPetReview(0);
      }, { hour, close, mobile: device === 'mobile' });
      const filename = `${device}-${hour === 12 ? 'day' : 'night'}-${close ? 'close' : 'default'}.png`;
      await page.screenshot({ path: `${output}/${filename}`, animations: 'disabled' }); frames.push(filename);
    }
    if (device === 'desktop') {
      // Actual scene picking opens the companion's care panel.
      const at = await page.evaluate(() => { const w = window.garden.world; return w.toScreen(w.companions.group.children[1].position.clone().setY(.3)); });
      await page.mouse.click(at.x, at.y);
      await page.locator('[data-companionpet="rabbit"]').waitFor({ state: 'visible' });
      await page.locator('#infoClose').click();
    }
    await context.close();
  }
  // Bird loss and replanting cross API -> sim -> response, without editing production state.
  await setup("g.problems=[{id:'late-bird',kind:'bird',target:0,at:now-7*3600000}];g.plots[0].plantedAt=now-8*3600000;for(const p of Object.values(g.companions))p.fedUntil=now-1;");
  let state = await (await api.request.get(`${base}/api/garden?code=${code}`, { headers })).json();
  assert.equal(state.garden.plots[0], null); assert(state.garden.seedLosses.length > 0);
  const planted = await api.request.post(`${base}/api/garden`, { headers, data: { op: 'act', code, actions: [{ op: 'plant', plot: 0, species: 'tulip', seed: 17 }] } });
  assert(planted.ok()); assert((await planted.json()).garden.plots[0]);
  assert.deepEqual(errors, []); assert(requests.every((r) => r.status === 200));
  await writeFile(`${output}/browser-report.json`, JSON.stringify({ errors, requests, frames, checks: ['UI adoption and care', 'scene picking', 'API persistence', 'no bird adoption', 'deferred models', 'server seed loss and replant'], note: 'In-memory local garden; fixed poses/cameras; no production writes.' }, null, 2));
  console.log(JSON.stringify({ errors, frames, modelResponses: requests.length }));
} finally { await browser.close(); }
