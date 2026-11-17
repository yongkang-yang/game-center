// Fixed-camera appearance and early-game warehouse verification against the local built app.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const base = 'http://localhost:4321';
const out = process.argv[2] || 'work/garden-polish/after';
const compareOnly = process.argv.includes('--baseline');
fs.mkdirSync(out, { recursive: true });

async function run() {
  const id = randomUUID();
  const headers = { 'content-type': 'application/json', 'x-player-id': id, 'x-operator-token': 'local-operator-token-dev-only' };
  async function operator(body) {
    const res = await fetch(base + '/api/garden/operator', { method: 'POST', headers, body: JSON.stringify(body) });
    assert(res.ok, await res.clone().text());
    return res.json();
  }
  const { code } = await operator({ op: 'createTest', name: 'Garden polish', nick: 'A' });
  const fixture = await fetch(base + '/api/dev/js', { method: 'POST', body: `if (g.test && g.members[0].id === ${JSON.stringify(id)}) { g.warehouse.stock = { stone: 45, wood: 5 }; g.loc = null; g.weather = null; }` });
  assert(fixture.ok);
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader'] });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(({ code, id }) => {
      localStorage.setItem('garden:code', code);
      localStorage.setItem('gamecenter:player', JSON.stringify({ id, secret: 'local-test-only' }));
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => setTimeout(() => raf(callback), 130);
      Object.defineProperty(window, 'devicePixelRatio', { get: () => .75 });
    }, { code, id });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://**', route => route.abort());
    async function ready(hour, low) {
      await page.goto(base + `/garden/?h=${hour}&w=clear&low=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.garden?.state && document.querySelector('#loading')?.classList.contains('gone'));
      await page.addStyleTag({ content: '.test-tools { display:none!important; }' });
      await page.evaluate(low => window.garden.world.setQuality(low), low);
    }
    async function shot(name) {
      await page.evaluate(() => { const w = window.garden.world; w.update(0); w.renderer.getContext().finish(); });
      await page.screenshot({ path: `${out}/${name}.png`, timeout: 60000, animations: 'disabled' });
      console.log('Captured', name);
    }
    async function view(key, model) {
      await page.evaluate(key => { const w = window.garden.world; w.flyTo(key, true); w.update(0); }, key);
      if (model) await page.waitForFunction(model => !!window.garden.world.scene.getObjectByName(model), model);
    }

    if (!compareOnly) {
      await ready(12, true);
      const before = await page.evaluate(() => window.garden.state);
      assert.equal(before.expansion.built.length, 0);
      await page.locator('#btnWarehouse').click();
      await page.locator('[data-wh-quick-sell="stone"]').click();
      await page.locator('[data-wh-sell-quantity]').selectOption('20');
      assert.match(await page.locator('.wh-sale').innerText(), /40 SP/);
      await shot('desktop-stone-quote');
      const saved = page.waitForResponse(res => res.url().endsWith('/api/garden') && res.request().method() === 'POST');
      await page.locator('[data-wh-sell="stone"]').click();
      assert.equal((await saved).status(), 200);
      await page.waitForFunction(() => window.garden.state.warehouse.stock.stone === 25);
      await page.evaluate(() => window.garden.refresh());
      const after = await page.evaluate(() => window.garden.state);
      assert.equal(after.petals, before.petals + 20);
      assert.equal(after.warehouse.stock.wood, 5);
      assert.equal(after.warehouse.central.history.at(-1).amount, -20);
      assert.equal(after.warehouse.central.history.at(-1).reason, '出售');
      await shot('desktop-stone-sale');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('.wh-sale').scrollIntoViewIfNeeded();
      await shot('mobile-stone-sale');
      console.log('Sold 20 starter stones for 20 petals and freed 40 SP');
    }

    await operator({ op: 'cheat', code, cheat: { kind: 'tropical', level: 3 } });
    await operator({ op: 'cheat', code, cheat: { kind: 'snow', level: 3 } });
    for (const width of [1280, 390]) for (const hour of [12, 23]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await ready(hour, width === 390);
      const label = `${width === 390 ? 'mobile' : 'desktop'}-${hour === 12 ? 'day' : 'night'}`;
      await view('overview'); await shot(label + '-manor');
      await view('island:resource-tropical', 'tropical-depot-lv3-body'); await shot(label + '-tropical');
      if (width === 1280 && hour === 12) {
        await view('island:runway-2', 'airport-terminal-body'); await shot(label + '-airport');
        await page.evaluate(() => {
          const w = window.garden.world, target = w.controls.target;
          target.set(-70, 1.15, -13.1);
          w.camera.position.copy(target).add({ x: 4.4, y: 4.1, z: 7.5 });
          w.controls.update(); w.update(0);
        });
        await shot(label + '-airport-foundations');
        await view('island:resource-snow', 'snow-station-lv3-body'); await shot(label + '-snow');
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
