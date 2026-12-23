// Fixed-camera captures of the Lv2/Lv3 main island for art comparison. Local dev server only; images stay in work/.
//   npm run build && npm run dev:garden:local
//   node --import tsx games/garden/scripts/capture-manor-art.mjs --out work/art/before [--level 2,3] [--views overview,lawn]
//     [--eval "w.post.ao.enabled=false"] [--hours 12,18.2,22] [--weather clear,rain] [--months 6,10,1] [--size 1280x720] [--low] [--base http://localhost:4321]
// The frame loop is paused and each shot is stepped by hand, so runs are repeatable under software rendering.
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

const { LANDSCAPE } = await import('../src/landscape.ts');
const { AMENITIES } = await import('../src/manor-amenities.ts');
/** Scenery standing on the optional building plots, which players clear before building. */
const inPlots = LANDSCAPE.filter((i) => i.island === 'home' && Object.values(AMENITIES).some((a) => Math.hypot(a.x - i.x, a.z - i.z) < a.radius + i.radius)).map((i) => i.id);

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const list = (name, fallback) => String(opt(name, fallback)).split(',');
const out = resolve(opt('out', 'work/art/before'));
const base = opt('base', 'http://localhost:4321');
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const low = args.includes('--low');
/** Optional snippet run with `w` = the World before the shots, for A/B experiments. */
const tweak = opt('eval', '');
await mkdir(out, { recursive: true });

