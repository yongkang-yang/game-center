"""Capture the isolated memory server. Review PNGs stay under work/, never in Git."""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'work/harbor-matrix'
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://127.0.0.1:4321'
async def main():
 async with async_playwright() as p:
  browser = await p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox', '--enable-unsafe-swiftshader'])
  page = await browser.new_page(viewport={'width':1280,'height':900})
  await page.route('https://fonts.googleapis.com/**', lambda r: r.abort())
  errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
  await page.goto(BASE+'/garden/?h=12&w=clear&low=1', wait_until='domcontentloaded')
  await page.locator('#cName').fill('Harbor review'); await page.locator('#cNick').fill('A')
  await page.locator('#createForm button').dispatch_event('click')
  await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  await page.evaluate('garden.world.renderer.shadowMap.enabled=false;garden.world.renderer.setPixelRatio(.65)')
  for level in ([3] if '--lv3' in sys.argv else [1,3]):
   ids=['factory','sawmill','brick_kiln','glass_workshop','sailboat_platform_1']
   if level==3: ids+=['factory_2','factory_3','runway_1','runway_2','runway_3']+[f'{id}_platform_{n}' for id in ['sailboat','cable','airport'] for n in [1,2,3]]
   fixture=f"g.expansion.site=null;g.expansion.built={json.dumps(ids)}.map(project=>({{project,at:now-86400000,by:[g.members[0].id],names:['A']}}));g.islands=g.islands.filter(i=>i.id!=='factory');g.islands.push({{id:'factory',theme:'factory',region:'industry',at:{{x:-27,y:.4,z:-9}},rot:0,level:{level}}});g.loc=null;"
   response=await page.request.post(BASE+'/api/dev/js',data=fixture); assert response.ok
   await page.evaluate('garden.refresh()'); await page.wait_for_timeout(1000)
   await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
   for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
    await page.set_viewport_size({'width':width,'height':height})
    for view in (['default','port','bridge'] if '--port-only' in sys.argv else ['default','close']):
     await page.evaluate('(v)=>garden.world.flyTo(v==="default"?"overview":"island:factory",true)',view)
     await page.wait_for_timeout(1200)
     if view != 'default':
      await page.wait_for_function("garden.world.industry.pickables[0]?.children.filter(o=>o.userData.shared).length===4", timeout=90000)
     if view in ['port','bridge']:
      await page.evaluate("(v)=>{const w=garden.world;if(v==='port'){w.camera.position.set(-44,13,5);w.controls.target.set(-31,.4,-11)}else{w.camera.position.set(-49,20,9);w.controls.target.set(-42,.4,-15)}w.controls.update();w.update(.016)}",view)
     for period,hour in [('day',12),('night',22)]:
      await page.evaluate('(h)=>{garden.world.hourOverride=h;garden.world.applyTime(true)}',hour)
      await page.wait_for_timeout(450)
      name=f'lv{level}-{device}-{view}-{period}.png'
      await page.screenshot(path=str(OUT/name)); print(name,flush=True)
  await page.locator('#btnWarehouse').dispatch_event('click')
  await page.locator('[data-wh-tab="5"]').dispatch_event('click')
  assert '载具运量独立' in await page.locator('#warehouseBody').inner_text()
  await page.screenshot(path=str(OUT/'mobile-yard.png'))
  assert not errors, errors
  (OUT/'report.json').write_text(json.dumps({'browserErrors':errors,'localFixtureHttpStatus':response.status,'yardTab':True},indent=2))
  await browser.close()
asyncio.run(main())
