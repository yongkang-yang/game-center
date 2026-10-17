"""Fixed-state screenshots of the garden's HUD and panels (local dev server only; no production data).

Creates an operator test garden, fills petals and the warehouse, builds the first expansions, then
captures the dock, the top-right buttons, the notice center pages, the keepsake album, the warehouse,
the shop's expansion tab and the camera popover, on desktop and at a 390px phone width.
    npm run build && npm run dev:garden:local
    python3 games/garden/scripts/capture-ui-panels.py work/ui/after
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:4321'
CHROME = os.environ.get('CHROME_PATH', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
TOKEN = os.environ.get('GARDEN_OPERATOR_TOKEN') or 'local-operator-token-dev-only'
VIEWS = os.environ.get('VIEWS', 'home,messages,construction,memories,album').split(',')
SIZES = {'desktop': (1280, 800), 'mobile': (390, 844)}


async def settle(page, ms=700):
    await page.wait_for_timeout(ms)
    await page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')


async def main(out):
    os.makedirs(out, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True, args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        ctx = await browser.new_context(viewport={'width': 1280, 'height': 800})
        await ctx.add_init_script(f"localStorage.setItem('garden:operator-token', {json.dumps(TOKEN)})")
        page = await ctx.new_page(); page.set_default_timeout(180000)
        errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(BASE + '/garden/?operator&low=1&h=11', wait_until='domcontentloaded')
        await page.get_by_role('button', name='新建测试花园', exact=False).click()
        await page.wait_for_url('**/garden/**')
        await page.wait_for_function('window.garden?.state?.test === true && document.querySelector("#loading").classList.contains("gone")')
        await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true)')
        for label in ['补满花瓣', '装满仓库', '直接建成下一个扩建', '直接建成下一个扩建']:
            await page.get_by_role('button', name=label, exact=True).click()
            await page.wait_for_timeout(1500)
        # hide the operator test panel so it does not cover the dock in screenshots
        await page.evaluate("document.querySelectorAll('.test-tools').forEach(e => e.style.display = 'none')")

        async def shot(name):
            await settle(page)
            await page.screenshot(path=f'{out}/{name}.png')

        async def close_all():
            await page.keyboard.press('Escape')
            await page.evaluate('document.querySelectorAll(".modal").forEach(e=>e.hidden=true); garden.setTool("look")')

        for size, (w, h) in SIZES.items():
            await page.set_viewport_size({'width': w, 'height': h})
            await page.evaluate("garden.world.flyTo('overview', true)")
            await settle(page, 2500)
            await shot(f'{size}-hud')
            await page.evaluate("garden.world.flyTo('cottage', true)")
            await settle(page, 2500)
            await shot(f'{size}-board')
            for view in VIEWS:
                if view == 'album' and os.environ.get('LEGACY'):
                    await page.evaluate('garden.openAlbum()')
                else:
                    await page.evaluate(f"garden.openNotices({json.dumps(view)})")
                await shot(f'{size}-notice-{view}')
                await close_all()
            await page.evaluate("document.getElementById('btnWarehouse').click()")
            await shot(f'{size}-warehouse')
            await close_all()
            await page.evaluate("garden.openShop('land')")
            await shot(f'{size}-shop-land')
            await close_all()
            await page.evaluate("document.getElementById('btnCam').click()")
            await shot(f'{size}-camera')
            await page.mouse.click(5, h // 2)
            await page.evaluate("garden.setTool(document.querySelector('[data-tool=grow]') ? 'grow' : 'plant')")
            await shot(f'{size}-grow')
            await close_all()
        print('ui captures written to', out, 'errors:', errors)
        await browser.close()


asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else 'work/ui'))
