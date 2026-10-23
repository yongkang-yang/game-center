"""Local-memory BD-231 UI flow and fixed-camera captures. PNGs stay in ignored work/."""
import asyncio
import json
import pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'work/bd231-captures'
BASE = 'http://127.0.0.1:4321'
FIXTURE = """
g.expansion.site=null;
g.expansion.built=['factory','sawmill','brick_kiln','resource-beach'].map(project=>({project,at:now-86400000,by:[g.members[0].id],names:['验收']}));
g.islands=g.islands.filter(i=>!['factory','resource-beach'].includes(i.id));
g.islands.push({id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});
g.loc=null;g.petals=999;g.warehouse.stock={wood:20,stone:10};g.industry.queues={};
g.railway.enabled=true;g.railway.at='home';g.railway.cursor=now;g.railway.depot.stock={};
"""

async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path='/usr/bin/chromium', headless=True,
            args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        page = await browser.new_page(viewport={'width':1280,'height':900})
        errors, api = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('response', lambda r: api.append({'status':r.status,'url':r.url}) if '/api/garden' in r.url else None)
        await page.route('https://fonts.googleapis.com/**', lambda r:r.abort())
        print('navigate',flush=True)
        await page.goto(BASE+'/garden/?h=12&w=clear&low=1', wait_until='commit', timeout=120000)
        await page.wait_for_function('window.garden && document.querySelector("#loading").classList.contains("gone")', timeout=120000)
        print('loaded',flush=True)
        await page.evaluate('const w=garden.world;w.reviewDraw=w.draw.bind(w);w.draw=()=>{};w.renderer.shadowMap.enabled=false')
        await page.locator('#cName').fill('自动货运验收')
        await page.locator('#cNick').fill('验收')
        await page.locator('#createForm button').dispatch_event('click')
        await page.wait_for_function('garden.state && document.querySelector("#loading").classList.contains("gone")', timeout=120000)
        await page.evaluate("document.querySelectorAll('.modal').forEach(e=>e.hidden=true)")
        print('created',flush=True)
        assert (await page.request.post(BASE+'/api/dev/js', data=FIXTURE)).ok
        await page.evaluate('garden.refresh()')
        await page.wait_for_function('garden.state.railway.enabled')
        await page.evaluate("garden.openNotices('construction')")
        await page.locator('[data-industry="factory:sawmill"]').dispatch_event('click')
        await page.locator('[data-industry="queue:sawmill:plank"]').click()
        await page.wait_for_function('garden.state.railway.trip?.cargo.wood===2')
        assert await page.evaluate('!!garden.state.industry.queues.sawmill[0].awaitingInputs')
        assert await page.evaluate('garden.state.warehouse.stock.wood') == 18
        await page.wait_for_timeout(800)
        assert '自动备料中' in await page.locator('#infoBody').inner_text()
        await page.evaluate('garden.world.reviewDraw()')
        await page.screenshot(path=str(OUT/'desktop-pending-order.png'))
        await page.evaluate("garden.openNotices('construction')")
        await page.locator('[data-industry="railway"]').dispatch_event('click')
        await page.locator('[data-industry="rail-safety:wood:8"]').click()
        await page.wait_for_function('garden.state.railway.safetyStock?.wood===8')
        assert await page.evaluate('garden.state.railway.outgoing.wood') == 8
        frames = []
        for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
            await page.set_viewport_size({'width':width,'height':height})
            for view in ['overview','gate']:
                await page.evaluate("""view=>{const w=garden.world;w.flyTo('overview',true);if(view==='gate'){w.camera.position.set(-5,6,9);w.controls.target.set(-11.6,.9,-3.9);w.controls.update();}}""",view)
                for period,hour in [('day',12),('night',22)]:
                    await page.evaluate('(hour)=>{const w=garden.world;w.hourOverride=hour;w.applyTime(true);w.update(0);w.reviewDraw()}',hour)
                    await page.wait_for_timeout(400)
                    file=f'{device}-{view}-{period}.png'
                    await page.screenshot(path=str(OUT/file))
                    frames.append(file)
        # The local clock advances through actual delivery, production and the return train.
        assert (await page.request.post(BASE+'/api/dev/skip?h=2')).ok
        await page.evaluate('garden.refresh()')
        await page.wait_for_function('garden.state.warehouse.stock.plank===1')
        assert await page.evaluate('garden.state.railway.depot.stock.wood') == 8
        assert await page.evaluate('garden.state.warehouse.stock.wood') == 10
        assert not errors, errors
        assert not [r for r in api if r['status']>=400], api
        (OUT/'verification.json').write_text(json.dumps({'frames':frames,'errors':errors,'api':api,
            'verified':['UI order -> unpaid demand -> reserved train -> actual inputs -> production -> return stock',
                'UI safety target counts outgoing and in-flight stock'],
            'scope':'In-memory development API; production CAS/ledger coverage is in rule tests. Software rendering is not a device FPS benchmark.'},indent=2))
        print(json.dumps({'screenshots':len(frames)+1,'consoleErrors':len(errors),'apiRequests':len(api),'flow':'passed'}))
        await browser.close()

asyncio.run(main())
