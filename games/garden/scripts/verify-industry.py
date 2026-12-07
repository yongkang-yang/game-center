"""Optional BD-216 UI/API verification on the isolated local memory server only.
Run: npm run dev:garden:local, then python games/garden/scripts/verify-industry.py
Requires Python Playwright and Chromium. Seeds disposable fixtures via /api/dev/js.
Does not connect to production or read deployment credentials.
"""
import asyncio,json,pathlib,statistics,shutil,os
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parents[3];os.chdir(ROOT); OUT=ROOT/'work/industry-evidence';OUT.mkdir(parents=True,exist_ok=True)
BASE='http://127.0.0.1:4321'
async def run():
 print('starting browser verification',flush=True)
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  context=await browser.new_context(viewport={'width':1440,'height':1000},device_scale_factor=1)
  await context.route('https://fonts.googleapis.com/**',lambda route:route.abort())
  page=await context.new_page(); errors=[];models=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r: models.append(r.url) if '/models/industry/' in r.url else None)
  await page.goto(BASE+'/garden/?h=12&w=clear',wait_until='domcontentloaded',timeout=90000)
  await page.locator('#cName').fill('云边工厂');await page.locator('#cNick').fill('小松果');await page.locator('#createForm button').dispatch_event('click')
  await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  await page.evaluate('document.querySelectorAll(".modal").forEach(x=>x.hidden=true)')
  code=await page.evaluate('localStorage.getItem("garden:code")')
  # Set up unlocked features through the isolated local debug server. No production DB calls.
  setup="""g.expansion.site=null;g.expansion.built=['farm','pigsty','barn','factory','sawmill','brick_kiln','glass_workshop'].map(project=>({project,at:now-86400000,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)}));g.islands.push({id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});g.warehouse.stock={wood:40,stone:40,sand:40,plank:0,brick:0,glass:0};g.loc=null;"""
  await page.request.post(BASE+'/api/dev/js',data=setup)
  await page.evaluate('garden.refresh()');await page.wait_for_timeout(1000)
  assert not models,'Industry models must not enter initial manor view'
  await page.screenshot(path=str(OUT/'desktop-manor.png'))
  await page.evaluate("garden.world.flyTo('island:factory',true)")
  await page.wait_for_function("performance.getEntriesByType('resource').filter(r=>/industry.*glb/.test(r.name)).length >= 3",timeout=60000)
  await page.wait_for_timeout(1000)
  await page.screenshot(path=str(OUT/'desktop-island-day.png'))
  print('browser errors',errors,flush=True)
  print('industry model requests',models,flush=True)
  # Actual button -> act API -> shared stock -> queue.
  await page.evaluate('window.originalDraw = garden.world.draw.bind(garden.world); garden.world.draw = ()=>{}')
  print('opening factory UI',flush=True)
  await page.evaluate("garden.openShop('land')")
  await page.locator('[data-industry="factory:sawmill"]').dispatch_event('click')
  # Factory panel must be accessible above the shop; close the shop using its regular close action.
  assert await page.locator('#shopModal').is_hidden()
  await page.locator('[data-industry="queue:sawmill:plank"]').dispatch_event('click')
  await page.wait_for_function('garden.state.industry.queues.sawmill?.length===1')
  assert await page.evaluate('garden.state.warehouse.stock.wood')==38
  print('first UI order verified',flush=True)
  await page.evaluate('garden.world.draw = window.originalDraw'); await page.wait_for_timeout(500)
  await page.screenshot(path=str(OUT/'desktop-order-queue.png'))
  await page.evaluate('garden.world.draw = ()=>{}')
  second=await browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
  await second.route('https://fonts.googleapis.com/**',lambda r:r.abort())
  mobile=await second.new_page();mobile.on('pageerror',lambda e:errors.append(str(e)))
  print('starting second device',flush=True)
  await mobile.goto(BASE+'/garden/?h=12&w=clear&low=1',wait_until='domcontentloaded',timeout=90000)
  await mobile.locator('[data-tab="join"]').dispatch_event('click');await mobile.locator('#jCode').fill(code);await mobile.locator('#jNick').fill('小橡树');await mobile.locator('#joinForm button').dispatch_event('click')
  print('second device joined',flush=True)
  await mobile.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  await mobile.evaluate('document.querySelectorAll(".modal").forEach(x=>x.hidden=true)')
  await mobile.evaluate("garden.openShop('land')");await mobile.locator('[data-industry="factory:sawmill"]').dispatch_event('click');assert await mobile.locator('#shopModal').is_hidden()
  await mobile.locator('[data-industry="queue:sawmill:plank"]').dispatch_event('click');await mobile.wait_for_function('garden.state.industry.queues.sawmill?.length===2')
  assert await mobile.evaluate('garden.state.warehouse.stock.wood')==36
  await page.request.post(BASE+'/api/dev/skip?h=3');await mobile.evaluate('garden.refresh()');await page.evaluate('garden.refresh()')
  await mobile.locator('[data-industry^="collect:sawmill:"]').first.dispatch_event('click');await mobile.wait_for_function('garden.state.warehouse.stock.plank===1')
  await page.evaluate('garden.refresh()');assert await page.evaluate('garden.state.warehouse.stock.plank')==1
  assert await page.evaluate('garden.state.industry.queues.sawmill.length')==1
  print('two-device queue, offline completion and cross-device collection passed',flush=True)
  await mobile.locator('#infoClose').dispatch_event('click');await mobile.evaluate("garden.world.flyTo('island:factory',true)");await mobile.wait_for_timeout(2000)
  await mobile.screenshot(path=str(OUT/'mobile-island-day.png'))
  # Make one ready product of each type for the factory collection marks.
  await page.evaluate("garden.act([{op:'queueFactory',factory:'brick_kiln',recipe:'brick'},{op:'queueFactory',factory:'glass_workshop',recipe:'glass'}])")
  await page.request.post(BASE+'/api/dev/skip?h=3');await page.evaluate('garden.refresh()');await mobile.evaluate('garden.refresh()')
  await mobile.evaluate('window.originalDraw = garden.world.draw.bind(garden.world); garden.world.draw = ()=>{}')
  await page.evaluate('garden.world.draw = window.originalDraw')
  await page.locator('#infoClose').dispatch_event('click');await page.evaluate("garden.world.flyTo('island:factory',true)");await page.wait_for_timeout(1500)
  await page.screenshot(path=str(OUT/'desktop-island-ready.png'))
  for view in ['desktop','mobile']:
   pg=page if view=='desktop' else mobile
   if view=='mobile':
    await page.evaluate('garden.world.draw=()=>{}'); await mobile.evaluate('garden.world.draw=window.originalDraw')
   await pg.evaluate('garden.world.hourOverride=22;garden.world.applyTime(true)');await pg.wait_for_timeout(800)
   await pg.screenshot(path=str(OUT/(view+'-island-night.png')))
   await pg.evaluate('garden.world.hourOverride=12;garden.world.applyTime(true)')
  await mobile.evaluate('garden.world.draw=()=>{}'); await page.evaluate('garden.world.draw=window.originalDraw')
  for factory in ['sawmill','brick_kiln','glass_workshop']:
   x,z={'sawmill':(-2.6,-1.8),'brick_kiln':(2,-2.5),'glass_workshop':(2.6,1.5)}[factory]
   await page.evaluate('''([x,z])=>{const w=garden.world;w.camera.position.set(-27+x+5,6.8,-9+z+8);w.controls.target.set(-27+x,1.0,-9+z);w.controls.update()}''',[x,z]);await page.wait_for_timeout(1000)
   await page.screenshot(path=str(OUT/('desktop-'+factory+'-close.png')))
  # Emulated narrow viewport frame times: a diagnostic, not physical-phone FPS.
  await page.evaluate('garden.world.draw=()=>{}'); await mobile.evaluate('garden.world.draw=window.originalDraw')
  frameTimes=await mobile.evaluate('''()=>new Promise(resolve=>{const t=[];let last=performance.now();function f(now){t.push(now-last);last=now;if(t.length<40)requestAnimationFrame(f);else resolve(t.slice(10))}requestAnimationFrame(f)})''')
  stats={'medianFrameMs':statistics.median(frameTimes),'approxFps':1000/statistics.median(frameTimes)}
  report={'browserErrors':errors,'modelRequests':models,'firstScreenIndustryRequests':0,'twoDeviceFlow':'passed','mobileEmulation':stats}
  (OUT/'verification.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
  await browser.close()
asyncio.run(run())
