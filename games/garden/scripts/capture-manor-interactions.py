"""Fixed-camera BD-213 comparison; all review images and reports stay in work/."""
import json
import sys
import uuid
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv)>1 else 'http://localhost:4321'
LABEL = sys.argv[2] if len(sys.argv)>2 else 'after'
OUT = Path('work/bd213/screenshots'); OUT.mkdir(parents=True,exist_ok=True)
FIXTURE = """
g.cleared=["path-stone:0","path-stone:1","path-stone:2","rim-stone:3","rim-stone:5","rim-stone:92","wild:0","wild:9","wild:10","wild:15","wild:48","wild:50","wild:57","wild:69","wild:70","wild:78","wild:121","wild:126","grass:0:4","grass:-1:3","grass:0:3","grass:-1:4","grass:4:-3","grass:5:-3","grass:4:-2","grass:5:-2","grass:4:-4","home-lv2:61"];g.warehouse.stock.wood=4;g.loc=null;g.weather=null;g.problems=[];g.happenings=[];g.lastTick=now;g.expansion.site=null;g.islands.find(i=>i.id==='home').level=1;
g.expansion.built=PROJECTS.map(project=>({project,at:now-86400000,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)}));
if(!g.islands.some(i=>i.id==='farm'))g.islands.push({id:'farm',theme:'farm',region:'manor',level:1,at:{x:16.5,y:-.6,z:-5.5},rot:0});
g.fish=['kohaku','sanke','ogon','ryukin','guppy','betta','angel'].map((kind,i)=>({id:'review-'+i,kind,at:now-86400000,by:g.members[0].id}));g.fedUntil=now+86400000;
"""
baseline_path=OUT/'before-report.json'
baseline=json.loads(baseline_path.read_text())['frames'] if LABEL=='after' and baseline_path.exists() else []
frames=[]; errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/opt/google/chrome/chrome',args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 api=p.request.new_context()
 player={'id':str(uuid.uuid4()),'secret':uuid.uuid4().hex+uuid.uuid4().hex[:16]}
 headers={'x-player-id':player['id'],'x-player-secret':player['secret']}
 r=api.post(BASE+'/api/garden',headers=headers,data={'op':'create','name':'云边的家','nick':'甲'});assert r.ok,r.text();code=r.json()['code']
 partner={'x-player-id':str(uuid.uuid4()),'x-player-secret':uuid.uuid4().hex+uuid.uuid4().hex[:16]}
 assert api.post(BASE+'/api/garden',headers=partner,data={'op':'join','code':code,'nick':'乙'}).ok
 projects=['farm'] if LABEL=='before' else ['farm','home_land','home_pond','home_cottage','factory','sawmill','brick_kiln','home_final_land','home_landscape','manor_fountain','manor_woodshop']
 assert api.post(BASE+'/api/dev/js',data=FIXTURE.replace('PROJECTS',json.dumps(projects))).ok
 for device,width,height in ([('mobile',390,844)] if '--mobile' in sys.argv else [('desktop',1280,900)]):
  context=browser.new_context(viewport={'width':width,'height':height},timezone_id='Europe/Amsterdam')
  context.add_init_script(f"localStorage.setItem('gamecenter:player',JSON.stringify({json.dumps(player)}));localStorage.setItem('garden:code',{json.dumps(code)});")
  context.add_init_script('''const pauseReview = setInterval(()=>{
    const w=window.garden?.world; if(!w) return;
    clearInterval(pauseReview); window.reviewUpdate=w.update.bind(w); window.reviewDraw=w.draw.bind(w);
    w.update=()=>{};w.draw=()=>{};w.warmUp=async()=>{};w.renderer.shadowMap.enabled=false;w.setQuality(true);
  },10);''')
  page=context.new_page();page.set_default_timeout(180000)
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(BASE+'/garden/?h=12&w=clear&low=1',timeout=180000);page.locator('#loading.gone').wait_for(state='attached',timeout=180000)
  page.evaluate("""()=>{const w=window.garden.world;w.renderer.shadowMap.enabled=false;w.setQuality(true);w.tween=null;}""")
  page.wait_for_timeout(4000)
  page.wait_for_function("window.garden.world.amenities?.group.children.length===2",timeout=90000)
  if LABEL=='after':page.wait_for_function("window.garden.world.pond.hasManorArt && window.garden.world.home.shell?.name === 'cottage_shell' && window.garden.world.pond.currentLevel === 3",timeout=90000)
  if LABEL=='after':page.wait_for_function("window.garden.world.pond.fish.every(f=>!f.fallback.visible)",timeout=90000)
  for kind,x,z in [('woodshop',8,-3.8),('fountain',0,5.5)]:
   point=page.evaluate("""({kind,x,z})=>{const w=window.garden.world;w.controls.target.set(x,.6,z);w.camera.position.set(x+3,4,z+5);w.controls.update();window.reviewUpdate(0);window.reviewDraw();const v=w.amenities.group.children.find(o=>o.userData.amenity===kind).position.clone();v.y=.65;v.project(w.camera);return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2};}""",{'kind':kind,'x':x,'z':z})
   page.mouse.click(point['x'],point['y']);page.wait_for_timeout(400)
   if kind=='woodshop':
    page.locator('#craftPlanter').wait_for()
    page.screenshot(path=str(OUT/'woodshop-interaction-before.png'))
    before=page.evaluate("({wood:window.garden.state.warehouse.stock.wood,pot:window.garden.state.inventory.pot})")
    page.locator('#craftPlanter').click();page.wait_for_timeout(1000)
    after=page.evaluate("({wood:window.garden.state.warehouse.stock.wood,pot:window.garden.state.inventory.pot})")
    assert after['wood']==before['wood']-2 and after['pot']==before['pot']+1,(before,after)
    page.screenshot(path=str(OUT/'woodshop-interaction-after.png'))
    print('craft persisted',before,after,flush=True)
    page.evaluate("document.querySelectorAll('.modal').forEach(e=>e.hidden=true)")
   else:
    assert page.evaluate('window.garden.world.amenities.fountainRunning')==False
    page.evaluate('window.reviewDraw()')
    page.screenshot(path=str(OUT/'fountain-off.png'))
    page.mouse.click(point['x'],point['y']);page.wait_for_timeout(200)
    assert page.evaluate('window.garden.world.amenities.fountainRunning')==True
    page.evaluate('window.reviewDraw()')
    page.screenshot(path=str(OUT/'fountain-on.png'))
    print('fountain on/off click passed',flush=True)
  context.close()
 browser.close()
(OUT/f"{LABEL}-{'mobile' if '--mobile' in sys.argv else 'desktop'}-report.json").write_text(json.dumps({'frames':frames,'errors':errors},indent=2))
assert not errors,errors