/** Camera position and target in metres. */
const VIEWS = {
  overview: [[17, 15.5, 27], [1.8, 0, 0.2]],
  wide: [[14.5, 14, 32], [5.5, -1.5, -0.5]],
  cottage: [[0.2, 4.4, 8.6], [-5.6, 1.5, -2.6]],
  facade: [[-4.4, 3.6, 5.4], [-5.5, 2.1, -2.6]],
  door: [[-5.6, 1.9, 2.2], [-5.7, 1.35, -2.6]],
  back: [[-9.5, 4.2, -11], [-5.5, 1.5, -3]],
  barnyard: [[23.5, 2.6, 0.5], [18.6, -0.1, -7]],
  gate: [[-6, 3.6, 6], [-11.5, 1.2, -4]],
  works: [[-19, 5, 0], [-27, 1.2, -9]],
  lawn: [[5.5, 3.2, 12.5], [0.2, 0.2, 0.4]],
  pond: [[-1.2, 5.2, 13], [-5, 0.1, 3.8]],
  rim: [[14, 2.2, 14.5], [4.5, -1.2, 4.5]],
  shops: [[11, 5, 11.5], [4.6, 0.6, 1.4]],
  islet: [[21, 5.5, 20], [14.6, -0.6, 10.2]],
  farm: [[29, 8, 11], [20, -0.6, -6.5]],
  garden: [[36, 5, -3], [28.1, 0, -14.3]],
  port: [[-15, 11, 16], [-27, 0, -9]],
  beach: [[-46, 9, 24], [-58, -0.5, 2]],
  volcano: [[-46, 9, -18], [-58, -0.5, -40]],
  ice: [[-60, 9, 8], [-72, -0.5, -14]],
  tropical: [[6, 9, -40], [-6, -0.5, -62]],
  airport: [[14, 9, -16], [2, -2.5, -36]],
};
/** A named view, or any camera as `x:y:z/x:y:z` (position/target). */
const camera = (view) => VIEWS[view] ?? view.split('/').map((p) => p.split(':').map(Number));
const FAR = ['beach', 'volcano', 'ice', 'tropical', 'airport'];
const BUILT = {
  1: ['farm'],
  2: ['farm', 'home_land', 'home_pond', 'home_cottage'],
  3: ['farm', 'home_land', 'home_pond', 'home_cottage', 'pigsty', 'barn', 'factory', 'sawmill', 'brick_kiln', 'home_final_land', 'home_landscape', 'manor_fountain', 'manor_woodshop', 'manor_observatory',
    'resource-beach', 'resource-snow', 'resource-volcano', 'resource-tropical', 'runway_1', 'runway_2', 'runway_3', 'airport_terminal', 'airport_tower', 'airport_hangar'],
};
const fixture = (level, playerId) => `
  if(g.members[0].id!=='${playerId}')return;
  const sp=${JSON.stringify(list('plants', 'daisy,tulip,lavender,lily,hydrangea,rose,sunflower'))}; // --plants cabbage,carrot,…
  g.loc=null;g.problems=[];g.happenings=[];g.lastTick=now;g.expansion.site=null;
  g.plots=g.plots.map((_,i)=>({species:sp[i%sp.length],seed:i*7+3,plantedAt:now-30*86400000,plantedBy:g.members[0].id,growth:9999,updatedAt:now,wateredUntil:now+3600000,rate:1}));
  g.expansion.built=${JSON.stringify(BUILT[level])}.map(project=>({project,at:now-86400000,by:[g.members[0].id],names:['A'],...(project.startsWith('manor_')?{amenityLayout:2}:{})}));
  if(${level}===3)g.cleared=${JSON.stringify(inPlots)};
  if(!g.islands.some(i=>i.id==='farm'))g.islands.push({id:'farm',theme:'farm',region:'manor',level:1,at:{x:16.5,y:-.6,z:-5.5},rot:0});
  if(${level}===3)for(const [id,x,y,z] of [['factory',-27,.4,-9],['resource-beach',-58,-.5,2],['resource-snow',-72,-.5,-14],['resource-volcano',-58,-.5,-40],['resource-tropical',-6,-.5,-62],['runway-1',-10,-2.5,-36],['runway-2',2,-2.5,-36],['runway-3',14,-2.5,-36]])if(!g.islands.some(i=>i.id===id))g.islands.push({id,theme:id,region:'industry',level:1,at:{x,y,z},rot:0});
  g.fish=['kohaku','sanke','ogon','ryukin','guppy'].map((kind,i)=>({id:'review-'+i,kind,at:now-86400000,by:g.members[0].id}));g.fedUntil=now+86400000;`;

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], frames = [];
try {
  for (const level of list('level', '2,3').map(Number)) for (const month of list('months', '6')) {
    const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Europe/Amsterdam' });
    const player = { id: randomUUID(), secret: randomBytes(24).toString('hex') };
    const headers = { 'x-player-id': player.id, 'x-player-secret': player.secret };
    const { code } = await (await context.request.post(`${base}/api/garden`, { headers, data: { op: 'create', name: 'Art review', nick: 'A' } })).json();
    const seeded = await context.request.post(`${base}/api/dev/js`, { data: fixture(level, player.id) });
    if (!seeded.ok()) throw new Error(await seeded.text());
    await context.addInitScript(({ player, code }) => {
      localStorage.setItem('gamecenter:player', JSON.stringify(player)); localStorage.setItem('garden:code', code);
      // repeatable particles, and a frame loop that only runs when a shot asks for it
      let s = 12345; Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
      const timer = setInterval(() => {
        const w = window.garden?.world; if (!w) return;
        clearInterval(timer);
        window.artUpdate = w.update.bind(w); window.artDraw = w.draw.bind(w);
        w.update = () => {}; w.draw = () => {}; w.warmUp = async () => {};
      }, 10);
    }, { player, code });
    await context.route('https://fonts.googleapis.com/**', (r) => r.abort());
    for (const weather of list('weather', 'clear')) {
      const page = await context.newPage(); page.setDefaultTimeout(240_000);
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' && /shader|THREE/i.test(m.text())) errors.push(m.text().slice(0, 1500)); });
      await page.goto(`${base}/garden/?h=12&w=${weather}&month=${month}${low ? '&low=1' : ''}`);
      await page.locator('#loading.gone').waitFor({ state: 'attached' });
      await page.evaluate((low) => { const w = window.garden.world; w.setQuality(low); w.tween = null; }, low);
      // distant islands swap their stand-ins for real models only near the camera, so step at each view first
      for (const view of list('views', 'overview')) {
        await page.evaluate((cam) => {
          const w = window.garden.world; w.controls.minDistance = 0; w.controls.maxDistance = 400; w.controls.maxTargetRadius = 200;
          w.controls.target.set(...cam[1]); w.camera.position.set(...cam[0]); w.controls.update();
        }, camera(view));
        for (let i = 0; i < (FAR.includes(view) ? 12 : 0); i++) { await page.evaluate(() => { window.artUpdate(0.05); }); await page.waitForTimeout(400); }
      }
      // models load lazily once their visibility has been stepped
      for (let i = 0; i < 10; i++) { await page.evaluate(() => { window.artUpdate(0.001); }); await page.waitForTimeout(500); }
      // let the overcast, wetness and snow cover settle
      await page.evaluate(() => { for (let i = 0; i < 160; i++) window.artUpdate(0.25); });
      if (tweak) await page.evaluate((js) => new Function('w', js)(window.garden.world), tweak);
      await page.addStyleTag({ content: 'body > *:not(#scene):not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
      for (const view of list('views', 'overview')) for (const hour of list('hours', '12').map(Number)) {
        const facts = await page.evaluate(({ cam, hour }) => {
          const w = window.garden.world; w.hourOverride = hour; w.tween = null;
          w.controls.minDistance = 0; w.controls.maxDistance = 400; w.controls.maxTargetRadius = 200;
          w.controls.target.set(...cam[1]); w.camera.position.set(...cam[0]); w.controls.update();
          w.applyTime(true); window.artUpdate(0.001); w.renderer.shadowMap.needsUpdate = true;
          w.renderer.info.autoReset = false; w.renderer.info.reset(); const t0 = performance.now(); window.artDraw();
          const r = w.renderer.info.render; w.renderer.info.autoReset = true;
          return { calls: r.calls, triangles: r.triangles, ms: Math.round(performance.now() - t0) };
        }, { cam: camera(view), hour });
        const name = `lv${level}-m${month}-${weather}-${view.replace(/[:/]/g, '_')}-${hour}${low ? '-low' : ''}`;
        // the drawing buffer is not preserved, so draw again and read it in the same task
        const png = await page.evaluate(() => { window.artDraw(); return window.garden.world.renderer.domElement.toDataURL('image/png'); });
        await writeFile(`${out}/${name}.png`, Buffer.from(png.split(',')[1], 'base64'));
        frames.push({ name, ...facts }); console.log(name, JSON.stringify(facts));
      }
      await page.close();
    }
    await context.close();
  }
} finally { await browser.close(); }
await writeFile(`${out}/report.json`, JSON.stringify({ frames, errors }, null, 2));
if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exitCode = 1; }
