"""Local-only acceptance for the operator view (in-memory dev server; no production data).

A member creates a garden; the operator opens it read-only from ?operator, waters and plants in the page;
the server copy must be unchanged except for the recorded visit, and the member must be told on next load.
    npm run build && npm run dev:garden:local
    python3 games/garden/scripts/check-operator-view.py
"""
import asyncio, json, os
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:4321'
CHROME = os.environ.get('CHROME_PATH', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome')
TOKEN = os.environ.get('GARDEN_OPERATOR_TOKEN') or 'local-operator-token-dev-only'


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, headless=True, args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        errors = []
        # 1. a member creates a garden
        member = await browser.new_context(viewport={'width': 1280, 'height': 900})
        page = await member.new_page(); page.set_default_timeout(180000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(BASE + '/garden/?low=1', wait_until='domcontentloaded')
        await page.locator('#cName').fill('运营测试花园'); await page.locator('#cNick').fill('甲')
        await page.locator('#createForm button').dispatch_event('click')
        await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")')
        code = await page.evaluate("localStorage.getItem('garden:code')")
        before = await page.evaluate('JSON.stringify({plots: garden.state.plots, petals: garden.state.petals, signs: garden.state.signs})')

        # 2. the operator opens it from ?operator, in a separate browser profile with its own saved garden key
        op = await browser.new_context(viewport={'width': 1280, 'height': 900})
        await op.add_init_script(f"localStorage.setItem('garden:operator-token', {json.dumps(TOKEN)}); localStorage.setItem('garden:code', 'MINE00')")
        opage = await op.new_page(); opage.set_default_timeout(180000)
        opage.on('pageerror', lambda e: errors.append(str(e)))
        opage.on('dialog', lambda d: asyncio.ensure_future(d.accept('检查花圃显示问题')))
        await opage.goto(BASE + '/garden/?operator&low=1', wait_until='domcontentloaded')
        await opage.get_by_role('button', name=f'运营测试花园 · {code}', exact=False).click()
        await opage.wait_for_function('window.garden?.state?.name === "运营测试花园"')
        banner = await opage.locator('.operator-banner').inner_text()
        # act in the page: plant and water a plot (applies locally only)
        ok = await opage.evaluate("garden.act([{op:'plant', plot:0, species:'daisy'}])")
        sandbox = await opage.evaluate('garden.state.plots[0]?.species')
        kept_code = await opage.evaluate("localStorage.getItem('garden:code')")

        # 3. the server copy is unchanged; the member is told on next load and acknowledges
        await page.reload(wait_until='domcontentloaded')
        await page.wait_for_function('window.garden?.state && document.querySelector("#loading").classList.contains("gone")')
        # The member is told (a toast, then 'ackOperatorViews'): either on this load or on an earlier poll.
        await page.wait_for_function("garden.state.operatorViews.length === 1 && garden.state.operatorViews[0].seenBy.length === 1")
        after = await page.evaluate('JSON.stringify({plots: garden.state.plots, petals: garden.state.petals, signs: garden.state.signs})')
        views = await page.evaluate('garden.state.operatorViews')

        assert '不会保存' in banner, banner
        assert ok and sandbox == 'daisy', (ok, sandbox)
        assert kept_code == 'MINE00', kept_code
        assert after == before, 'operator actions must not reach the server'
        assert len(views) == 1 and views[0]['reason'] == '检查花圃显示问题', views
        assert not errors, errors
        print('operator view: recorded with reason, member notified and acknowledged, sandbox actions never saved, own garden key untouched')
        await browser.close()


asyncio.run(main())
