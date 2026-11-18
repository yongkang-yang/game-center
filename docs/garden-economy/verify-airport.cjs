// Built-app acceptance against the local in-memory API; never target a production garden.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = 'http://localhost:4321', out = 'work/airport-review', id = 'airport-browser-a';
fs.mkdirSync(out, { recursive: true });
async function operator(body) {
  const r = await fetch(base + '/api/garden/operator', { method: 'POST', headers: { 'content-type': 'application/json', 'x-player-id': id, 'x-operator-token': 'local-operator-token-dev-only' }, body: JSON.stringify(body) });
  const value = await r.json(); assert.equal(r.status, 200, JSON.stringify(value)); return value;
}
(async () => {
  const { code } = await operator({ op: 'createTest', name: 'Airport review', nick: 'A' });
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
    page.on('request', r => { if (r.url().includes('/models/airport/')) models.push(r.url().split('/').at(-1)); });
    page.on('response', r => { if (r.url().includes('/models/airport/')) responses.push({ file: r.url().split('/').at(-1), status: r.status() }); });
    await page.route('https://**', r => r.abort());
    async function ready(hour = 12) {
      await page.goto(base + `/garden/?h=${hour}&w=clear&low=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.garden?.state);
      await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') ?? true);
      await page.addStyleTag({ content: '.test-tools { display: none !important; }' });
    }
    async function shot(name) {
      await page.evaluate(() => { window.garden.world.update(0); window.garden.world.renderer.getContext().finish(); });
      await page.screenshot({ path: `${out}/${name}.png`, timeout: 60000, animations: 'disabled' }); console.log('Captured', name);
    }
    async function visit() {
      await page.evaluate(() => { const w = window.garden.world; w.flyTo('island:runway-2', true); w.update(0); });
      await page.waitForFunction(() => { const g = window.garden.world.airport.buildings.group; return g.getObjectByName('airport-terminal-body') && g.getObjectByName('airport-tower-body'); });
    }
    async function skip(hours) { await operator({ op: 'cheat', code, cheat: { kind: 'skip', hours } }); await page.evaluate(() => window.garden.refresh()); }
    await ready(); assert.equal(models.length, 0); assert.equal(await page.locator('[data-airport]').count(), 0);
    await shot('before-desktop-day-default');
    await operator({ op: 'cheat', code, cheat: { kind: 'airport', state: 'ready' } });
    await fetch(base + '/api/dev/js', { method: 'POST', body: 'g.petals=1000;g.lighthouse.fuel=0;g.warehouse.stock={sand:100};g.loc=null;g.weather=null;' });
    await page.evaluate(() => window.garden.refresh());
    assert.equal(models.length, 0, 'unvisited airport buildings remain lazy');
    await visit(); await page.getByText('✈ 查看机场', { exact: true }).click();
    const destination = page.locator('[data-airport-field="destination"]');
    await destination.fill('Utrecht'); await page.evaluate(() => window.garden.refresh());
    assert.equal(await destination.inputValue(), 'Utrecht');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.airportField), 'destination');
    await page.locator('[data-airport-field="hours"]').selectOption('48');
    await page.getByText('添加目的地', { exact: true }).click();
    await page.waitForFunction(() => window.garden.state.airport.destinations.length === 3);
    await page.locator('[data-airport="travel:rotterdam"]').click();
    await page.waitForFunction(() => window.garden.state.airport.mission?.kind === 'travel');
    assert.equal(await page.evaluate(() => window.garden.state.petals), 970);
    assert(await page.locator('[data-airport="travel:rotterdam"]').isDisabled());
    assert(Number(await page.locator('[data-airport="travel:rotterdam"]').evaluate(el => getComputedStyle(el).opacity)) < .7);
    await page.evaluate(() => { const a = window.garden.world.airport; a.previewNow = window.garden.state.airport.mission.departedAt + 20_000; });
    await shot('desktop-day-departure');
    await skip(23); assert.equal(await page.evaluate(() => window.garden.state.airport.postcards.length), 0);
    await page.evaluate(() => { window.garden.world.airport.previewNow = window.garden.state.airport.mission.arrivesAt - 20_000; });
    await shot('desktop-day-return-landing');
    await skip(1); await page.waitForFunction(() => window.garden.state.airport.postcards.length === 1);
    await page.locator('[data-airport="tab:cards"]').click();
    const note = page.locator('[data-airport-field="note:rotterdam"]'); await note.fill('一起去过的地方，慢慢记下来。');
    await page.evaluate(() => window.garden.refresh()); assert.equal(await note.inputValue(), '一起去过的地方，慢慢记下来。');
    await page.getByText('保存我的留言', { exact: true }).click();
    await page.waitForFunction(() => window.garden.state.airport.postcards[0].notes['airport-browser-a']);
    await shot('desktop-day-postcard-note');
    await page.locator('[data-airport="tab:imports"]').click();
    await page.locator('[data-airport="import:fish:sanke"]').click();
    await page.waitForFunction(() => window.garden.state.airport.mission?.item === 'fish:sanke');
    assert.equal(await page.evaluate(() => window.garden.state.petals), 910);
    await skip(24); await page.getByText('接机，带回花园', { exact: true }).click();
    await page.waitForFunction(() => window.garden.state.fish.some(f => f.id === 'airport-fish-2'));
    await page.locator('[data-airport="import:pet:rabbit"]').click();
    await page.waitForFunction(() => window.garden.state.airport.mission?.item === 'pet:rabbit');
    await skip(24); await page.getByText('接机，带回花园', { exact: true }).click();
    await page.waitForFunction(() => window.garden.state.companions?.rabbit);
    await page.evaluate(() => { window.garden.world.airport.previewNow = window.garden.state.airport.reception.at + 2000; document.querySelector('#infoClose').click(); });
    await shot('desktop-day-pet-reception');
    fs.writeFileSync(`${out}/business-result.json`, JSON.stringify({ code, state: await page.evaluate(() => window.garden.state), errors }, null, 2));
    for (const width of [1280, 390]) for (const hour of [12, 23]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 }); await ready(hour);
      const name = `${width === 390 ? 'mobile' : 'desktop'}-${hour === 12 ? 'day' : 'night'}`;
      await page.evaluate(() => { const w = window.garden.world; w.flyTo('overview', true); w.update(0); });
      assert.equal(await page.evaluate(() => window.garden.world.airport.buildings.group.children.length), 0);
      await shot(`${name}-default`); await visit(); await shot(`${name}-close`);
      await page.getByText('✈ 查看机场', { exact: true }).click(); await shot(`${name}-panel`);
      await page.locator('[data-airport="tab:cards"]').click(); await page.locator('[data-airport="album"]').click();
      await page.locator('[data-album="postcards"]').click(); await shot(`${name}-album`);
      assert(await page.locator('#newsList .airport-note').filter({ hasText: '一起去过的地方，慢慢记下来。' }).isVisible());
    }
    await page.setViewportSize({ width: 1280, height: 900 }); await ready();
    await page.evaluate(() => { const w = window.garden.world; w.setQuality(false); w.flyTo('island:runway-2', true); w.update(0); });
    await page.waitForFunction(() => { const g = window.garden.world.airport.buildings.group; return g.getObjectByName('airport-terminal-body') && g.getObjectByName('airport-tower-body'); });
    await page.evaluate(() => { const w = window.garden.world, target = w.airport.root.position.clone(); target.x -= .5; target.y += 1.2; target.z += 6.25; w.controls.target.copy(target); w.camera.position.copy(target).add({ x: 7, y: 5, z: 10 }); w.camera.lookAt(target); w.controls.update(); w.update(0); });
    await shot('desktop-day-buildings-main-close');
    assert(models.includes('terminal.glb') && models.includes('tower.glb'), 'actual detail-model requests');
    await page.evaluate(() => { const w = window.garden.world; w.flyTo('overview', true); w.update(0); });
    await page.waitForFunction(() => !window.garden.world.airport.buildings.group.children.length);
    assert.deepEqual(errors, []); assert(responses.every(r => r.status === 200));
    const state = await page.evaluate(() => window.garden.state);
    fs.writeFileSync(`${out}/browser-result.json`, JSON.stringify({ code, errors, models, responses, airport: state.airport, petals: state.petals, fish: state.fish, companions: Object.keys(state.companions ?? {}) }, null, 2));
    console.log('Airport browser acceptance passed: lazy models, paid travel, saved drafts/cards, fish/pet reception, desktop/390px day/night, detail models and disposal.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
