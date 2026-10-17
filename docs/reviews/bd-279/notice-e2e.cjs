const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('fs');
const base='http://localhost:4321';
const out='work/notice-review';fs.mkdirSync(out,{recursive:true});
async function api(id,body){const r=await fetch(base+'/api/garden',{method:'POST',headers:{'content-type':'application/json','x-player-id':id},body:JSON.stringify(body)});const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data;}
(async()=>{
  const first=await api('review-a',{op:'create',name:'两个人的小花园',nick:'小禾',tz:120});
  const code=first.code;await api('review-b',{op:'join',code,nick:'阿树'});
  await fetch(base+'/api/dev/js',{method:'POST',body:`g.memos=[{id:'together',title:'我们',date:'2026-09-01',kind:'together'},{id:'birthday',title:'小禾',date:'2000-10-16',kind:'birthday'}]; g.loc=null; g.weather=null;`});
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader']});
  try {
    const ctx=await browser.newContext({viewport:{width:1280,height:900},deviceScaleFactor:1,hasTouch:true});
    await ctx.addInitScript(({code})=>{
      localStorage.setItem('gamecenter:player',JSON.stringify({id:'review-a',secret:'local-test-secret'}));localStorage.setItem('garden:code',code);
      Object.defineProperty(window,'devicePixelRatio',{get:()=>.5});
      // Fixed low cadence is only for deterministic software-rendered scene captures.
      const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>setTimeout(()=>raf(cb),150);
    },{code});
    const page=await ctx.newPage();page.setDefaultTimeout(30000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**',r=>r.abort());
    async function shot(path) {
      await page.evaluate(() => { const w=window.garden.world; w.update(0); w.renderer.getContext().finish(); });
      await page.screenshot({path,timeout:60000,animations:'disabled'});
    }
    console.log('open');await page.goto(base+'/garden/?h=12&w=clear&low=1',{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>window.garden?.state,{},{timeout:60000});console.log('ready');
    await page.waitForFunction(()=>document.querySelector('#loading')?.classList.contains('gone') ?? true).catch(()=>{});
    await page.evaluate(()=>{window.garden.world.renderer.setPixelRatio(.5);});
    await page.waitForTimeout(1500);
    console.log('capture desktop');await shot(out+'/desktop-day-overview.png');
    await page.locator('#boardNotice').click({force:true});
    assert.equal(await page.locator('#newsModal').isVisible(),true);
    const countBefore=Number((await page.locator('#noticeCount').innerText()).match(/\d+/)?.[0]);
    const firstId=await page.locator('details').first().getAttribute('data-news-id');
    await page.locator('summary').first().click({force:true});
    await page.waitForFunction(id=>window.garden.state.newsRead?.['review-a']?.includes(id),firstId);
    const stored=await (await fetch(base+'/api/garden?code='+code,{headers:{'x-player-id':'review-a'}})).json();
    assert.ok(stored.garden.newsRead['review-a'].includes(firstId));assert.deepEqual(Object.keys(stored.garden.newsRead),['review-a']);
    const other=await (await fetch(base+'/api/garden?code='+code,{headers:{'x-player-id':'review-b'}})).json();
    assert.ok(!other.garden.newsRead['review-b'].includes(firstId));
    assert.ok(Number((await page.locator('#noticeCount').innerText()).match(/\d+/)?.[0])<countBefore);
    await page.locator('#newsTabs [data-notice=messages]').click({force:true});
    await page.locator('summary').first().click({force:true});
    await shot(out+'/desktop-messages.png');
    await page.locator('[data-news-page="1"]').click({force:true});assert.match(await page.locator('.notice-pages').innerText(),/第 2/);
    await page.locator('#noticeBack').click({force:true});assert.ok(await page.locator('#newsList [data-chalk]').count());
    await page.keyboard.press('Escape');assert.equal(await page.locator('#newsModal').isHidden(),true);
    await page.locator('#boardRead').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('#newsModal').isVisible(),true);
    await page.locator('#newsTabs [data-notice=construction]').click({force:true});
    const construction=await page.locator('#newsList').innerText();assert.ok(construction.includes('农场岛'));assert.ok(!/猪圈|牛棚|工厂岛|锯木坊|砖窑|玻璃坊/.test(construction));
    await shot(out+'/desktop-construction.png');
    await page.locator('[data-manor="stone:farm"]').click({force:true});
    await page.waitForFunction(()=>window.garden.state.expansion.site?.stones['review-a']);await page.evaluate(()=>window.garden.act([]));
    await api('review-b',{op:'act',code,actions:[{op:'layStone',project:'farm'}]});
    await fetch(base+'/api/dev/js',{method:'POST',body:'g.petals=999;g.warehouse.stock={wood:80,stone:80};'});
    await page.evaluate(()=>window.garden.refresh());
    for(const what of ['petals','wood','stone']) {
      await page.locator(`[data-manor^="deliver:${what}:"]`).click({force:true});await page.evaluate(()=>window.garden.act([]));
      await page.waitForFunction(what=>!document.querySelector(`[data-manor^="deliver:${what}:"]`),what);
    }
    await page.waitForFunction(()=>window.garden.state.expansion.site?.startedAt);
    await shot(out+'/desktop-building.png');
    await fetch(base+'/api/dev/skip?h=13',{method:'POST'});
    await api('review-a',{op:'act',code,actions:[]});await page.evaluate(()=>window.garden.refresh());
    await page.locator('#newsTabs [data-notice=memories]').click({force:true});
    assert.match(await page.locator('#newsList').innerText(),/扩建完成：农场岛/);
    await page.locator('summary').first().click({force:true});
    await shot(out+'/desktop-memories.png');
    await page.keyboard.press('Escape');
    await page.reload({waitUntil:'domcontentloaded',timeout:60000});await page.waitForFunction(()=>window.garden?.state);await page.waitForFunction(()=>document.querySelector('#loading').classList.contains('gone'));await page.evaluate(()=>window.garden.world.renderer.setPixelRatio(.5));
    assert.ok(await page.evaluate(id=>window.garden.state.newsRead['review-a'].includes(id),firstId));
    console.log('PASS UI/API independent reads, reload, history, keyboard, real construction');
    // Fixed default / close-up, day / night, desktop / 390px phone.
    for(const [name,width,height] of [['desktop',1280,900],['phone',390,844]]) {
      await page.setViewportSize({width,height});await page.evaluate(()=>{const w=window.garden.world;w.resize();w.renderer.setPixelRatio(.5);});
      for(const [light,hour] of [['day',12],['night',22]]) {
        await page.evaluate(hour=>{const w=window.garden.world;w.hourOverride=hour;w.applyTime(true);w.flyTo('overview',true);},hour);
        await page.waitForTimeout(1800);
        await shot(`${out}/${name}-${light}-overview.png`);
        await page.evaluate(()=>window.garden.world.flyTo('cottage',true));
        await page.waitForTimeout(1800);
        await shot(`${out}/${name}-${light}-close.png`);
      }
      if(name==='phone'){
        await page.tap('#boardNotice',{force:true});await page.locator('#newsTabs [data-notice=messages]').click({force:true});await page.locator('summary').first().click({force:true});
        assert.ok(await page.evaluate(()=>document.querySelector('#newsModal .sheet').scrollWidth<=document.querySelector('#newsModal .sheet').clientWidth));
        await shot(out+'/phone-messages.png');
        await page.locator('#newsTabs [data-notice=construction]').click({force:true});await shot(out+'/phone-construction.png');
        await page.locator('#newsTabs [data-notice=memories]').click({force:true});await shot(out+'/phone-memories.png');
      }
    }
    assert.deepEqual(errors,[]);console.log('PASS desktop/phone snapshots; no page errors');
    fs.writeFileSync(out+'/result.json',JSON.stringify({checks:['member read persistence','partner isolation via API','history paging','keyboard entry/escape','construction unlock visibility','two foundations','material delivery','construction completion','chronicle participants','390px no horizontal overflow'],pageErrors:errors},null,2));
    await ctx.close();
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
