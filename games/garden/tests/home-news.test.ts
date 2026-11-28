import assert from 'node:assert/strict';
import { newGarden, join, normalize, applyAll, boardToday, PROJECTS, HOUR } from '../src/sim';
import { homeNews, unreadHomeNews, readHomeNews } from '../src/home-news';
import { setupNoticeCenter } from '../src/notice-center';
import { memberView } from '../../../lib/garden-mysteries';
import { update, type Sql } from '../../../lib/garden-store';
import { applyStoryRequest } from '../../../lib/garden-stories';

const now = Date.parse('2026-10-16T12:00:00Z');
const g = newGarden('Home', { id: 'a', nick: '甲' }, now);
join(g, { id: 'b', nick: '乙' }, now);
delete g.newsRead; delete g.homeMemories;
normalize(g, now);
assert.deepEqual(g.newsRead, {});
assert.deepEqual(g.homeMemories, []);
assert.deepEqual(homeNews(g, 'outsider'), []);
assert.equal(readHomeNews(g, 'outsider', []), false);
assert.equal(homeNews(g, 'a').filter(e => e.category === 'messages')[0].id, `release:${(await import('../src/changelog')).LATEST_CHANGE}`, 'same-day releases keep editorial newest-first order');
const release = homeNews(g, 'a').find(e => e.category === 'messages')!;
applyAll(g, [{ op: 'readHomeNews', ids: [release.id] }], 'a', now);
assert.ok(!unreadHomeNews(g, 'a').some(e => e.id === release.id));
assert.ok(unreadHomeNews(g, 'b').some(e => e.id === release.id));
assert.deepEqual(Object.keys(memberView(g, 'b').newsRead!), ['b']);
assert.ok(!JSON.stringify(homeNews(g, 'a')).includes('玻璃坊'));
assert.ok(!homeNews(g, 'a').some(e => e.id.startsWith('built:')));
assert.throws(() => applyAll(g, [{ op: 'readHomeNews', ids: ['built:factory:1'] }], 'a', now), /暂时无法阅读/);
assert.throws(() => applyAll(g, [{ op: 'readHomeNews', ids: [release.id] }], 'outsider', now));
assert.throws(() => applyAll(g, [{ op: 'readHomeNews', ids: null as never }], 'a', now));
// No news API ever derives content from a personal quest, its receipts, or partner story prose.
const view = memberView(g, 'b');
assert.deepEqual(homeNews(g, 'a'), homeNews(view, 'b'));

// Complete through the real construction rules, including both stones and all materials.
g.memos = [{ id: 'together', title: '在一起', date: '2026-10-01', kind: 'together' }];
g.petals = 999; g.warehouse.stock = { wood: 999, stone: 999 };
applyAll(g, [{ op: 'layStone', project: 'farm' }], 'a', now);
applyAll(g, [{ op: 'layStone', project: 'farm' }], 'b', now);
const farm = PROJECTS.find(p => p.id === 'farm')!;
applyAll(g, [{ op: 'deliver', what: 'petals', n: farm.petals }, ...Object.entries(farm.materials).map(([what, n]) => ({ op: 'deliver' as const, what: what as 'wood', n: n! }))], 'a', now);
assert.ok(g.expansion.site?.readyAt);
assert.ok(!homeNews(g, 'a').some(e => e.id.startsWith('built:')), 'work in progress is not a completed memory');
applyAll(g, [], 'b', now + farm.hours * HOUR);
const built = homeNews(g, 'a').find(e => e.id.startsWith('built:'))!;
assert.equal(built.category, 'memories');
assert.ok(built.items.join(' ').includes('甲 和 乙'));
assert.ok(unreadHomeNews(g, 'a').some(e => e.id === built.id));
applyAll(g, [{ op: 'readHomeNews', ids: [built.id] }], 'a', now + farm.hours * HOUR);
assert.ok(!unreadHomeNews(g, 'a').some(e => e.id === release.id));
assert.ok(unreadHomeNews(g, 'a').some(e => e.category === 'messages'), 'reading a completion cannot clear releases');
assert.ok(unreadHomeNews(g, 'b').some(e => e.id === built.id));
assert.deepEqual(boardToday(g, now + farm.hours * HOUR), {
  small: '在一起', big: '第 17 天', sub: '', theme: 'plain', fireworks: false, together: 17, events: [],
});

// Records credit the stored opener without implying the partner opened a subproject.
{
  const manor = structuredClone(g);
  manor.expansion.built.push(
    { project: 'home_cottage', at: now + 2 * HOUR, by: ['a'], names: ['甲'] },
    { project: 'home_pond', at: now + 3 * HOUR, by: [], names: [] },
  );
  const records = homeNews(manor, 'a');
  assert.equal(records.find(e => e.id === `built:home_cottage:${now + 2 * HOUR}`)?.items[0], '甲发起的小屋扩建完工了。');
  assert.equal(records.find(e => e.id === `built:home_pond:${now + 3 * HOUR}`)?.items[0], '池塘扩建完工了。');
}

