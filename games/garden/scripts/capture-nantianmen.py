"""Capture BD-232 with the local in-memory API; PNGs stay in ignored work/."""
import asyncio,json,pathlib,argparse
from playwright.async_api import async_playwright
root=pathlib.Path(__file__).resolve().parents[3];args=argparse.ArgumentParser(description=__doc__);args.add_argument('stage',choices=['before','after']);args.add_argument('--home-level',type=int,choices=[1,2,3],default=1);args.add_argument('--only-level',type=int,choices=[1,2,3]);args.add_argument('--only-view',choices=['overview','gate']);args.add_argument('--only-device',choices=['desktop','mobile']);opt=args.parse_args();out=root/'work/bd232'/(opt.stage if opt.home_level==1 else f'{opt.stage}-home{opt.home_level}');out.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--enable-unsafe-swiftshader'])
  page=await browser.new_page(viewport={'width':1280,'height':900});page.set_default_timeout(120000);errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:requests.append(r.url) if '/models/gate/' in r.url else None)
  await page.route('https://fonts.googleapis.com/**',lambda r:r.abort())
  await page.goto('http://127.0.0.1:4321/garden/?h=12&w=clear&month=6&low=1',wait_until='domcontentloaded');await page.wait_for_function('window.garden && document.querySelector("#loading").classList.contains("gone")',timeout=120000)
  assert not requests, 'Gate models must not enter the initial loading set'
  await page.locator('#cName').fill(f'Gate review {opt.home_level}');await page.locator('#cNick').fill('Review');await page.locator('#createForm button').dispatch_event('click');await page.wait_for_function('garden.state&&document.querySelector("#loading").classList.contains("gone")',timeout=120000)
  await page.evaluate('''()=>{const w=garden.world;w.reviewDraw=w.draw.bind(w);w.draw=()=>{};w.renderer.shadowMap.enabled=false;}''')
  await page.request.post('http://127.0.0.1:4321/api/dev/js',data="if(g.name==='Gate review HOMELEVEL'){g.expansion.site=null;g.expansion.built=['factory','sawmill'].map(project=>({project,at:now-86400000,by:[g.members[0].id],names:['Review']}));g.islands=g.islands.filter(i=>i.id!=='factory');g.islands.push({id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});g.loc=null;g.railway.enabled=true;g.railway.at='home';g.railway.level=1;}".replace('HOMELEVEL',str(opt.home_level)))
  await page.request.post('http://127.0.0.1:4321/api/dev/js',data=f"if(g.name==='Gate review {opt.home_level}')g.islands.find(i=>i.id==='home').level={opt.home_level};")
  await page.evaluate('garden.refresh()');await page.wait_for_timeout(900)
  actual_home=await page.evaluate("garden.state.islands.find(i=>i.id==='home').level");assert actual_home==opt.home_level,actual_home
  frames=[]
  for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
   if opt.only_device and opt.only_device!=device:continue
   await page.set_viewport_size({'width':width,'height':height})
   for level in ([opt.only_level] if opt.only_level else [1] if opt.stage=='before' else [1,2,3]):
    await page.evaluate('''([level,device])=>{const w=garden.world;w.setQuality(device==='mobile');w.renderer.shadowMap.enabled=false;if(w.railway.gate)w.railway.gate.previewLevel=level;w.railway.previewDistance=null;w.railway.previewCargo='plank';document.querySelectorAll('.modal').forEach(e=>e.hidden=true)}''',[level,device])
    for view in ([opt.only_view] if opt.only_view else ['overview','gate']):
     await page.evaluate('''([view,mobile])=>{const w=garden.world;w.flyTo('overview',true);if(view==='gate'){w.camera.position.set(-3.5,5,6);w.controls.target.set(-11.4,1,-3.9);if(mobile){const off=w.camera.position.clone().sub(w.controls.target);w.camera.position.copy(w.controls.target).addScaledVector(off,1.9)}w.controls.update();}w.update(0);}''',[view,device=='mobile']);await page.wait_for_timeout(2000);await page.evaluate('garden.world.update(0)');await page.wait_for_timeout(300)
     for period,hour in [('day',12),('night',22)]:
      await page.evaluate('(hour)=>{const w=garden.world;w.hourOverride=hour;w.applyTime(true);w.update(0);w.reviewDraw()}',hour)
      file=f'{device}-lv{level}-{view}-{period}.png';await page.screenshot(path=str(out/file),timeout=120000);frames.append({'file':file,'detail':await page.evaluate('garden.world.railway.gate?.group.userData.detail ?? null'),'camera':await page.evaluate('({position:garden.world.camera.position.toArray(),target:garden.world.controls.target.toArray()})')});print(file,flush=True)
  if (out/'matrix.json').exists():
   old=json.loads((out/'matrix.json').read_text())['frames'];changed={f['file'] for f in frames};frames=[f for f in old if f['file'] not in changed]+frames
  (out/'matrix.json').write_text(json.dumps({'frames':frames,'homeSaveLevel':actual_home,'homeTerrainLevel':1,'errors':errors,'requests':requests,'note':'Local memory API. Fixed June/clear; noon and 22h. Software rendering, single frames, shadows disabled; no physical-device FPS claim.'},indent=2));assert not errors,errors;await browser.close()
asyncio.run(main())
