// Local memory-server acceptance only. Never connect these fixture writes to a deployed garden.
// npm run build && npm run dev:garden:local; then node games/garden/scripts/check-lighthouse.mjs
// Install Playwright separately or set PLAYWRIGHT_MODULE to its module path.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = 'http://localhost:4321';
const output = resolve(process.argv[2] || 'work/bd-291-review');
await mkdir(output, { recursive: true });
console.log('Starting local lighthouse acceptance');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, timeout: 20_000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], missingModels = [];
const player = () => ({ id: randomUUID(), secret: randomBytes(24).toString('hex') });
const a = player(), b = player();
const headers = (p) => ({ 'x-player-id': p.id, 'x-player-secret': p.secret });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Amsterdam' });
async function json(response) { assert(response.ok(), `${response.status()} ${await response.text()}`); return response.json(); }
const created = await json(await context.request.post(`${base}/api/garden`, { headers: headers(a), data: { op: 'create', name: '灯塔验证花园', nick: '甲' } }));
const code = created.code;
console.log('Created disposable local garden');
await json(await context.request.post(`${base}/api/garden`, { headers: headers(b), data: { op: 'join', code, nick: '乙' } }));
async function fixture(js) { return json(await context.request.post(`${base}/api/dev/js`, { data: js })); }
async function state() { return (await json(await context.request.get(`${base}/api/garden?code=${code}`, { headers: headers(a) }))).garden; }
async function open(p, ctx) {
  await ctx.addInitScript(({ p, code }) => {
    localStorage.setItem('gamecenter:player', JSON.stringify(p)); localStorage.setItem('garden:code', code);
  }, { p, code });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() === 404 && /models\/lighthouse\//.test(r.url())) missingModels.push(r.url()); });
  await page.goto(`${base}/garden/?h=12&low=1`);
  console.log('Page opened; waiting for model loading');
  await page.locator('#loading.gone').waitFor({ state: 'attached', timeout: 60_000 });
  await page.waitForFunction(() => !!window.garden?.state);
  await page.waitForFunction(() => !!window.garden.world.lighthouse.group.getObjectByName('lighthouse-lod'));
  // Keep API/UI updates running but freeze the already-loaded 3D frame for reproducible screenshots
  // and to avoid saturating software rendering with two simultaneous browser contexts.
  await page.evaluate(() => { window.garden.world.update = () => {}; });
  await page.locator('[data-need="lighthouse"]').click();
  await page.locator('#lighthouseAmount').waitFor();
  return page;
}
try {
  await fixture(`
    g.loc = null; g.weather = null; g.petals = 10000;
    g.warehouse.stock = { fuel: 80 }; g.warehouse.reserved = {};
    g.lighthouse.fuel = 0; g.lighthouse.settledAt = now; g.lighthouse.navigation = []; g.lighthouse.weather = null;
    g.freight.depots['review-only-source'] = { level: 1, stock: { wood: 40 } };
    const route = { id: 'review-only-line', vehicle: 'lava-airship', lighthouseManaged: true, distance: 60, milliseconds: 300000 };
    g.freight.lines = { 'review-only-line': { leg: 0, readyAt: now, legs: [
      { route: { ...route, from: 'review-only-source', to: 'home' }, limits: { wood: 20 } },
      { route: { ...route, from: 'home', to: 'review-only-source' }, limits: {} }
    ] } };
  `);
  const desktop = await open(a, context);
  assert.match(await desktop.locator('#infoBody').innerText(), /等灯塔补油/);
  await desktop.screenshot({ path: `${output}/desktop-paused.png` });
  await desktop.locator('#info details').filter({ has: desktop.locator('summary', { hasText: '已启用的航线' }) }).scrollIntoViewIfNeeded();
  await desktop.screenshot({ path: `${output}/desktop-paused-line.png` });
  await desktop.locator('#lighthouseAmount').fill('1');
  await desktop.locator('[data-lighthouse="refuel:emergency"]').click();
  await desktop.waitForFunction(() => window.garden.state.freight.voyages.length === 1 && window.garden.state.lighthouse.receipts.length === 1);
  let g = await state();
  assert.equal(g.warehouse.stock.fuel, 80, 'direct injection succeeds with the fuel store full');
  assert.equal(g.petals, 9940); assert.equal(g.lighthouse.receipts[0].by, a.id);
  assert.equal(g.freight.voyages.length, 1); assert.equal(g.freight.voyages[0].loaded.wood, 20);
  await desktop.screenshot({ path: `${output}/desktop-in-flight.png` });
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Europe/Amsterdam' });
  const mobile = await open(b, mobileContext);
  assert.match(await mobile.locator('#infoBody').innerText(), /在途/);
  await mobile.screenshot({ path: `${output}/mobile-in-flight.png` });
  await mobile.locator('#info details').filter({ has: mobile.locator('summary', { hasText: '已启用的航线' }) }).scrollIntoViewIfNeeded();
  await mobile.screenshot({ path: `${output}/mobile-in-flight-line.png` });
  // Exhaust fuel after departure. The current voyage must arrive; the next empty leg must wait.
  await fixture('g.lighthouse.fuel = 0;');
  await json(await context.request.post(`${base}/api/dev/skip?h=0.1`));
  g = await state();
  assert.equal(g.freight.voyages.length, 1); assert.equal(g.warehouse.stock.wood, 20);
  assert.equal(g.freight.lines['review-only-line'].waiting, 'fuel');
  await mobile.evaluate(() => window.garden.refresh(false));
  await mobile.locator('#lighthouseAmount').fill('1');
  await mobile.locator('[data-lighthouse="refuel:warehouse"]').click();
  await mobile.waitForFunction(() => window.garden.state.freight.voyages.length === 2);
  g = await state();
  assert.equal(g.warehouse.stock.fuel, 79); assert.equal(g.lighthouse.receipts.length, 2);
  assert.equal(g.lighthouse.receipts[1].by, b.id); assert.deepEqual(g.freight.voyages[1].loaded, {});
  await json(await context.request.post(`${base}/api/dev/skip?h=1`));
  await desktop.evaluate(() => window.garden.refresh(false));
  g = await state();
  assert.equal(g.warehouse.stock.wood, 40); assert.equal(g.freight.voyages.length, 3);
  assert.equal(g.warehouse.reserved?.wood ?? 0, 0);
  await desktop.locator('#info details').filter({ has: desktop.locator('summary', { hasText: '最近航次' }) }).evaluate((el) => { el.open = true; });
  await desktop.screenshot({ path: `${output}/desktop-arrived.png` });
  await mobile.reload();
  await mobile.waitForFunction(() => window.garden?.state?.freight.voyages.length === 3);
  g = await state(); assert.equal(g.warehouse.stock.wood, 40, 'reload does not credit cargo twice');
  assert.deepEqual(errors, []);
  assert.deepEqual(missingModels, [], 'the supplied distant tower must load successfully');
  const report = { code: 'local-only', viewport: ['1280×900', '390×844'], pageErrors: errors,
    knownMissingModels: [...new Set(missingModels)].map((url) => new URL(url).pathname),
    assertions: ['full-store direct injection', 'UI→API→shared refill attribution', 'one active voyage', 'in-flight arrival during outage',
      'other member warehouse refill automatically resumes empty leg', 'offline unload and reservation release', 'reload conserves inventory'],
    limitation: 'Fixture-only source/line, no resource island, extraction or refinery implementation. Supplied lighthouse LOD loaded.' };
  await writeFile(`${output}/browser-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); }
