"""Capture BD-232 using only the local in-memory API; review PNGs stay in work/."""
import argparse
import asyncio
import json
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[3]
BASE = 'http://127.0.0.1:4321'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('stage', choices=['before', 'after'])
parser.add_argument('--home-level', type=int, choices=[1, 2, 3], default=1)
parser.add_argument('--only-level', type=int, choices=[1, 2, 3])
parser.add_argument('--only-view', choices=['overview', 'gate'])
parser.add_argument('--only-device', choices=['desktop', 'mobile'])
parser.add_argument('--finish-matrix', action='store_true', help='Warm the train and complete final targeted captures in one session')
options = parser.parse_args()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path='/usr/bin/chromium', headless=True,
            args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        page = await browser.new_page(viewport={'width': 1280, 'height': 900})
        page.set_default_timeout(120000)
        errors, requests = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url) if '/models/gate/' in r.url else None)
        await page.route('https://fonts.googleapis.com/**', lambda r: r.abort())
        await page.goto(BASE + '/garden/?h=12&w=clear&month=6&low=1', wait_until='domcontentloaded')
        await page.wait_for_function('window.garden && document.querySelector("#loading").classList.contains("gone")')
        assert not requests, 'Gate models must not enter the initial loading set'
        name = 'Gate review final'
        await page.locator('#cName').fill(name)
        await page.locator('#cNick').fill('Review')
        await page.locator('#createForm button').dispatch_event('click')
        await page.wait_for_function('garden.state && document.querySelector("#loading").classList.contains("gone")')
        await page.evaluate('''() => {
            const w = garden.world; w.reviewDraw = w.draw.bind(w); w.draw = () => {};
            w.renderer.shadowMap.enabled = false;
        }''')
        await page.request.post(BASE + '/api/dev/js', data="""
            if (g.name === 'Gate review final') {
                g.expansion.site = null;
                g.expansion.built = ['factory','sawmill'].map(project => ({project,at:now-86400000,by:[g.members[0].id],names:['Review']}));
                g.islands = g.islands.filter(i => i.id !== 'factory');
                g.islands.push({id:'factory',theme:'factory',region:'industry',at:{x:-27,y:.4,z:-9},rot:0,level:1});
                g.loc = null; g.railway.enabled = true; g.railway.at = 'home'; g.railway.level = 1;
            }
        """)
        await page.evaluate('garden.refresh()')
        await page.wait_for_timeout(700)
        levels = [options.only_level] if options.only_level else [1] if options.stage == 'before' else [1, 2, 3]
        views = [options.only_view] if options.only_view else ['overview', 'gate']
        cases = [(options.home_level, device, levels, views) for device in ['desktop', 'mobile']
                 if not options.only_device or options.only_device == device]
        if options.finish_matrix:
            cases = [(1, 'desktop', [3], ['gate']), (1, 'mobile', [1,2,3], ['overview','gate']),
                     (2, 'desktop', [3], ['gate']), (3, 'desktop', [3], ['gate'])]
        for home, device, tiers, viewpoints in cases:
            out = ROOT / 'work/bd232' / (options.stage if home == 1 else f'{options.stage}-home{home}')
            out.mkdir(parents=True, exist_ok=True)
            await page.request.post(BASE + '/api/dev/js', data=f"if(g.name==='Gate review final')g.islands.find(i=>i.id==='home').level={home};")
            await page.evaluate('garden.refresh()')
            await page.wait_for_function('(level) => garden.state.islands.find(i=>i.id==="home").level===level', arg=home)
            width, height = (1280, 900) if device == 'desktop' else (390, 844)
            await page.set_viewport_size({'width': width, 'height': height})
            frames = []
            for level in tiers:
                await page.evaluate('''([level, mobile]) => {
                    const w = garden.world; w.setQuality(mobile); w.renderer.shadowMap.enabled = false;
                    if (w.railway.gate) w.railway.gate.previewLevel = level;
                    w.railway.previewDistance = null; w.railway.previewCargo = 'plank';
                    // Warm the existing train models in this local-only fixture before comparing the gate.
                    w.railway.visited = true; w.railway.key = '';
                    document.querySelectorAll('.modal').forEach(e => e.hidden = true);
                }''', [level, device == 'mobile'])
                for view in viewpoints:
                    await page.evaluate('''([view, mobile]) => {
                        const w = garden.world; w.flyTo('overview', true);
                        if (view === 'gate') {
                            w.camera.position.set(-3.5,5,6); w.controls.target.set(-11.4,1,-3.9);
                            if (mobile) { const off=w.camera.position.clone().sub(w.controls.target); w.camera.position.copy(w.controls.target).addScaledVector(off,1.9); }
                            w.controls.update();
                        }
                        w.update(0);
                    }''', [view, device == 'mobile'])
                    await page.wait_for_function('''() => {
                        const w=garden.world; w.update(0);
                        return w.railway.cars.children.length > 0 && w.railway.cars.children.every(c=>c.userData.modelReady);
                    }''')
                    await page.wait_for_timeout(1000)
                    for period, hour in [('day', 12), ('night', 22)]:
                        await page.evaluate('''hour => {
                            const w=garden.world; w.hourOverride=hour; w.applyTime(true); w.update(0); w.reviewDraw();
                        }''', hour)
                        file = f'{device}-lv{level}-{view}-{period}.png'
                        await page.screenshot(path=str(out / file), timeout=120000)
                        metadata = await page.evaluate('''() => ({
                            camera:{position:garden.world.camera.position.toArray(),target:garden.world.controls.target.toArray()},
                            detail:garden.world.railway.gate?.group.userData.detail ?? null,
                            trainModelsReady:garden.world.railway.cars.children.every(c=>c.userData.modelReady)
                        })''')
                        frames.append({'file': file, **metadata})
                        print(f'home{home} {file}', flush=True)
            matrix = out / 'matrix.json'
            if matrix.exists():
                changed = {f['file'] for f in frames}
                frames = [f for f in json.loads(matrix.read_text())['frames'] if f['file'] not in changed] + frames
            matrix.write_text(json.dumps({'frames': frames, 'homeSaveLevel': home, 'homeTerrainLevel': 1,
                'errors': errors, 'requests': requests,
                'note': 'Local memory API. June/clear, noon and 22h. Software rendering, single frames, shadows disabled; no physical-device FPS claim. Renderer still draws homeOutline(1).'}, indent=2))
        assert not errors, errors
        await browser.close()

asyncio.run(main())