// Failed batches roll back reads; transport replay cannot clobber the partner's read set.
const before = structuredClone(g.newsRead);
assert.throws(() => applyStoryRequest(g, [{ op: 'readHomeNews', ids: [built.id] }, { op: 'layStone', project: 'glass_workshop' }], 'b', 'rollback-read-00001', now));
assert.deepEqual(g.newsRead, before);
applyStoryRequest(g, [{ op: 'readHomeNews', ids: [built.id] }], 'b', 'read-replay-000001', now);
applyStoryRequest(g, [{ op: 'readHomeNews', ids: [built.id] }], 'b', 'read-replay-000001', now);
assert.equal(g.newsRead!.b.filter(id => id === built.id).length, 1);
assert.deepEqual(g.newsRead!.a, before!.a);

// Only today's actually witnessed dates are saved. Future and missed dates are never inferred.
const dates = newGarden('Dates', { id: 'a', nick: '甲' }, now);
join(dates, { id: 'b', nick: '乙' }, now);
dates.memos = [{ id: 'birthday', title: '甲', date: '2000-10-16', kind: 'birthday' }, { id: 'future', title: '未来日子', date: '2026-10-20', kind: 'day' }];
assert.equal(boardToday(dates, now).theme, 'birthday');
applyAll(dates, [{ op: 'seen' }], 'a', now);
applyAll(dates, [{ op: 'seen' }], 'b', now + 1);
assert.equal(dates.homeMemories!.length, 1);
assert.deepEqual(dates.homeMemories![0].names, ['甲', '乙']);
assert.ok(!JSON.stringify(homeNews(dates, 'a')).includes('未来日子'));
applyAll(dates, [], 'a', now + 7 * 24 * HOUR);
assert.equal(dates.homeMemories!.length, 1, 'no catch-up anniversary history');
dates.memos = [{ id: 'unicode', title: '\ud800', date: '2000-10-16', kind: 'birthday' }];
assert.doesNotThrow(() => applyAll(dates, [{ op: 'seen' }], 'a', now), 'player-entered date titles cannot break visit recording');
console.log('home news: old saves, real construction, isolated reads, rollback/replay and witnessed dates passed');

// Exercise the notice controller with the DOM surface it uses when opening a page.
{
  const element = () => ({ hidden: true, innerHTML: '', textContent: '', dataset: {}, scrollTop: 0,
    setAttribute() {}, addEventListener() {}, focus() {}, querySelectorAll: () => [], querySelector: () => null });
  const dom = new Map<string, ReturnType<typeof element>>();
  const getElementById = (id: string) => {
    if (!dom.has(id)) dom.set(id, element());
    return dom.get(id)!;
  };
  Object.defineProperties(globalThis, {
    document: { configurable: true, value: { activeElement: null, getElementById } },
    HTMLElement: { configurable: true, value: class {} },
  });
  try {
    const completion = now + farm.hours * HOUR;
    const unread = unreadHomeNews(g, 'b').length;
    let mailboxUnread = 0;
    const center = setupNoticeCenter({
      garden: () => g, me: () => 'b',
      homeHtml: () => { const board = boardToday(g, completion); return `${board.small}${board.big}`; },
      constructionHtml: () => '建设', albumHtml: () => '', act: async () => true,
      chalk() {}, memos() {}, stale: () => false, unreadChanged: count => { mailboxUnread = count; },
    });
    center.open('unread');
    assert.match(getElementById('newsList').innerHTML, /本次未读/);
    center.open();
    assert.equal(getElementById('newsList').innerHTML, '在一起第 17 天');
    assert.equal(getElementById('newsDot').hidden, false);
    assert.equal(mailboxUnread, unread);
    center.open('memories');
    assert.match(getElementById('newsList').innerHTML, /扩建完成：农场岛/);
    center.open('construction');
    assert.equal(getElementById('newsList').innerHTML, '建设');
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'HTMLElement');
  }
}

// Both devices start from the same database version; the real CAS retry must preserve both reads.
{
  let state = structuredClone(g), version = 1, first = true, releaseGate!: () => void;
  const gate = new Promise<void>(resolve => { releaseGate = resolve; });
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings[0].startsWith('SELECT')) {
      const row = { state: structuredClone(state), version };
      if (first) { first = false; await gate; } else releaseGate();
      return [row];
    }
    if (values[2] !== version) return [];
    state = JSON.parse(values[0] as string); version++;
    return [{ version }];
  }) as unknown as Sql;
  const ids = homeNews(g, 'a').filter(e => e.category === 'messages').slice(1, 3).map(e => e.id);
  await Promise.all(['a', 'b'].map((who, i) => update(sql, 'TEST12', (copy, at) => {
    applyStoryRequest(copy, [{ op: 'readHomeNews', ids: [ids[i]] }], who, `news-cas-${who}-00001`, at);
  })));
  assert.ok(state.newsRead!.a.includes(ids[0]));
  assert.ok(state.newsRead!.b.includes(ids[1]));
  assert.ok(!state.newsRead!.a.includes(ids[1]));
  console.log('home news: database CAS retry preserves simultaneous independent reads');
}
