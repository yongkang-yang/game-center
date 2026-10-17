// Reproducible local-only art evidence. Screenshots stay in work/, never in the Git repository.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = resolve(process.argv[2] || 'work/bd-291-model-review');
const only = process.argv[3]; // optional single frame for a targeted screenshot recheck
await mkdir(output, { recursive: true });
const base = 'http://localhost:4321', player = { id: randomUUID(), secret: randomBytes(24).toString('hex') };
const headers = { 'x-player-id': player.id, 'x-player-secret': player.secret };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], requests = [], frames = [];
try {
  const api = await browser.newContext();
  const created = await api.request.post(`${base}/api/garden`, { headers, data: { op: 'create', name: '灯塔模型验收', nick: '甲' } });
  assert(created.ok()); const { code } = await created.json();
  for (const [device, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    if (only && !only.startsWith(`${device}-`)) continue;
    const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Europe/Amsterdam' });
    await context.addInitScript(({ player, code }) => {
      localStorage.setItem('gamecenter:player', JSON.stringify(player)); localStorage.setItem('garden:code', code);
    }, { player, code });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (/models\/lighthouse\//.test(r.url())) requests.push({ file: new URL(r.url()).pathname, status: r.status() }); });
    const configure = async (fuel, level = 1) => {
      const response = await api.request.post(`${base}/api/dev/js`, { data: `g.loc=null; g.weather=null; g.petals=10000; g.freight.lines={}; g.freight.voyages=[]; g.lighthouse.fuel=${fuel}; g.lighthouse.tank=${level}; g.lighthouse.power=${level}; g.lighthouse.settledAt=now; g.lighthouse.weather=null;` });
      assert(response.ok());
    };
    await configure(60);
    await page.goto(`${base}/garden/?h=12&low=1`, { timeout: 60_000 });
    await page.locator('#loading.gone').waitFor({ state: 'attached', timeout: 60_000 });
    await page.waitForFunction(() => !!window.garden?.world.lighthouse.group.getObjectByName('lighthouse-lod'));
    await page.evaluate(() => {
      window.drawLighthouseReview = window.garden.world.update.bind(window.garden.world);
      window.garden.world.update = () => {};
    });
    const frame = async (name, hour, view, fuel = 60, level = 1) => {
      if (only && only !== `${device}-${name}`) return;
      await configure(fuel, level);
      await page.evaluate(async ({ hour, view }) => {
        const w = window.garden.world;
        w.hourOverride = hour; w.flyTo(view, true); w.applyTime(true);
        await window.garden.refresh(false);
      }, { hour, view });
      if (view === 'lighthouse') await page.waitForFunction(() => !!window.garden.world.lighthouse.group.getObjectByName('lighthouse-body'));
      const facts = await page.evaluate(() => {
        const w = window.garden.world;
        w.t = 4; window.drawLighthouseReview(0);
        const top = w.toScreen(w.lighthouse.group.localToWorld(w.lighthouse.lighthouseLamp.position.clone().set(0, 5.6, 0)));
        const lamp = w.toScreen(w.lighthouse.lighthouseLamp.getWorldPosition(w.lighthouse.lighthouseLamp.position.clone()));
        const blockedBy = [...document.querySelectorAll('button,h1')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && lamp.x >= r.left && lamp.x <= r.right && lamp.y >= r.top && lamp.y <= r.bottom;
        }).map((el) => el.textContent.trim());
        return { full: !!w.lighthouse.tower?.visible, lod: !!w.lighthouse.lod?.visible,
          anchor: w.lighthouse.lighthouseLamp.position.toArray(),
          top, lamp, blockedBy,
          emission: Math.max(0, ...[...w.lighthouse.modelLampMaterials].map((m) => m.emissiveIntensity)),
          glowing: [...w.lighthouse.modelLampMaterials].some((m) => m.emissiveIntensity > 0) };
      });
      const filename = `${device}-${name}.png`;
      await page.screenshot({ path: `${output}/${filename}`, animations: 'disabled' });
      frames.push({ filename, hour, view, fuel, level, ...facts });
      console.log(filename, JSON.stringify(facts));
    };
    await frame('day-default', 12, 'overview');
    await frame('day-close', 12, 'lighthouse');
    await frame('night-default', 0, 'overview');
    await frame('night-close', 0, 'lighthouse');
    await frame('night-weak', 0, 'lighthouse', 3);
    await frame('night-off', 0, 'lighthouse', 0);
    await frame('v3-day-close', 12, 'lighthouse', 100, 3);
    if (!only) {
      await page.locator('[data-need="lighthouse"]').click();
      await page.screenshot({ path: `${output}/${device}-panel.png`, animations: 'disabled' });
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  assert(frames.length > 0);
  assert(requests.every((r) => r.status === 200));
  assert(frames.filter((f) => f.view === 'overview').every((f) => f.lod && !f.full));
  assert(frames.filter((f) => f.view === 'overview').every((f) => f.top.y > 0 && f.blockedBy.length === 0), 'default framing keeps the finial on screen and the lantern clear of buttons');
  assert(frames.filter((f) => f.view === 'lighthouse').every((f) => f.full && !f.lod));
  assert(frames.filter((f) => f.hour === 0 && f.fuel > 0).every((f) => f.glowing));
  assert(frames.filter((f) => f.fuel === 0).every((f) => !f.glowing));
  await writeFile(`${output}/model-browser-report${only ? '-' + only : ''}.json`, JSON.stringify({ errors, requests, frames, note: 'Local memory garden; deterministic frozen frames after loading, finite CSS fades completed for screenshots, no production save changes.' }, null, 2));
} finally { await browser.close(); }
