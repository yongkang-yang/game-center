"""Repeatable BD-227 local-only acceptance. Images are kept under ignored work/."""
import json
import uuid
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT = Path('work/bd227/screenshots-final')
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:4321'
frames, errors = [], []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    api = p.request.new_context()
    player = {'id': str(uuid.uuid4()), 'secret': uuid.uuid4().hex + uuid.uuid4().hex[:16]}
    headers = {'x-player-id': player['id'], 'x-player-secret': player['secret']}
    code = api.post(BASE + '/api/garden', headers=headers, data={'op': 'create', 'name': 'Volcano acceptance', 'nick': 'A'}).json()['code']
    assert api.post(BASE + '/api/dev/js', data="g.test=true;g.loc=null;g.weather=null;").ok
    operator = {**headers, 'x-operator-token': 'local-operator-token-dev-only'}
    fixture_code = code
    for device, width, height in [('desktop', 1280, 900), ('mobile', 390, 844)]:
        if device == 'mobile':
            code = api.post(BASE + '/api/garden', headers=headers, data={'op':'create','name':'Volcano acceptance','nick':'A'}).json()['code']
            assert api.post(BASE+'/api/dev/js',data='g.test=true;g.loc=null;g.weather=null;').ok
        ctx = browser.new_context(viewport={'width': width, 'height': height}, timezone_id='Europe/Amsterdam')
        ctx.add_init_script(f"localStorage.setItem('gamecenter:player',JSON.stringify({json.dumps(player)}));localStorage.setItem('garden:code',{json.dumps(code)});")
        page = ctx.new_page()
        page.on('pageerror', lambda e: (errors.append(str(e)), print('PAGE ERROR', str(e), flush=True)))
        requested = []
        page.on('request', lambda r: requested.append(r.url) if '/models/island/' in r.url else None)
        page.goto(BASE + '/garden/?h=12&w=clear', timeout=60000)
        page.wait_for_function('()=>!!window.garden?.world', timeout=60000)
        # SwiftShader shader warm-up can stall independently of scene readiness. Draw fixed frames.
        page.evaluate('''() => {const w=window.garden.world;w.warmUp=async()=>{};window.volcanoUpdate=w.update.bind(w);w.update=()=>{};w.renderer.shadowMap.enabled=false;}''')
        page.wait_for_function('()=>!!window.garden.state',timeout=60000)
        page.add_style_tag(content='.test-tools{display:none!important}')
        page.evaluate("()=>document.getElementById('loading').classList.add('gone')")
        def capture(name, hour, view, close=False):
            page.evaluate('''async ({hour,view,close,mineClose}) => {const w=window.garden.world;await window.garden.refresh(false);w.hourOverride=hour;w.applyTime(true);w.flyTo(view,true);if(close){if(mineClose){w.controls.target.set(-64,1.35,-37);w.camera.position.set(-57,7,-25);}else{w.controls.target.set(-57,1,-35);w.camera.position.set(-45,13,-15);}w.controls.update();}window.volcanoUpdate(0);}''', {'hour': hour, 'view': view, 'close': close, 'mineClose': close and name.startswith('v')})
            page.evaluate('(value)=>window.captureCargo=value',name.startswith('cargo'))
            if view == 'island:resource-volcano':
                page.wait_for_function('''()=>{const w=window.garden.world;window.volcanoUpdate(0);return w.volcanoIsland.models.length>=(window.captureCargo?6:5)}''', timeout=120000)
            page.wait_for_timeout(300)
            facts = page.evaluate('''()=>{const w=window.garden.world;window.volcanoUpdate(0);return {camera:w.camera.position.toArray(),target:w.controls.target.toArray(),models:w.volcanoIsland.models.length,shipModels:w.volcanoIsland.shipModels.length,detail:w.volcanoIsland.detail.visible,drawCalls:w.renderer.info.render.calls,triangles:w.renderer.info.render.triangles};}''')
            page.screenshot(path=str(OUT / f'{device}-{name}.png'), animations='disabled', timeout=120000)
            frames.append({'device': device, 'name': name, **facts})
            (OUT/'report.json').write_text(json.dumps({'frames':frames,'errors':errors},indent=2))
            print(device, name, facts, flush=True)
        capture('baseline-day', 12, 'overview')
        for level in [1, 2, 3]:
            r = api.post(BASE+'/api/garden/operator', headers=operator, data={'op':'cheat','code':code,'cheat':{'kind':'volcano','level':level}})
            assert r.ok, r.text()
            if level == 1:
                capture('built-default-day',12,'overview')
                capture('built-default-night',0,'overview')
                assert not requested, 'No volcano GLBs enter the manor first screen'
            for hour, light in [(12, 'day'), (0, 'night')]:
                capture(f'v{level}-{light}', hour, 'island:resource-volcano')
                capture(f'v{level}-close-{light}', hour, 'island:resource-volcano', True)
        assert api.post(BASE+'/api/garden/operator',headers=operator,data={'op':'cheat','code':code,'cheat':{'kind':'skip','hours':2}}).ok
        capture('cargo-day',12,'island:resource-volcano',True)
        assert any('barrel_props' in url for url in requested)
        # Exercise the discoverable panel and its five independent upgrade cards.
        page.evaluate("() => {document.querySelectorAll('[data-volcano]').forEach(x=>x.remove());window.garden.world.flyTo('island:resource-volcano',true);window.volcanoUpdate(0);}")
        page.locator('[data-need="volcano-island"]').click(timeout=30000)
        assert page.locator('[data-volcano="visit"]').is_visible()
        assert page.get_by_text('原油不是燃油：', exact=False).is_visible()
        page.screenshot(path=str(OUT / f'{device}-panel.png'), timeout=120000)
        page.evaluate("()=>{document.getElementById('info').hidden=true}")
        capture('port-day',12,'island:factory')
        capture('port-night',0,'island:factory')
        page.locator('#btnWarehouse').click()
        page.locator('[data-wh-tab="5"]').click()
        assert page.locator('[data-wh-refinery]').is_visible()
        page.screenshot(path=str(OUT/f'{device}-port-inventory.png'),timeout=120000)
        page.locator('[data-wh-refinery]').click()
        page.locator('[data-industry="rail-refinery"]').click()
        with page.expect_response(lambda r: r.url.endswith('/api/garden') and r.request.method == 'POST' and 'queueFactory' in (r.request.post_data or '')) as queued:
            page.locator('[data-industry="queue:refinery:fuel"]').click()
        assert queued.value.ok
        # Drain the client's serialized action queue beyond optimistic local state.
        assert page.evaluate('async()=>await window.garden.act([])')
        page.wait_for_function('()=>window.garden.state.industry.queues.refinery?.length===1 && document.querySelector(".industry-queue")')
        assert api.post(BASE+'/api/garden/operator',headers=operator,data={'op':'cheat','code':code,'cheat':{'kind':'skip','hours':2}}).ok
        page.evaluate('async()=>{await window.garden.refresh(false);document.getElementById("info").hidden=true;}')
        assert page.evaluate('window.garden.state.warehouse.stock.fuel') == 1
        assert not page.evaluate('window.garden.state.warehouse.stock.crude')
        page.locator('#btnWarehouse').click()
        page.locator('[data-wh-tab="1"]').click()
        page.locator('[data-wh-item="fuel"]').click()
        page.screenshot(path=str(OUT/f'{device}-refined-fuel.png'),timeout=120000)
        page.locator('#warehouseClose').click()
        capture('return-home',12,'overview')
        assert frames[-1]['models'] == 0, 'Island detail is disposed after leaving the region'
        ctx.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'frames':frames,'errors':errors},indent=2))
assert not errors, errors
