// Isolated Chromium regression harness: real notice-center.ts, mock feed/action transport.
// Contains no account, credential, garden snapshot or network request.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ts = require('typescript');
const fs = require('fs');
const assert = require('node:assert/strict');

async function setup(page) {
  await page.setContent(`<button id="outside">outside</button><div id="newsDot"></div><div id="moreDot"></div><button id="boardNotice"></button>
    <div id="newsModal" hidden><h2 id="newsTitle" tabindex="-1">notice</h2><button id="noticeBack" data-notice="home">back</button><span id="noticeCount"></span>
    <nav id="newsTabs"><button data-notice="messages">messages</button><button data-notice="construction">construction</button><button data-notice="memories">memories</button></nav>
    <div id="newsList"></div><button data-close>close</button></div>`);
  const source = fs.readFileSync('games/garden/src/notice-center.ts', 'utf8')
    .replace(/^import .*;\n/gm, '').replace('export function setupNoticeCenter', 'function setupNoticeCenter');
  await page.addScriptTag({ content: ts.transpile(source, { target: ts.ScriptTarget.ES2022 }) });
  await page.evaluate(() => {
    window.entries = Array.from({ length: 24 }, (_, i) => ({ id: String(i), at: Date.now() - i, title: `news${i}`, items: ['item'], category: 'messages' }));
    window.g = { newsRead: { a: [] } };
    window.homeNews = () => entries;
    window.unreadHomeNews = () => entries.filter(e => !g.newsRead.a.includes(e.id));
    window.version = 0;
    window.delayed = false;
    window.n = setupNoticeCenter({
      garden: () => g, me: () => 'a', homeHtml: () => '',
      constructionHtml: () => `<button id="deliver" data-manor="deliver:wood:1">deliver ${version}</button>`,
      act: a => delayed ? new Promise(resolve => { window.finish = () => { g.newsRead.a.push(...a[0].ids); resolve(true); }; })
        : Promise.resolve(g.newsRead.a.push(...a[0].ids)).then(() => true),
      chalk() {}, memos() {}, album() {}, stale: () => false,
    });
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await setup(page);
    await page.evaluate(() => n.open('unread'));
    await page.locator('summary').evaluateAll(es => es.forEach(e => e.click()));
    await page.waitForFunction(() => g.newsRead.a.length === 8);
    await page.locator('[data-news-page="1"]').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.locator('details').evaluateAll(es => es.map(e => e.dataset.newsId)), ['8', '9', '10', '11', '12', '13', '14', '15']);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY');
    console.log('PASS: reading the first unread page does not skip entries; paging retains dialog focus');

    await page.evaluate(() => n.open('construction'));
    await page.locator('#deliver').focus();
    await page.evaluate(() => { version++; n.sync(); });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'deliver');
    console.log('PASS: construction updates preserve focused data-manor action');

    await page.evaluate(() => { entries = [entries[0]]; g.newsRead.a = []; delayed = true; n.open('unread'); });
    await page.locator('summary').click();
    await page.waitForFunction(() => typeof window.finish === 'function');
    await page.locator('[data-notice="messages"]').click();
    await page.locator('summary').click();
    await page.evaluate(() => finish());
    await page.waitForFunction(() => !document.querySelector('.news-new'));
    assert.equal(await page.locator('#noticeCount').innerText(), '都读过啦');
    await page.evaluate(() => { g.newsRead.a = []; n.sync(); });
    assert.equal(await page.locator('.news-new').count(), 1);
    assert.equal(await page.locator('details').evaluate(e => e.open), true);
    console.log('PASS: in-flight read navigation updates current badges; rollback restores badge without collapsing details');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
