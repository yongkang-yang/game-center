"""Local in-memory acceptance frames; screenshots stay in work/, never Git."""
import json
import sys
from PIL import Image
import uuid
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[2] if len(sys.argv) > 2 else 'work/bd-219/screenshots')
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:4321'
FIXTURE = """
g.loc=null; g.weather=null; g.expansion.site=null; g.islands=g.islands.filter(i=>i.theme!=='runway');
g.islands.find(i=>i.id==='home').level=3;
g.expansion.built=['farm','pigsty','barn','factory'].map(project=>({project,at:now-86400000,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)}));
for(const [id,theme,region,x,y,z,level] of [['farm','farm','manor',16.5,-.6,-5.5,3],['factory','factory','industry',-27,.4,-9,1]]) {
 if(!g.islands.some(i=>i.id===id))g.islands.push({id,theme,region,at:{x,y,z},rot:0,level});
}
for(let n=1;n<=COUNT;n++) {
 g.expansion.built.push({project:'runway_'+n,at:now-60000,by:g.members.map(m=>m.id),names:g.members.map(m=>m.nick)});
 g.islands.push({id:'runway-'+n,theme:'runway',region:'airport',at:{x:-70+(n-2)*12,y:0,z:-19},rot:0,level:1});
}
"""
def tap_airport(page, frozen=True):
    point=page.evaluate('''(frozen)=>{const w=window.garden.world;w.flyTo('island:runway-2',true);(frozen?window.originalAirportUpdate:w.update.bind(w))(0);
      const p=w.airport.root.position.clone();p.x+=3;return w.toScreen(p);}''',frozen)
    page.mouse.click(point['x'],point['y'])
