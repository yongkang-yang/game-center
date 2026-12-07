"""Acceptance matrix on the isolated local memory server; no production data."""
import argparse, asyncio, json, pathlib
ROOT=pathlib.Path(__file__).resolve().parents[3]
from playwright.async_api import async_playwright
BASE='http://127.0.0.1:4321'
OUT=ROOT/'work/industry-matrix';OUT.mkdir(parents=True,exist_ok=True)
FIXTURE="g.expansion.site=null;g.expansion.built=['farm','pigsty','barn','factory','sawmill','brick_kiln','glass_workshop'].map(project=>({project,at:now-86400000,by:['a','b'],names:['小松果','小橡树']}));g.islands.push({id:'farm',theme:'farm',region:'manor',at:{x:16.5,y:-.6,z:-5.5},rot:0,level:3},{id:'factory',theme:'factory',region:'industry',at:{x:49,y:.4,z:-20},rot:0,level:1});g.loc=null;g.warehouse.stock={wood:40,stone:40,sand:40};g.industry.nextOrder=10;g.industry.queues={};for(const [i,f,output] of [[1,'sawmill','plank'],[2,'brick_kiln','brick'],[3,'glass_workshop','glass']])g.industry.queues[f]=Array.from({length:i===1?2:i===2?3:1},(_,j)=>({id:'order-'+i+'-'+j,recipe:output,output,amount:1,by:g.members[0].id,orderedAt:now-9000000,startedAt:now-9000000,readyAt:now-3600000}));"
args=argparse.ArgumentParser(description=__doc__);args.add_argument('--only',choices=['default','island','sawmill','brick_kiln','glass_workshop','warehouse'],help='Capture one view');options=args.parse_args()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader'])
  context=await browser.new_context(viewport={'width':1280,'height':900},device_scale_factor=1)
  await context.route('https://fonts.googleapis.com/**',lambda r:r.abort())
  page=await context.new_page();errors=[];frames=[];model_requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:model_requests.append(r.url) if '/models/industry/' in r.url else None)
  await page.goto(BASE+'/garden/?h=12&w=clear&low=1',wait_until='domcontentloaded',timeout=90000)
  await page.locator('#cName').fill('云边工厂');await page.locator('#cNick').fill('小松果');await page.locator('#createForm button').dispatch_event('click')
  await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  initial_requests=list(model_requests)
  assert not initial_requests,initial_requests
  await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
  response=await page.request.post(BASE+'/api/dev/js',data=FIXTURE)
  assert response.ok,await response.text()
  await page.evaluate('garden.refresh()')
  for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
   await page.set_viewport_size({'width':width,'height':height})
   await page.evaluate('(low)=>garden.world.setQuality(low)',device=='mobile')
   for view in ([options.only] if options.only else ['default','island','sawmill','brick_kiln','glass_workshop','warehouse']):
    await page.evaluate('(view)=>garden.world.flyTo(view==="default"?"overview":"island:factory",true)',view)
    if view != 'default':
     await page.wait_for_function('(resolution)=>garden.world.industry.resolution===resolution&&garden.world.industry.pickables[0]?.children.filter(o=>o.userData.shared).length===4',arg='lod' if device=='mobile' else 'main',timeout=90000)
    if view not in ['default','island']:
     x,z={'sawmill':(-2.6,-1.8),'brick_kiln':(2,-2.5),'glass_workshop':(2.6,1.5),'warehouse':(-4.5,1.65)}[view]
     await page.evaluate('''([x,z,mobile])=>{const w=garden.world;w.camera.position.set(49+x+(mobile?7:5),mobile?8.8:6.8,-20+z+(mobile?11.2:8));w.controls.target.set(49+x,1,-20+z);w.controls.update()}''',[x,z,device=='mobile'])
    if view == 'glass_workshop':
     # A lower front close-up shows the furnace and bottle shelves beneath the deep eaves.
     # Both positions stay inside the game's normal orbit limits.
     await page.evaluate('''(mobile)=>{const w=garden.world;w.camera.position.set(51.6+(mobile?1:.75),mobile?4.3:3.8,-18.5+(mobile?11.8:9.2));w.controls.target.set(51.6,1.1,-18.5);w.controls.update()}''',device=='mobile')
    for period,hour in [('day',12),('night',22)]:
     await page.evaluate('(h)=>{garden.world.hourOverride=h;garden.world.applyTime(true)}',hour)
     await page.wait_for_timeout(1800 if period=='day' else 800)
     filename=f'{device}-{view}-{period}.png'
     await page.screenshot(path=str(OUT/filename))
     camera=await page.evaluate('({position:garden.world.camera.position.toArray(),target:garden.world.controls.target.toArray(),fov:garden.world.camera.fov})')
     frames.append({'file':filename,'viewport':[width,height],'hour':hour,'quality':'LOD' if device=='mobile' else 'main','camera':camera})
     print(filename,flush=True)
  (OUT/('matrix-'+options.only+'.json' if options.only else 'matrix.json')).write_text(json.dumps({'frames':frames,'browserErrors':errors,'note':'Browser viewport emulation; no physical-device performance claim.'},indent=2))
  # A default-only capture has not visited industry yet; load both variants before the probes.
  if options.only == 'default':
   for low in [False,True]:
    await page.evaluate('''(low)=>{garden.world.setQuality(low);garden.world.flyTo('island:factory',true)}''',low)
    await page.wait_for_function('(resolution)=>garden.world.industry.resolution===resolution&&garden.world.industry.pickables[0]?.children.filter(o=>o.userData.shared).length===4',arg='lod' if low else 'main',timeout=90000)
  # The replacement warehouse keeps the existing scene target and shared-stock panel.
  await page.evaluate("garden.world.flyTo('island:factory',true);garden.world.hourOverride=12;garden.world.applyTime(true)")
  await page.wait_for_timeout(800)
  warehouse_probe=await page.evaluate('''()=>{const w=garden.world,roots=w.industry.pickables[0].children;const model=roots.find(o=>o.userData.shared&&o.userData.industry==='warehouse');const mark=w.industry.pickables[1].children.find(o=>o.userData.industry==='warehouse');const point=w.toScreen(mark.getWorldPosition(w.controls.target.clone()));const materials=[];model.traverse(o=>{if(o.isMesh)materials.push({vertexColors:o.material.vertexColors,hasMap:!!o.material.map,hasNormalMap:!!o.material.normalMap})});return {loaded:!!model,point,hit:w.pick(point.x,point.y),floor:model.position.y,materials}}''')
  assert warehouse_probe['loaded'] and warehouse_probe['hit']['id']=='warehouse',warehouse_probe
  assert all(m['vertexColors'] and not m['hasMap'] and not m['hasNormalMap'] for m in warehouse_probe['materials'])
  stock_before=await page.evaluate('JSON.stringify(garden.state.warehouse)')
  await page.evaluate('(p)=>garden.tap(p.x,p.y,"touch")',warehouse_probe['point'])
  await page.wait_for_function('!document.querySelector("#shopModal").hidden')
  assert '仓库' in await page.locator('#shopModal').inner_text()
  assert await page.evaluate('JSON.stringify(garden.state.warehouse)')==stock_before
  await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
  assert any('/warehouse.glb' in u for u in model_requests) and any('/warehouse.lod.glb' in u for u in model_requests),model_requests
  (OUT/'warehouse-probe.json').write_text(json.dumps({'initialIndustryRequests':initial_requests,'warehouseModelRequests':[u.split('/models/')[1] for u in model_requests if '/warehouse' in u],'warehouse':warehouse_probe,'tapOpensExistingWarehousePanel':True,'stockUnchangedByModelReplacement':True,'browserErrors':errors},indent=2))
  # Exercise the collection sprite through the actual scene raycast and API, after evidence capture.
  await page.evaluate("garden.world.flyTo('island:factory',true);garden.world.hourOverride=12;garden.world.applyTime(true)")
  await page.wait_for_timeout(800)
  probe=await page.evaluate('''()=>{const w=garden.world;const marks=w.industry.pickables[1].children.filter(o=>o.userData.collectionBadge);return marks.map(o=>{const point=w.toScreen(o.getWorldPosition(w.controls.target.clone()));return {id:o.userData.industry,isSprite:o.isSprite,point,hit:w.pick(point.x,point.y)}})}''')
  assert len(probe)==3 and all(m['isSprite'] and m['hit']['id']==m['id'] for m in probe),probe
  before=await page.evaluate('garden.state.warehouse.stock.plank||0')
  saw=next(m for m in probe if ':sawmill:' in m['id'])
  await page.evaluate('(p)=>garden.tap(p.x,p.y,"touch")',saw['point'])
  await page.wait_for_function('(n)=>(garden.state.warehouse.stock.plank||0)===n+1',arg=before)
  assert await page.evaluate('garden.state.industry.queues.sawmill.length')==1
  # Full warehouse keeps the remaining finished output and the collection bubble.
  await page.request.post(BASE+'/api/dev/js',data='g.warehouse.stock.plank=80*g.warehouse.level;')
  await page.evaluate('garden.refresh()');await page.wait_for_timeout(300)
  kept=await page.evaluate('''()=>{const w=garden.world;const s=w.industry.pickables[1].children.find(o=>o.userData.collectionBadge&&o.userData.industry.includes(':sawmill:'));const p=w.toScreen(s.getWorldPosition(w.controls.target.clone()));garden.tap(p.x,p.y,'touch');return s.userData.industry}''')
  await page.wait_for_timeout(600)
  assert await page.evaluate('garden.state.industry.queues.sawmill.length')==1
  assert await page.evaluate('garden.world.industry.pickables[1].children.some(o=>o.userData.collectionBadge&&o.userData.industry.includes(":sawmill:"))')
  (OUT/'collection-probe.json').write_text(json.dumps({'markers':probe,'tapToWarehouse':'passed','remainingReadyOrders':1,'fullWarehouseKeepsOutputAndBadge':True,'browserErrors':errors},indent=2))
  # Verify the source removal against the actual local API and rendered workshop panel.
  await page.evaluate("garden.openShop('land')")
  assert await page.locator('[data-industry="sand"]').count()==0
  assert '捡沙子' not in await page.locator('#shopModal').inner_text()
  sand_before=await page.evaluate('garden.state.warehouse.stock.sand||0')
  retired=await page.evaluate('''async()=>{const r=await fetch('/api/garden',{method:'POST',headers:{'content-type':'application/json','x-player-id':garden.state.members[0].id},body:JSON.stringify({op:'act',code:localStorage.getItem('garden:code'),actions:[{op:'gatherSand'}]})});return {status:r.status,...await r.json()}}''')
  assert retired['status']==400 and '不再提供沙子采集' in retired['error'],retired
  await page.evaluate('garden.refresh()')
  assert await page.evaluate('garden.state.warehouse.stock.sand||0')==sand_before
  no_sand_target=await page.evaluate('!garden.world.industry.pickables.some(g=>g.children.some(o=>o.userData.industry==="sand"))')
  assert no_sand_target
  # This seeds existing stock for the isolated test; it is not a replacement resource source.
  await page.request.post(BASE+'/api/dev/js',data='g.warehouse.stock.sand=0;')
  await page.evaluate('garden.refresh()')
  await page.locator('[data-industry="factory:glass_workshop"]').dispatch_event('click')
  button=page.locator('[data-industry="queue:glass_workshop:glass"]')
  assert await button.is_disabled()
  await page.request.post(BASE+'/api/dev/js',data='g.warehouse.stock.sand=3;')
  await page.evaluate('garden.refresh()')
  assert await button.is_enabled()
  await button.dispatch_event('click')
  await page.wait_for_function('garden.state.warehouse.stock.sand===undefined||garden.state.warehouse.stock.sand===0')
  job=await page.evaluate('garden.state.industry.queues.glass_workshop.at(-1)')
  assert job['readyAt']-job['startedAt']==120*60000 and job['output']=='glass' and job['amount']==1,job
  await page.request.post(BASE+'/api/dev/skip?h=3');await page.evaluate('garden.refresh()')
  await page.locator('[data-industry="collect:glass_workshop:'+job['id']+'"]').dispatch_event('click')
  await page.wait_for_function('garden.state.warehouse.stock.glass===1')
  assert await page.evaluate('garden.state.warehouse.stock.sand||0')==0
  assert not await page.evaluate('(id)=>garden.state.industry.queues.glass_workshop.some(o=>o.id===id)',job['id'])
  await page.locator('#infoClose').dispatch_event('click')
  (OUT/'removed-sand-probe.json').write_text(json.dumps({'sceneSandTargets':0,'shopSandButtons':0,'legacyGatherRequest':retired,'legacyRequestKeptSandStock':True,'zeroSandDisablesNewGlassOrder':True,'existingStockThreeSandEnqueuesOneGlass':True,'productionMinutes':120,'offlinePaidOrderCollectedWithZeroSand':True,'browserErrors':errors},indent=2))
  # Reference: the unchanged plant-water hint in its real scene.
  await page.request.post(BASE+'/api/dev/js',data="g.plots[0]={species:'daisy',seed:216,plantedAt:now-3600000,plantedBy:g.members[0].id,growth:1,updatedAt:now,wateredUntil:now-1000};")
  await page.evaluate('garden.refresh()');await page.set_viewport_size({'width':1280,'height':900})
  await page.evaluate('''()=>{const w=garden.world;w.flyTo('garden',true);const m=w.plotMarks.children[0];const p=m.getWorldPosition(w.controls.target.clone());w.controls.target.copy(p);w.camera.position.set(p.x+2.2,p.y+3,p.z+4);w.controls.update();document.querySelectorAll('.modal').forEach(e=>e.hidden=true)}''')
  await page.wait_for_timeout(800);await page.screenshot(path=str(OUT/'plant-water-reference.png'))
  # Force only the warehouse downloads to fail in a fresh runtime; code fallback remains usable.
  failed_warehouse=[]
  async def block_warehouse(route):
   failed_warehouse.append(route.request.url.split('/models/')[1]);await route.abort()
  await page.route('**/models/industry/warehouse*.glb',block_warehouse)
  await page.reload(wait_until='domcontentloaded',timeout=90000)
  await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")',timeout=90000)
  await page.evaluate("document.querySelectorAll('.modal').forEach(e=>e.hidden=true);garden.world.flyTo('island:factory',true)")
  await page.wait_for_timeout(1800)
  assert failed_warehouse
  fallback=await page.evaluate('''()=>{const w=garden.world;const objects=w.industry.pickables[0].children;const code=objects.find(o=>!o.userData.shared&&o.children.some(c=>c.userData.industry==='warehouse'));const mark=w.industry.pickables[1].children.find(o=>o.userData.industry==='warehouse');const point=w.toScreen(mark.getWorldPosition(w.controls.target.clone()));return {hasCodeWarehouse:!!code,hasLoadedWarehouse:objects.some(o=>o.userData.shared&&o.userData.industry==='warehouse'),point,hit:w.pick(point.x,point.y)}}''')
  assert fallback['hasCodeWarehouse'] and not fallback['hasLoadedWarehouse'] and fallback['hit']['id']=='warehouse',fallback
  await page.evaluate('(p)=>garden.tap(p.x,p.y,"touch")',fallback['point'])
  await page.wait_for_function('!document.querySelector("#shopModal").hidden')
  (OUT/'warehouse-fallback-probe.json').write_text(json.dumps({'blockedRequests':failed_warehouse,'fallback':fallback,'fallbackTapOpensWarehousePanel':True,'browserErrors':errors},indent=2))
  await browser.close()
  assert not errors,errors
asyncio.run(main())
