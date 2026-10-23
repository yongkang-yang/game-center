"""Fixed-camera BD-214 comparison; all review images and reports stay in work/."""
import json
import shutil
import sys
import uuid
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv)>1 else 'http://localhost:4321'
LABEL = sys.argv[2] if len(sys.argv)>2 else 'after'
OUT = Path('work/bd214/screenshots'); OUT.mkdir(parents=True,exist_ok=True)
FIXTURE = """
g.loc=null;g.weather=null;g.problems=[];g.happenings=[];g.lastTick=now;g.expansion.site=null;g.islands.find(i=>i.id==='home').level=1;
g.expansion.built=PROJECTS.map(project=>({project,at:now-86400000,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)}));
if(!g.islands.some(i=>i.id==='farm'))g.islands.push({id:'farm',theme:'farm',region:'manor',level:1,at:{x:16.5,y:-.6,z:-5.5},rot:0});
g.fish=['kohaku','sanke','ogon','ryukin','guppy','betta','angel'].map((kind,i)=>({id:'review-'+i,kind,at:now-86400000,by:g.members[0].id}));g.fedUntil=now+86400000;
"""
baseline_path=OUT/'before-report.json'
baseline=json.loads(baseline_path.read_text())['frames'] if LABEL=='after' and baseline_path.exists() else []
frames=[]; errors=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome') or '/opt/google/chrome/chrome',args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 api=p.request.new_context()
 player={'id':str(uuid.uuid4()),'secret':uuid.uuid4().hex+uuid.uuid4().hex[:16]}
 headers={'x-player-id':player['id'],'x-player-secret':player['secret']}
 r=api.post(BASE+'/api/garden',headers=headers,data={'op':'create','name':'云边的家','nick':'甲'});assert r.ok,r.text();code=r.json()['code']
 partner={'x-player-id':str(uuid.uuid4()),'x-player-secret':uuid.uuid4().hex+uuid.uuid4().hex[:16]}
 assert api.post(BASE+'/api/garden',headers=partner,data={'op':'join','code':code,'nick':'乙'}).ok
 projects=['farm'] if LABEL=='before' else ['farm','home_land','home_pond','home_cottage','factory','sawmill','brick_kiln','home_final_land','home_landscape']
 assert api.post(BASE+'/api/dev/js',data=FIXTURE.replace('PROJECTS',json.dumps(projects))).ok
 for device,width,height in [('desktop',1280,900),('mobile',390,844)]:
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
  if LABEL=='after':page.wait_for_function("window.garden.world.pond.hasManorArt && window.garden.world.home.shell?.name === 'cottage_shell' && window.garden.world.pond.currentLevel === 3",timeout=90000)
  if LABEL=='after':page.wait_for_function("window.garden.world.secondaryCottage.group.children.length === 1 && window.garden.world.pond.fish.every(f=>!f.fallback.visible)",timeout=90000)
  for hour in [12,0]:
   for view in ['overview','cottage','pond','guest']:
    # The same camera is used before/after, independently of automatic framing.
    fixed=next((f for f in baseline if f['name']==f'before-{device}-{view}-'+('day' if hour else 'night')),None)
    facts=page.evaluate("""({hour,view,portrait,fixed})=>{const w=window.garden.world;w.hourOverride=hour;w.applyTime(true);w.tween=null;
     const target=view==='guest'?[-1.2,1,-6]:view==='cottage'?[-5.4,1.4,-2.1]:view==='pond'?[-5,.1,4]:[2,.4,-.3];
     const offset=view==='overview'?[21,13,30]:view==='guest'?[4,3.5,8]:view==='cottage'?[5,4,10]:[4,7,9];
     const scale=portrait?(view==='overview'?1.7:1.6):1;
     w.controls.maxDistance=200;w.controls.target.set(...(fixed?fixed.target:target));if(fixed)w.camera.position.set(...fixed.camera);else w.camera.position.set(target[0]+offset[0]*scale,target[1]+offset[1]*scale,target[2]+offset[2]*scale);w.controls.update();window.reviewUpdate(0);window.reviewDraw();
     return {camera:w.camera.position.toArray(),target:w.controls.target.toArray(),home:w.home.group.position.toArray(),pond:w.pond.group.position.toArray(),pondScale:w.pond.group.scale.toArray(),terrain:w.homeTerrainLevel??1,bridges:w.bridgesKey,fish:w.pond.fish.map(f=>({kind:f.kind,loaded:f.fallback?!f.fallback.visible:false})),calls:w.renderer.info.render.calls};} """,{'hour':hour,'view':view,'portrait':width<500,'fixed':fixed})
    name=f'{LABEL}-{device}-{view}-'+('day' if hour else 'night')
    page.screenshot(path=str(OUT/f'{name}.png'),animations='disabled',timeout=180000)
    frames.append({'name':name,**facts});print(name,flush=True)
  if LABEL=='after':
   page.evaluate("window.garden.openNotices('construction')")
   page.screenshot(path=str(OUT/f'{LABEL}-{device}-progress.png'),animations='disabled',timeout=180000)
   for auto_hour in [12,0]:
    page.evaluate("""(hour)=>{document.querySelectorAll('[id$=Modal]').forEach(e=>e.hidden=true);const w=window.garden.world;w.hourOverride=hour;w.applyTime(true);w.flyTo('overview',true);window.reviewUpdate(0);window.reviewDraw();}""",auto_hour)
    page.screenshot(path=str(OUT/(f'{LABEL}-{device}-automatic-overview-'+('day' if auto_hour else 'night')+'.png')),animations='disabled',timeout=180000)
  context.close()
 browser.close()
(OUT/f'{LABEL}-report.json').write_text(json.dumps({'frames':frames,'errors':errors},indent=2))
assert not errors,errors
