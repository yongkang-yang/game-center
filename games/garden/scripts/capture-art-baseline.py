"""Fixed-camera art comparison captures for the main island (BD-294).

Runs against the isolated local memory server only (npm run build && npm run dev:garden:local);
it never touches production data. The same fixture, cameras, hours, weather and quality settings
are used for every run so before/after images are directly comparable.

    python3 games/garden/scripts/capture-art-baseline.py --out work/art/before
    # weather and season sets use the game's own preview overrides (?w=<kind>, ?month=<1-12>)
    python3 games/garden/scripts/capture-art-baseline.py --out work/art/before-rain --weather rain --only overview closeup --hours day night
    python3 games/garden/scripts/capture-art-baseline.py --out work/art/before-winter --month 1 --only overview --hours day
"""
import argparse, asyncio, json, os, pathlib
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:4321'
CHROME = os.environ.get('CHROME_PATH', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
if not os.path.exists(CHROME):
    CHROME = '/usr/bin/chromium'

# A lived-in manor: every bed planted with a mix of starter flowers at full bloom,
# the farm and factory expansions finished. Layout is deterministic.
FIXTURE = """
const sp=['daisy','tulip','lavender','lily','hydrangea','rose','sunflower'];
g.plots=g.plots.map((_,i)=>({species:sp[i%sp.length],seed:i*7+3,plantedAt:now-30*86400000,plantedBy:g.members[0].id,
  growth:9999,updatedAt:now,wateredUntil:now+3600000,rate:1}));
g.expansion.site=null;
g.expansion.built=['farm','pigsty','barn','factory','sawmill','brick_kiln','glass_workshop']
  .map(project=>({project,at:now-86400000,by:[g.members[0].id],names:['A']}));
if(!g.islands.some(i=>i.id==='farm'))g.islands.push({id:'farm',theme:'farm',region:'manor',at:{x:16.5,y:-.6,z:-5.5},rot:0,level:3});
if(!g.islands.some(i=>i.id==='factory'))g.islands.push({id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});
g.loc=null;
"""

# Frame the union of objects tagged userData.industry in `ids`, from an offset (dx, dy, dz) in metres.
# Frame the union of meshes tagged userData.industry in `ids` (or named in it), from an offset (dx, dy, dz)
# in metres. Industry models load lazily once the camera is there, so wait until they are in the scene.
FOCUS = ("(async()=>{const w=garden.world;w.flyTo('island:factory',true);const ids=%s;const T=w.camera.position.constructor;"
         "const box=()=>{const lo=new T(1e9,1e9,1e9),hi=new T(-1e9,-1e9,-1e9);"
         "let named=0;w.scene.traverse(o=>{const byName=ids.includes(o.name);if(byName&&named++)return;if(o.isMesh&&o.visible&&(ids.includes(o.userData.industry)||byName)){o.updateWorldMatrix(true,false);o.geometry.computeBoundingBox();"
         "const b=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);lo.min(b.min);hi.max(b.max);}});return lo.x>1e8?null:[lo,hi]};"
         "const real=()=>{let n=0;w.scene.traverse(o=>{if(o.isMesh&&o.visible&&/-body$/.test(o.name)&&(ids.includes(o.userData.industry)||ids.includes(o.name)))n++;});return n};"
         "for(let i=0;i<60;i++){if(real())break;await new Promise(r=>setTimeout(r,500));}"
         "const b=box();if(!b)return;const c=b[0].clone().add(b[1]).multiplyScalar(.5);w.controls.target.copy(c);"
         "w.camera.position.set(c.x+%s,c.y+%s,c.z+%s);w.controls.update();})()")

VIEWS = {
    'overview': "garden.world.flyTo('overview',true)",
    'beds': "garden.world.flyTo('garden',true)",
    'cottage': "garden.world.flyTo('cottage',true)",
    # A low close-up across the beds toward the pond: trees, flowers, rocks and path surface together.
    # The island rim from just outside the edge: moss, rocks and vines on the cliff.
    'rim': "(()=>{const w=garden.world;w.flyTo('overview',true);w.camera.position.set(14,2.2,12.5);"
           "w.controls.target.set(6.2,-0.7,5.2);w.controls.update()})()",
    # Distant lighthouse islet and the factory island, for checking that later additions share the style.
    'lighthouse': "garden.world.flyTo('lighthouse',true)",
    # Layout D: the industrial port and the lighthouse behind the main island's left, the rail to 南天门.
    'port': "(()=>{const w=garden.world;w.flyTo('overview',true);w.camera.position.set(2,13,18);"
            "w.controls.target.set(-18,-1,-10);w.controls.update()})()",
    'gate': "(()=>{const w=garden.world;w.flyTo('overview',true);w.camera.position.set(-6.5,3.0,1.5);"
            "w.controls.target.set(-11.5,0.9,-4.0);w.controls.update()})()",
    'factory': "(()=>{const w=garden.world;w.flyTo('island:factory',true)})()",
    'farm': "(()=>{const w=garden.world;w.flyTo('island:farm',true)})()",
    # Close views of the supplied industry models, aimed at each model's actual bounding box in the scene.
    'factories': FOCUS % ("['factory:sawmill','factory:glass_workshop','factory:brick_kiln']", 4.5, 3.2, 5.5),
    'sawmill': FOCUS % ("['factory:sawmill']", 3.2, 2.2, 4.4),
    'glass': FOCUS % ("['factory:glass_workshop']", 3.2, 2.2, 4.4),
    'station': FOCUS % ("['train-station-body']", 3.0, 1.6, 3.6),
    'train': FOCUS % ("['locomotive-body']", 2.2, 1.0, 2.6),
    'closeup': "(()=>{const w=garden.world;w.flyTo('garden',true);const t=w.controls.target;"
               "w.camera.position.set(t.x+5.5,t.y+4.2,t.z+8.5);w.controls.update()})()",
}
HOURS = {'day': 12, 'golden': 18.2, 'night': 22}


async def settle(page, frames: int = 3):
    await page.evaluate('(n)=>new Promise(r=>{let k=0;const f=()=>{if(++k>=n)r();else requestAnimationFrame(f)};requestAnimationFrame(f)})', frames)


async def main(out: pathlib.Path, only: list[str] | None, weather: str, month: int | None, hours: list[str] | None):
    out.mkdir(parents=True, exist_ok=True)
    frames, errors = [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True,
                                          args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'])
        context = await browser.new_context(viewport={'width': 1280, 'height': 900}, device_scale_factor=1)
        await context.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        page = await context.new_page()
        page.set_default_timeout(180000)  # heavy weather effects load slowly under software rendering
        page.on('pageerror', lambda e: errors.append(str(e)))
        query = f'?h=12&w={weather}&low=1' + (f'&month={month}' if month else '')
        await page.goto(BASE + '/garden/' + query, wait_until='domcontentloaded', timeout=120000)
        await page.locator('#cName').fill('Art baseline')
        await page.locator('#cNick').fill('A')
        await page.locator('#createForm button').dispatch_event('click')
        await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")', timeout=120000)
        r = await page.request.post(BASE + '/api/dev/js', data=FIXTURE)
        assert r.ok, await r.text()
        await page.evaluate('garden.refresh()')
        await page.wait_for_timeout(2500)
        await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
        for device, w, h in [('desktop', 1280, 900), ('mobile', 390, 844)]:
            await page.set_viewport_size({'width': w, 'height': h})
            await page.evaluate('(low)=>garden.world.setQuality(low)', device == 'mobile')
            await page.wait_for_timeout(600)
            for view, js in VIEWS.items():
                if only and view not in only:
                    continue
                for period, hour in HOURS.items():
                    if hours and period not in hours:
                        continue
                    await page.evaluate(js)
                    await page.evaluate('(h)=>{garden.world.hourOverride=h;garden.world.applyTime(true)}', hour)
                    # Software rendering can take over a second per frame: wait for fresh frames, not wall time.
                    await settle(page)
                    name = f'{device}-{view}-{period}.png'
                    await page.screenshot(path=str(out / name))
                    cam = await page.evaluate('({position:garden.world.camera.position.toArray(),target:garden.world.controls.target.toArray(),fov:garden.world.camera.fov})')
                    frames.append({'file': name, 'viewport': [w, h], 'hour': hour, 'lowQuality': device == 'mobile', 'camera': cam})
                    print(name, flush=True)
        (out / 'frames.json').write_text(json.dumps({'frames': frames, 'browserErrors': errors, 'weather': weather, 'month': month,
                                                     'note': 'Software-rendered headless Chromium; not a device performance measurement.'}, indent=2))
        await browser.close()


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--out', default='work/art/before')
    ap.add_argument('--only', nargs='*', choices=list(VIEWS))
    ap.add_argument('--hours', nargs='*', choices=list(HOURS))
    # BD-334: partly/cloudy are switched off and no longer valid --weather values (they used to be: 'clear, partly, cloudy, ...')
    ap.add_argument('--weather', default='clear', help='clear, fog, drizzle, rain, heavy, thunder, snow, sleet, hail')
    ap.add_argument('--month', type=int, help='Force a calendar month (1-12) to preview seasons')
    a = ap.parse_args()
    asyncio.run(main(pathlib.Path(a.out), a.only, a.weather, a.month, a.hours))
