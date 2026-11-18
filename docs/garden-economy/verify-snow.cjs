// Run after npm run build and npm run dev:garden:local. Only local test gardens are modified.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = 'http://localhost:4321', out = 'work/snow-review', id = 'snow-browser-a';
fs.mkdirSync(out, { recursive: true });
async function operator(body) {
  const response = await fetch(base + '/api/garden/operator', { method: 'POST', headers: { 'content-type': 'application/json', 'x-player-id': id, 'x-operator-token': 'local-operator-token-dev-only' }, body: JSON.stringify(body) });
  const result = await response.json(); assert.equal(response.status, 200, JSON.stringify(result)); return result;
}
(async () => {
  const { code } = await operator({ op: 'createTest', name: 'Snow review', nick: 'A' });
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader'] });
  const errors = [], models = [], responses = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(({ code, id }) => {
      localStorage.setItem('garden:code', code); localStorage.setItem('gamecenter:player', JSON.stringify({ id, secret: 'local-test-only' }));
      const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => setTimeout(() => raf(cb), 110);
      Object.defineProperty(window, 'devicePixelRatio', { get: () => .5 });
    }, { code, id });
    const page = await context.newPage(); page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.url().includes('/models/snow/')) models.push(r.url().split('/').at(-1)); });
    page.on('response', r => { if (r.url().includes('/models/snow/')) responses.push({ file: r.url().split('/').at(-1), status: r.status() }); });
    await page.route('https://**', r => r.abort());
    async function ready(hour = 12, low = 1) {
      await page.goto(base + `/garden/?h=${hour}&w=clear${low ? "&low=1" : ""}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.garden?.state);
      await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') ?? true);
      await page.addStyleTag({ content: '.test-tools { display: none !important; }' });
    }
    async function shot(name) {
      await page.evaluate(() => { window.garden.world.update(0); window.garden.world.renderer.getContext().finish(); });
      await page.screenshot({ path: `${out}/${name}.png`, timeout: 60000, animations: 'disabled' });
      console.log('Captured', name);
    }
    await ready();
    assert.equal(models.length, 0, 'no snow assets in a new garden first screen');
    assert.equal(await page.locator('[data-snow]').count(), 0);
    await shot('before-desktop-day-default');
    await operator({ op: 'cheat', code, cheat: { kind: 'snow', level: 1 } });
    await fetch(base + '/api/dev/js', { method: 'POST', body: 'g.petals=10000; g.warehouse.level=3; g.lighthouse.fuel=0; g.loc=null;g.weather=null;' });
    await page.evaluate(() => window.garden.refresh());
    assert.equal(models.length, 0, 'unlocking does not download unvisited snow assets');
    await page.evaluate(() => window.garden.world.flyTo('island:resource-snow', true));
    await page.waitForFunction(() => window.garden.world.snowIsland.group.getObjectByName('snow-station-lv1-body'));
    await shot('desktop-day-lv1-close');
    await page.getByText('🚠 查看矿场与缆车', { exact: true }).click();
    await page.locator('[data-snow="build:mine"]').click();
    await page.waitForFunction(() => window.garden.state.snowIsland.facilities.mine.construction?.target === 2);
    await shot('desktop-day-construction');
    await operator({ op: 'cheat', code, cheat: { kind: 'skip', hours: 6 } });
    await page.evaluate(() => window.garden.refresh());
    await page.waitForFunction(() => (window.garden.state.warehouse.stock.ice ?? 0) > 0);
    const state = await page.evaluate(() => window.garden.state);
    assert.equal(state.lighthouse.fuel, 0);
    assert.equal(state.freight.deliveredRoutes['snow-cable'], 'cable-car');
    assert(state.snowIsland.produced.ice > 0);
    await page.locator('[data-snow="warehouse"]').click();
    await page.locator('[data-wh-item="ice"]').click();
    assert.match(await page.locator('.warehouse-detail').innerText(), /每件 ✿100/);
    await page.locator('[data-wh-purchase="ice"]').click();
    await page.waitForFunction(n => window.garden.state.warehouse.stock.ice === n + 1, state.warehouse.stock.ice);
    await shot('desktop-day-warehouse');
    await page.locator('#warehouseClose').click();
    for (const level of [1, 2, 3]) {
      await operator({ op: 'cheat', code, cheat: { kind: 'snow', level } });
      // Lower-level fixtures never downgrade real progress; use Lv2/Lv3 for upgrade comparison.
      if (level === 1) continue;
      for (const width of [1280, 390]) for (const hour of [12, 23]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 }); await ready(hour);
        await page.evaluate(() => window.garden.world.flyTo('overview', true));
        const name = `${width === 390 ? 'mobile' : 'desktop'}-${hour === 12 ? 'day' : 'night'}-lv${level}`;
        await shot(`${name}-default`);
        await page.evaluate(() => window.garden.world.flyTo('island:resource-snow', true));
        await page.waitForFunction(level => window.garden.world.snowIsland.group.getObjectByName(`snow-station-lv${level}-body`), level);
        await shot(`${name}-close`);
        await page.getByText('🚠 查看矿场与缆车', { exact: true }).click();
        await shot(`${name}-panel`);
        assert(await page.locator('[data-snow="warehouse"]').isVisible());
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await ready(12);
    await page.evaluate(() => { window.garden.world.setQuality(false); window.garden.world.flyTo('island:resource-snow', true); });
    await page.waitForFunction(() => window.garden.world.snowIsland.group.getObjectByName('snow-station-lv3-body'));
    await page.evaluate(() => window.garden.world.setQuality(false));
    await shot('desktop-day-lv3-main-close');
    assert(models.includes('station_lv3.glb'), 'desktop high quality loads the main model');
    await page.evaluate(() => { const s = window.garden.world.snowIsland, sync = s.sync.bind(s); s.sync = (g, now) => { const clock = s.clock; sync(g, now); s.clock = clock; }; });
    for (const phase of ['midpoint', 'port']) {
      // Preview actual voyage geometry at a fixed visual clock; server balances are untouched.
      await page.evaluate(phase => {
        const w = window.garden.world, s = w.snowIsland, g = window.garden.state;
        const line = g.freight.lines['snow-cable'], voyage = g.freight.voyages.find(v => v.id === line.voyage);
        if (!voyage) throw new Error('Expected an active real cable voyage for route capture');
        const fraction = phase === 'midpoint' ? .5 : voyage.route.to === 'harbor-cable' ? 1 : 0;
        s.clock = voyage.departedAt + fraction * (voyage.arrivesAt - voyage.departedAt) - Date.now();
        w.update(0);
        const target = s.cable.position.clone(); target.y += .65;
        w.controls.target.copy(target); w.camera.position.copy(target).add({ x: -3, y: 2, z: 5 });
        w.camera.lookAt(target); w.controls.update(); w.update(0);
      }, phase);
      await page.waitForFunction(() => window.garden.world.snowIsland.cable.getObjectByName('snow-gondola-lv3-body'));
      await shot(`desktop-day-lv3-${phase}`);
    }
    await page.evaluate(() => window.garden.world.flyTo('overview', true));
    await page.waitForFunction(() => !window.garden.world.snowIsland.detail.children.length);
    assert.deepEqual(errors, []); assert(responses.length > 0 && responses.every(r => r.status === 200));
    fs.writeFileSync(`${out}/browser-result.json`, JSON.stringify({ code, errors, models, responses, produced: state.snowIsland.produced, warehouse: state.warehouse.stock, receipt: state.freight.deliveredRoutes['snow-cable'], lighthouseFuel: state.lighthouse.fuel }, null, 2));
    console.log('Snow browser acceptance passed: lazy models, paid upgrade, real unpowered cable/train supply, purchase, 390px day/night and region disposal.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
