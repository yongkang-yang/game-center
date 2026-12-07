"""BD-217 local-memory acceptance only. Review PNGs stay in ignored work/."""
import asyncio,json,pathlib,argparse
from playwright.async_api import async_playwright
ROOT=pathlib.Path(__file__).resolve().parents[3];OUT=ROOT/'work/bd217-screenshots-final';OUT.mkdir(parents=True,exist_ok=True)
BASE='http://127.0.0.1:4321'
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--only',nargs='+');options=parser.parse_args()
FIXTURE="g.expansion.site=null;g.expansion.built=['farm','pigsty','barn','factory','sawmill','brick_kiln'].map(project=>({project,at:now-86400000,by:[g.members[0].id],names:['小松果']}));g.islands=g.islands.filter(i=>!['farm','factory'].includes(i.id));g.islands.push({id:'farm',theme:'farm',region:'manor',at:{x:16.5,y:-.6,z:-5.5},rot:0,level:3},{id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});g.loc=null;g.petals=999;g.warehouse.stock={wood:64,stone:40};g.industry.queues={};"
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader'])
  page=await browser.new_page(viewport={'width':1280,'height':900});errors=[];requests=[]
  page.on('pageerror',lambda e:(errors.append(str(e)),print('BROWSER ERROR',e,flush=True)));page.on('request',lambda r:requests.append(r.url) if '/industry/' in r.url else None)
  await page.route('https://fonts.googleapis.com/**',lambda r:r.abort())
  print('navigate',flush=True)
  await page.goto(BASE+'/garden/?h=12&w=clear&low=1',wait_until='domcontentloaded')
  page.set_default_timeout(90000)
  await page.wait_for_function('window.garden && document.querySelector("#loading").classList.contains("gone")',timeout=120000)
  print('create',flush=True)
  await page.evaluate('''()=>{document.querySelector('#cName').value='云间铁路';document.querySelector('#cNick').value='小松果'}''');await page.locator('#createForm button').dispatch_event('click')
  await page.wait_for_function('window.garden?.state&&document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  print('loaded',flush=True)
  await page.evaluate('''()=>{const w=garden.world;w.reviewDraw=w.draw.bind(w);w.draw=()=>{};w.renderer.shadowMap.enabled=false;}''')
  assert not requests,requests
  await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
  res=await page.request.post(BASE+'/api/dev/js',data=FIXTURE);assert res.ok
  for attempt in range(12):
   await page.evaluate('garden.refresh()');await page.wait_for_timeout(500)
   if await page.evaluate('garden.state.expansion.built.some(b=>b.project==="factory")'):break
  assert await page.evaluate('garden.state.expansion.built.some(b=>b.project==="factory")')
  # Use real UI and API for opening the railway and allocating a shipment.
  await page.evaluate('garden.world.flyTo("island:factory",true)')
  await page.evaluate('garden.openShop("land")')
  print('enable',flush=True)
  await page.locator('[data-industry="railway"]').dispatch_event('click');print('panel',flush=True);await page.evaluate('garden.world.reviewDraw()');await page.screenshot(path=str(OUT/'panel-before-enable.png'));await page.locator('[data-industry="rail-enable"]').dispatch_event('click');await page.wait_for_timeout(500)
  print('send',flush=True)
  await page.locator('[data-industry="rail-send:wood:8"]').dispatch_event('click');await page.wait_for_timeout(500)
  print('allocated',flush=True)
  assert await page.evaluate('garden.state.railway.trip.cargo.wood')==8
  print('verified cargo',flush=True)
  before=await page.evaluate('garden.state.warehouse.stock.wood')
  print('ride',flush=True)
  await page.locator('[data-industry="ride"]').dispatch_event('click');await page.wait_for_timeout(2200)
  print('ride active?',flush=True)
  assert await page.evaluate('!!garden.world.trainRide')
  await page.evaluate('garden.world.flyTo("overview",true)');assert not await page.evaluate('garden.world.trainRide')
  print('capture matrix',flush=True)
  frames=[]
  for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
   await page.set_viewport_size({'width':width,'height':height})
   await page.evaluate('(low)=>{garden.world.setQuality(low);garden.world.renderer.shadowMap.enabled=false}',device=='mobile')
   for view,s,position,target in [
    ('overview',8,None,None),
    # layout D: the line runs from 南天门 off the main island's left rim along the industrial port's front
    ('gate',7.2,[-6,3.5,2],[-11.6,.9,-3.9]),
    ('straight',11,[-14,4,3],[-15,.7,-3.8]),
    ('couplers',11,[-15,2.2,-.5],[-15,.5,-3.8]),
    ('slope',14,[-16,4,4],[-18.5,.8,-3.6]),
    ('factory-station',20,[-24,6,6],[-26.7,1,-2.4]),
    ('unloaded',20,[-30,5,-12],[-27,.8,-3.5]),
   ]:
    if options.only and view not in options.only:continue
    await page.evaluate('''([s,pos,target,view,mobile])=>{const w=garden.world;w.flyTo('overview',true);w.railway.previewDistance=s;w.railway.previewCargo=view==='unloaded'?'':view==='curve'?'brick':view==='factory-station'?'glass':'plank';if(pos){w.camera.position.fromArray(pos);w.controls.target.fromArray(target);if(mobile){const d=w.camera.position.clone().sub(w.controls.target);w.camera.position.copy(w.controls.target).addScaledVector(d,view==='couplers'?1.5:2.3)}w.controls.update();}document.querySelectorAll('.modal').forEach(e=>e.hidden=true)}''',[s,position,target,view,device=='mobile'])
    await page.wait_for_timeout(1200)
    # Fit fixed rail viewpoints independently for the narrow viewport; coupling views intentionally remain macro.
    if view not in ['overview','couplers']:
     await page.evaluate('''(view)=>{const w=garden.world;w.update(0);w.scene.updateMatrixWorld(true);const points=[];const v=w.controls.target.clone();for(const car of w.railway.cars.children)for(const x of [-.7,.7])for(const y of [-.15,1.7])for(const z of [-1.65,1.65])points.push(v.clone().set(x,y,z).applyMatrix4(car.matrixWorld));if(view==='gate'||view==='factory-station'){const home=view==='gate';for(const x of [-3.8,3.8])for(const y of [-1.5,2.8])for(const z of [-1.2,1.2])points.push(v.clone().set((home?-11.6:-26.7)+x,y,(home?-3.9:-1.3)+z));}for(let i=0;i<30;i++){w.camera.updateMatrixWorld();if(points.every(p=>{const q=p.clone().project(w.camera);return Math.abs(q.x)<.88&&Math.abs(q.y)<.82}))break;const offset=w.camera.position.clone().sub(w.controls.target);w.camera.position.copy(w.controls.target).addScaledVector(offset,1.08);w.controls.update();}}''',view)

    if view=='unloaded':
     await page.request.post(BASE+'/api/dev/skip?h=1');await page.evaluate('garden.refresh()');await page.wait_for_timeout(1000)
    for period,hour in [('day',12),('night',22)]:
     await page.evaluate('(h)=>{garden.world.hourOverride=h;garden.world.applyTime(true)}',hour);await page.wait_for_timeout(400)
     file=f'{device}-{view}-{period}.png';await page.evaluate('garden.world.update(0);garden.world.reviewDraw()');await page.screenshot(path=str(OUT/file));frames.append({'file':file,'width':width,'hour':hour,'camera':await page.evaluate('({position:garden.world.camera.position.toArray(),target:garden.world.controls.target.toArray()})')});print(file,flush=True)
  if options.only and 'unloaded' not in options.only:
   await page.request.post(BASE+'/api/dev/skip?h=1');await page.evaluate('garden.refresh()')
  assert await page.evaluate('garden.state.railway.depot.stock.wood')==8
  assert await page.evaluate('garden.state.warehouse.stock.wood')==before
  if options.only and (OUT/'matrix.json').exists():
   previous=json.loads((OUT/'matrix.json').read_text());changed={f['file'] for f in frames};frames=[f for f in previous['frames'] if f['file'] not in changed]+frames
  (OUT/'matrix.json').write_text(json.dumps({'frames':frames,'errors':errors,'modelRequests':requests,'note':'Software-rendered Chromium, viewport emulation; rendered one frame per capture, shadow maps disabled for the capture matrix; no physical-device FPS claim.'},indent=2))
  assert not errors,errors
  await browser.close()
asyncio.run(main())
