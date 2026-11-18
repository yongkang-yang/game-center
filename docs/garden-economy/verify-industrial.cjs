// Run against npm run dev:garden:local after building. Uses local test fixtures only.
// Set PLAYWRIGHT_MODULE to an installed Playwright/Playwright Core module if needed.
// Screenshots and results are written only to ignored work/industrial-progression/.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = 'http://localhost:4321';
const out = 'work/industrial-progression';
const id = 'industrial-local-review-a';
async function post(path, data, extra = {}) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-player-id': id, ...extra }, body: JSON.stringify(data) });
  const value = await r.json(); assert.equal(r.status, 200, JSON.stringify(value)); return value;
}
(async () => {
  const { code } = await post('/api/garden/operator', { op: 'createTest', name: 'Industrial review', nick: 'A' }, { 'x-operator-token': 'local-operator-token-dev-only' });
  await post('/api/garden/operator', { op: 'cheat', code, cheat: { kind: 'industry', level: 2 } }, { 'x-operator-token': 'local-operator-token-dev-only' });
  await fetch(base + '/api/dev/js', { method: 'POST', body: 'g.petals=1000; g.warehouse.level=2; g.warehouse.stock={wood:4,ore:2,fuel:1}; g.loc=null; g.weather=null;' });
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader'] });
  const errors = [], actions = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(({ id, code }) => {
      localStorage.setItem('gamecenter:player', JSON.stringify({ id, secret: 'local-test-only' }));
      localStorage.setItem('garden:code', code);
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = cb => setTimeout(() => raf(cb), 120);
      Object.defineProperty(window, 'devicePixelRatio', { get: () => .5 });
    }, { id, code });
    const page = await ctx.newPage(); page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', async r => {
      if (r.url().endsWith('/api/garden') && r.request().method() === 'POST') {
        const b = r.request().postDataJSON();
        if (b.op === 'act') actions.push({ actions: b.actions, status: r.status() });
      }
    });
    await page.route('https://**', r => r.abort());
    await page.goto(base + '/garden/?h=12&w=clear&low=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.garden?.state);
    await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') ?? true);
    await page.addStyleTag({ content: '.test-tools { display: none !important; }' });
    async function shot(name) {
      console.log('Capture', name);
      await page.evaluate(() => { window.garden.world.update(0); window.garden.world.renderer.getContext().finish(); });
      await page.screenshot({ path: `${out}/${name}.png`, animations: 'disabled', timeout: 60000 });
    }
    await shot('desktop-day-default');
    await page.locator('#btnWarehouse').click();
    await page.locator('[data-wh-item="wood"]').click();
    await shot('desktop-day-warehouse');
    const before = await page.evaluate(() => window.garden.state.petals);
    await page.locator('[data-wh-sell="wood"]').click();
    await page.waitForFunction(before => window.garden.state.petals === before + 1, before);
    await page.locator('[data-wh-tab="1"]').click();
    await page.locator('[data-wh-item="fuel"]').click();
    await page.locator('[data-wh-purchase-quantity]').selectOption('2');
    await page.locator('[data-wh-purchase="fuel"]').click();
    await page.waitForFunction(() => window.garden.state.warehouse.stock.fuel === 3);
    assert.equal(await page.evaluate(() => window.garden.state.petals), before + 1 - 120);
    await shot('desktop-day-fuel');
    await page.locator('[data-wh-tab="5"]').click();
    await page.locator('[data-wh-workshops]').click();
    assert(await page.locator('#warehouseModal').isHidden());
    assert.equal(await page.locator('#btnWarehouse').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'infoClose');
    await page.locator('#info [data-industry="factory:blacksmith"]').click();
    await page.locator('[data-industry="queue:blacksmith:steel"]').click();
    await page.waitForFunction(() => window.garden.state.industry.queues.blacksmith?.length === 1);
    await shot('desktop-day-workshop');
    const response = await fetch(base + '/api/garden?code=' + code, { headers: { 'x-player-id': id } });
    const { garden } = await response.json();
    assert.equal(garden.industry.queues.blacksmith[0].amount, 2);
    assert.deepEqual(garden.industry.queues.blacksmith[0].awaitingInputs, { metal: 4 });
    await page.locator('#infoClose').click();
    await page.locator('#btnWarehouse').click();
    await page.locator('[data-wh-tab="1"]').click();
    await page.locator('[data-wh-item="steel"]').click();
    assert.match(await page.locator('.warehouse-detail').innerText(), /等待原料到站/);
    assert.equal(await page.locator('[data-wh-ship]').count(), 0);
    await shot('desktop-day-waiting-order');
    await page.locator('#warehouseClose').click();
    // Fixed conditions for UI and scene acceptance, repeated at both viewport sizes.
    for (const hour of [12, 23]) {
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await page.goto(base + `/garden/?h=${hour}&w=clear&low=1`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.garden?.state);
        await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') ?? true);
    await page.addStyleTag({ content: '.test-tools { display: none !important; }' });
        const name = `${width === 390 ? 'mobile' : 'desktop'}-${hour === 12 ? 'day' : 'night'}`;
        await shot(`${name}-default`);
        await page.evaluate(() => window.garden.world.flyTo('island:factory', true));
        await page.waitForTimeout(2200);
        await shot(`${name}-close`);
        await page.locator('#btnWarehouse').click();
        await page.locator('[data-wh-tab="5"]').click();
        await page.locator('[data-wh-workshops]').click();
        await page.locator('#info [data-industry="factory:mixer"]').click();
        await shot(`${name}-workshop`);
        assert(await page.locator('[data-industry="queue:mixer:asphalt"]').isVisible());
      }
    }
    assert.deepEqual(errors, []);
    assert(actions.some(r => r.actions.some(a => a.op === 'sell') && r.status === 200));
    assert(actions.some(r => r.actions.some(a => a.op === 'emergencyPurchase') && r.status === 200));
    assert(actions.some(r => r.actions.some(a => a.op === 'queueFactory') && r.status === 200));
    fs.writeFileSync(`${out}/browser-result.json`, JSON.stringify({ code, errors, actions, persistedOrder: garden.industry.queues.blacksmith[0] }, null, 2));
    console.log('Browser API checks passed: sale, fuel purchase, queued production, persisted snapshot, desktop/mobile day/night.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
