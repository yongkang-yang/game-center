// Built-app acceptance with the local in-memory API and authorized test gardens only.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const base = 'http://localhost:4321', out = 'work/tropical-review', id = `tropical-browser-${randomUUID()}`;
fs.mkdirSync(out, { recursive: true });
async function operator(body) {
  const r = await fetch(base + '/api/garden/operator', { method: 'POST', headers: { 'content-type': 'application/json', 'x-player-id': id, 'x-operator-token': 'local-operator-token-dev-only' }, body: JSON.stringify(body) });
  const value = await r.json(); assert.equal(r.status, 200, JSON.stringify(value)); return value;
}
async function fixture(script) {
  const response = await fetch(base + '/api/dev/js', {
    method: 'POST',
    body: `if (g.test === true && g.members[0].id === ${JSON.stringify(id)}) { ${script} }`,
  });
  assert(response.ok);
}
(async () => {
  const { code } = await operator({ op: 'createTest', name: 'Tropical review', nick: 'A' });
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
    page.on('request', r => { if (r.url().includes('/models/tropical/')) models.push(r.url().split('/').at(-1)); });
    page.on('response', r => { if (r.url().includes('/models/tropical/')) responses.push({ file: r.url().split('/').at(-1), status: r.status() }); });
    await page.route('https://**', r => r.abort());
    async function ready(hour = 12) {
      await page.goto(base + `/garden/?h=${hour}&w=clear&low=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.garden?.state && document.querySelector('#loading')?.classList.contains('gone'));
      await page.addStyleTag({ content: '.test-tools { display:none!important; }' });
    }
    async function shot(name) {
      await page.evaluate(() => { window.garden.world.update(0); window.garden.world.renderer.getContext().finish(); });
      await page.screenshot({ path: `${out}/${name}.png`, timeout: 60000, animations: 'disabled' }); console.log('Captured', name);
    }
    async function refresh() {
      // Wait for optimistic UI actions to finish before reading an operator-mutated save.
      assert(await page.evaluate(() => window.garden.act([])));
      await page.evaluate(() => window.garden.refresh());
    }
    async function cheat(cheat) { await operator({ op: 'cheat', code, cheat }); await refresh(); }
    async function visit(level) {
      if (await page.locator('#info').isVisible()) await page.locator('#infoClose').click();
      await page.evaluate(() => { const w=window.garden.world;w.flyTo('island:resource-tropical',true);w.update(0); });
      await page.waitForFunction(level => window.garden.world.tropicalIsland.detail.getObjectByName(`tropical-depot-lv${level}-body`), level);
    }
    await ready(); assert.equal(models.length,0); assert.equal(await page.locator('[data-tropical]').count(),0); await shot('before-desktop-day-default');
    await cheat({kind:'airport',state:'ready'}); await cheat({kind:'harbor',state:'lv3'});
    await fixture("g.expansion.built.push({project:'resource-snow',at:now,by:[g.members[0].id],names:['A']});g.petals=1000;g.warehouse.level=3;g.warehouse.stock={steel:6,metal:8,glass:4};g.loc=null;g.weather=null;g.lighthouse.fuel=60;g.railway.enabled=true;g.railway.level=3;"); await refresh();
    await page.getByText('🛩 购买资源货机',{exact:true}).click(); await shot('desktop-day-purchase');
    await page.locator('[data-tropical="buy"]').click(); await page.waitForFunction(()=>window.garden.state.tropicalIsland.purchasedAt!==undefined);
    assert.equal(await page.evaluate(()=>window.garden.state.petals),640); assert.equal(models.length,0,'purchasing does not load unvisited source models');
    await cheat({kind:'tropical',level:1}); await visit(1); await shot('desktop-day-lv1-close');
    await page.getByText('🛩 查看航空货运',{exact:true}).click(); await shot('desktop-day-lv1-panel');
    await page.locator('[data-tropical="build:seed"]').click(); await page.waitForFunction(()=>window.garden.state.tropicalIsland.facilities.seed.construction?.target===2);
    await cheat({kind:'skip',hours:6});
    const delivered=await page.evaluate(()=>window.garden.state);
    for(const item of ['seed','spirit_herb','spirit_wood'])assert((delivered.warehouse.stock[item]??0)>0,item+' actually reaches the central warehouse');
    assert.equal(delivered.freight.deliveredRoutes['tropical-air'],'cargo-plane'); assert.equal(delivered.tropicalIsland.facilities.seed.level,2);
    let petals=await page.evaluate(()=>window.garden.state.petals);
    assert(await page.evaluate(()=>window.garden.act([{op:'emergencyPurchase',item:'spirit_herb',n:1}]))); assert.equal(await page.evaluate(()=>window.garden.state.petals),petals-300);
    petals=await page.evaluate(()=>window.garden.state.petals);
    assert(await page.evaluate(()=>window.garden.act([{op:'sell',what:'seed',n:1}]))); assert.equal(await page.evaluate(()=>window.garden.state.petals),petals+4);
    await cheat({kind:'lighthouseFuel',state:'empty'}); await cheat({kind:'skip',hours:1});
    assert.equal(await page.evaluate(()=>window.garden.state.freight.lines['tropical-air'].waiting),'fuel'); await shot('desktop-day-outage');
    await cheat({kind:'lighthouseFuel',state:'full'}); await page.waitForFunction(()=>window.garden.state.freight.lines['tropical-air'].voyage);
    fs.writeFileSync(`${out}/business-result.json`,JSON.stringify({code,delivered,errors},null,2));
    await cheat({kind:'tropical',level:2});await visit(2);await shot('desktop-day-lv2-close');await page.getByText('🛩 查看航空货运',{exact:true}).click();await shot('desktop-day-lv2-panel');
    await cheat({kind:'tropical',level:3});
    for(const width of [1280,390])for(const hour of [12,23]){
      await page.setViewportSize({width,height:width===390?844:900});await ready(hour);
      const name=`${width===390?'mobile':'desktop'}-${hour===12?'day':'night'}-lv3`;
      await page.evaluate(()=>{const w=window.garden.world;w.flyTo('overview',true);w.update(0)});
      const visible = await page.evaluate(() => {
        const w = window.garden.world;
        return [w.tropicalIsland.group.visible, w.volcanoIsland.distant.visible];
      });
      assert.deepEqual(visible, [false, false], 'industrial proxies stay out of the manor overview');
      await shot(`${name}-default`);
      await visit(3);await shot(`${name}-close`);await page.getByText('🛩 查看航空货运',{exact:true}).click();await shot(`${name}-panel`);
    }
    await page.setViewportSize({width:1280,height:900});await ready();
    await page.evaluate(()=>{const w=window.garden.world;w.setQuality(false);w.flyTo('island:resource-tropical',true);w.update(0)});
    await page.waitForFunction(()=>window.garden.world.tropicalIsland.detail.getObjectByName('tropical-herb-lv3-body'));
    await shot('desktop-day-lv3-main-close');assert(models.includes('jungle_hill.glb'));
    await page.evaluate(()=>{const w=window.garden.world;w.flyTo('island:runway-2',true);w.update(0)});
    await page.waitForFunction(()=>window.garden.world.tropicalIsland.cargoDock.getObjectByName('tropical-cargo-dock-body'));
    assert(!await page.evaluate(()=>window.garden.world.tropicalIsland.detail.children.length),'airport focus releases tropical terrain');
    await shot('desktop-day-airport-cargo');
    let remaining=await page.evaluate(()=>{const g=window.garden.state,l=g.freight.lines['tropical-air'],v=g.freight.voyages.find(v=>v.id===l.voyage);return v.route.to==='airport-cargo'?0:Math.max(0,v.arrivesAt-g.tropicalIsland.cursor)+120000});
    if(remaining){await fixture(`g.testSkew=(g.testSkew??0)+${Math.ceil(remaining)};`);await refresh()}
    for(const phase of ['midpoint','airport']){
      await page.evaluate(phase=>{const w=window.garden.world,g=window.garden.state,s=w.tropicalIsland,l=g.freight.lines['tropical-air'],v=g.freight.voyages.find(v=>v.id===l.voyage);if(v.route.to!=='airport-cargo')throw Error('Expected a real incoming flight');s.previewNow=phase==='midpoint'?(v.departedAt+v.arrivesAt)/2:v.arrivesAt-500;w.update(0);const target=s.plane.position.clone();target.y+=.6;w.controls.target.copy(target);w.camera.position.copy(target).add({x:-5,y:3,z:7});w.camera.lookAt(target);w.controls.update();w.update(0)},phase);
      await page.waitForFunction(()=>window.garden.world.tropicalIsland.plane.getObjectByName('tropical-plane-engine-body'));await shot(`desktop-day-plane-${phase}`);
    }
    remaining=await page.evaluate(()=>{const g=window.garden.state,l=g.freight.lines['tropical-air'],v=g.freight.voyages.find(v=>v.id===l.voyage);return Math.max(0,v.arrivesAt-g.tropicalIsland.cursor)+60000});
    await fixture(`g.testSkew=(g.testSkew??0)+${Math.ceil(remaining)};`);await refresh();
    await page.evaluate(()=>{const w=window.garden.world,s=w.tropicalIsland,j=window.garden.state.tropicalIsland.bridge;if(!j)throw Error('Expected a real bridge handoff');s.previewNow=j.readyAt-30000;w.update(0);const target=s.bridgeCrate.position.clone();target.y+=.4;w.controls.target.copy(target);w.camera.position.copy(target).add({x:4,y:5,z:8});w.camera.lookAt(target);w.controls.update();w.update(0);if(!s.bridgeCrate.visible)throw Error('Bridge cargo is hidden at the crossing')});await shot('desktop-day-bridge-handoff');
    await page.evaluate(()=>{const w=window.garden.world;w.flyTo('overview',true);w.update(0)});await page.waitForFunction(()=>!window.garden.world.tropicalIsland.detail.children.length&&!window.garden.world.tropicalIsland.cargoDock.children[0].children.length);
    assert.deepEqual(errors,[]);assert(responses.length&&responses.every(r=>r.status===200));
    fs.writeFileSync(`${out}/browser-result.json`,JSON.stringify({code,errors,models,responses,delivered:delivered.warehouse.stock,receipt:delivered.freight.deliveredRoutes['tropical-air']},null,2));
    console.log('Tropical browser acceptance passed: paid freighter/upgrade, real airport-bridge-port-train delivery, market, outage/restart, three tiers, desktop/390px day/night, flight models and disposal.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
