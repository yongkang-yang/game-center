"""Local-only acceptance for operator test gardens (in-memory dev server; no production data).

From ?operator, create a test garden; it opens as a normal garden with the 测试工具 panel; the panel's
shortcuts fill petals and the warehouse, build expansions straight away and skip time.
    npm run build && npm run dev:garden:local
    python3 games/garden/scripts/check-test-garden.py [out.png]
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:4321'
CHROME = os.environ.get('CHROME_PATH', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
TOKEN = os.environ.get('GARDEN_OPERATOR_TOKEN') or 'local-operator-token-dev-only'


async def main(out):
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True, args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        ctx = await browser.new_context(viewport={'width': 1280, 'height': 900})
        await ctx.add_init_script(f"localStorage.setItem('garden:operator-token', {json.dumps(TOKEN)})")
        page = await ctx.new_page(); page.set_default_timeout(180000)
        errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(BASE + '/garden/?operator&low=1', wait_until='domcontentloaded')
        await page.get_by_role('button', name='新建测试花园', exact=False).click()
        await page.wait_for_url('**/garden/')
        await page.wait_for_function('window.garden?.state?.test === true && document.querySelector("#loading").classList.contains("gone")')
        await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
        t0 = await page.evaluate('garden.state ? Date.now() : 0')

        async def press(label):
            await page.get_by_role('button', name=label, exact=True).click()
            await page.wait_for_timeout(1500)

        await press('补满花瓣'); await press('装满仓库')
        for _ in range(4): await press('直接建成下一个扩建')
        await press('时间 +1 天')
        await page.wait_for_function('garden.state.testSkew === 86400000 && garden.state.expansion.built.length === 4', timeout=60000)
        state = await page.evaluate('({petals: garden.state.petals, built: garden.state.expansion.built.map(b=>b.project), islands: garden.state.islands.map(i=>i.id), level: garden.state.warehouse.level, skew: garden.state.testSkew})')
        if out:
            await page.evaluate("garden.world.flyTo('overview',true)"); await page.wait_for_timeout(2500)
            await page.screenshot(path=out)
        assert state['petals'] >= 99_000, state
        assert state['built'][:4] == ['farm', 'pigsty', 'barn', 'factory'], state
        assert 'farm' in state['islands'] and 'factory' in state['islands'], state
        assert state['level'] == 3 and state['skew'] == 24 * 3600_000, state
        assert not errors, errors
        print('test garden:', state)
        await browser.close()


asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else None))