selected = sys.argv[1] if len(sys.argv) > 1 else None
report_path = OUT/'report.json'
frames = [f for f in json.loads(report_path.read_text())['frames'] if f['device'] != selected] if selected and report_path.exists() else []
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    api = p.request.new_context()
    player = {'id': str(uuid.uuid4()), 'secret': uuid.uuid4().hex + uuid.uuid4().hex[:16]}
    headers = {'x-player-id': player['id'], 'x-player-secret': player['secret']}
    response = api.post(BASE+'/api/garden', headers=headers, data={'op':'create','name':'云间跑道','nick':'甲'})
    assert response.ok, response.text()
    code = response.json()['code']
    partner={'x-player-id':str(uuid.uuid4()),'x-player-secret':uuid.uuid4().hex+uuid.uuid4().hex[:16]}
    assert api.post(BASE+'/api/garden',headers=partner,data={'op':'join','code':code,'nick':'乙'}).ok
    for device, width, height in [('desktop',1280,900),('mobile',390,844)]:
        if selected and selected != device: continue
        context = browser.new_context(viewport={'width':width,'height':height}, timezone_id='Europe/Amsterdam')
        context.add_init_script(f"localStorage.setItem('gamecenter:player',JSON.stringify({json.dumps(player)}));localStorage.setItem('garden:code',{json.dumps(code)});")
        page = context.new_page()
        requests = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('response', lambda r: requests.append(r.url) if '/models/airport/' in r.url else None)
        assert api.post(BASE+'/api/dev/js',data=FIXTURE.replace('COUNT','0')).ok
        page.goto(BASE+'/garden/?h=12&w=clear',timeout=60000)
        page.locator('#loading.gone').wait_for(state='attached',timeout=90000)
        page.evaluate('''() => {window.originalAirportUpdate=window.garden.world.update.bind(window.garden.world);window.garden.world.update=()=>{};}''')
        def capture(name,count,hour,close,seconds=None):
            assert api.post(BASE+'/api/dev/js',data=FIXTURE.replace('COUNT',str(count))).ok
            page.evaluate('''async ({hour,close,seconds})=>{
              const w=window.garden.world; await window.garden.refresh(false);
              w.hourOverride=hour;w.applyTime(true);w.flyTo(close?'island:runway-2':'overview',true);
              w.airport.previewSeconds=seconds;
              window.originalAirportUpdate(0);
            }''',{'hour':hour,'close':close,'seconds':seconds})
            if close and count==3:
                page.wait_for_function('''()=>{window.originalAirportUpdate(0);return window.garden.world.airport.aircraft.children.length>0;}''',timeout=60000)
            page.wait_for_timeout(500)
            facts=page.evaluate('''()=>{const w=window.garden.world;window.originalAirportUpdate(0);let triangles=0;w.airport.detailed.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3});return {camera:w.camera.position.toArray(),target:w.controls.target.toArray(),detailed:w.airport.root.visible&&w.airport.detailed.visible,lod:w.airport.root.visible&&w.airport.distant.visible,remote:w.toScreen(w.airport.root.position),plane:w.airport.aircraft.visible,triangles,drawCalls:w.renderer.info.render.calls}}''')
            image_path = OUT/f'{device}-{name}.png'
            page.screenshot(path=str(image_path),animations='disabled')
            if close and count == 3:
                image = Image.open(image_path).convert('RGB')
                x,y=round(facts['remote']['x']),round(facts['remote']['y'])
                ground=image.getpixel((x,y));sky=image.getpixel((x,max(0,y-100)))
                assert sum((a-b)**2 for a,b in zip(ground,sky))**.5 > 15, 'runway must be visible, not occluded by the manor sea'

            frames.append({'device':device,'name':name,**facts})
            print(device,name,json.dumps(facts),flush=True)
        capture('baseline-day',0,12,False)
        capture('one-default-day',1,12,False)
        assert not requests, 'airport model must not be requested from the home screen'
        capture('one-close-day',1,12,True)
        capture('one-close-night',1,0,True)
        capture('three-default-day',3,12,False)
        assert not requests, 'unvisited completed runway still must not download models'
        capture('three-default-night',3,0,False)
        capture('three-close-day',3,12,True,112)
        capture('three-close-night',3,0,True,112)
        capture('landing-day',3,12,True,11.9 if device=='mobile' else 11)
        capture('landing-night',3,0,True,11.9 if device=='mobile' else 11)
        page.evaluate("""()=>{const w=window.garden.world;w.setQuality(false);w.hourOverride=12;w.applyTime(true);w.airport.previewSeconds=112;
          const p=w.airport.root.position.clone();p.y+=1;p.z+=4.7;
          const direction=p.clone().set(4,2.5,6).normalize().multiplyScalar(w.camera.aspect<1?28:15);
          w.camera.position.copy(p).add(direction);w.controls.target.copy(p);w.view='overview';w.controls.update();window.originalAirportUpdate(0);
        }""")
        page.wait_for_function("""()=>{window.garden.world.setQuality(false);window.originalAirportUpdate(0);return !!window.garden.world.airport.aircraft.getObjectByName('passenger-plane');}""",timeout=60000)
        page.screenshot(path=str(OUT/f'{device}-aircraft-close-day.png'),animations='disabled')

        page.evaluate('''()=>{const w=window.garden.world;w.airport.previewSeconds=76;w.flyTo('overview',true);window.originalAirportUpdate(0);}''')
        page.screenshot(path=str(OUT/f'{device}-circuit.png'),animations='disabled')
        capture('home-after-visit',3,12,False,112)
        baseline=next(f for f in frames if f['device']==device and f['name']=='baseline-day')
        for f in frames:
            if f['device']==device and 'default' in f['name']:
                # Layout D places the airport west of the port, outside the manor's default framing.
                assert not f['detailed'], 'the home view never builds airport detail geometry'
                assert f['camera']==baseline['camera'] and f['target']==baseline['target'], 'airport must not shrink or move the full Lv3 manor framing'
        assert page.evaluate('window.garden.world.airport.detailed.children.length')==0, 'leaving region releases procedural detail geometry'
        # The airport adds no chip of its own (main's chip rows stay as they were); tapping it opens the memory.
        assert page.locator('[data-need="airport"]').count()==0, 'the airport adds no chip row'
        tap_airport(page)
        page.locator('[data-airport="replay"]').wait_for(state='visible',timeout=10000)
        page.screenshot(path=str(OUT/f'{device}-panel.png'),animations='disabled')
        page.evaluate('''()=>{window.garden.world.airport.previewSeconds=null;}''')
        page.locator('[data-airport="replay"]').click()
        page.evaluate('window.originalAirportUpdate(1.2)')
        assert page.evaluate('window.garden.world.airport.focused')
        context.close()
    # Asset failure and reduced motion are exercised in a fresh JS cache.
    fallback = browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
    fallback.add_init_script(f"localStorage.setItem('gamecenter:player',JSON.stringify({json.dumps(player)}));localStorage.setItem('garden:code',{json.dumps(code)});")
    page=fallback.new_page()
    page.route('**/models/airport/*.glb',lambda route:route.abort())
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(BASE+'/garden/?h=12&low=1',timeout=60000)
    page.locator('#loading.gone').wait_for(state='attached',timeout=90000)
    page.evaluate("""()=>{const w=window.garden.world;w.flyTo('island:runway-2',true);w.update(0);}""")
    page.wait_for_timeout(1000)
    assert page.evaluate('window.garden.world.airport.seconds===112'), 'reduced motion never starts an automatic flight'
    tap_airport(page,False)
    assert page.locator('[data-airport="replay"]').is_visible(), 'failed aircraft must not block the garden or memory controls'
    fallback.close()
    browser.close()
assert not errors, errors
(OUT/'report.json').write_text(json.dumps({'frames':frames,'errors':errors},indent=2))
