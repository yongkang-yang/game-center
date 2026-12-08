import assert from 'node:assert/strict';
import { CHANGELOG, LATEST_CHANGE, type ChangeEntry } from '../src/changelog';
import { hasUnreadNews, previouslyReadEvent, renderNewsEntries } from '../src/news';

assert.equal(LATEST_CHANGE, CHANGELOG[0]?.id, 'newest release controls the release read marker');
assert.equal(new Set(CHANGELOG.map((entry) => entry.id)).size, CHANGELOG.length, 'release ids must be unique');
for (let i = 0; i < CHANGELOG.length; i++) {
  const entry = CHANGELOG[i];
  assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/, 'use a sortable date');
  assert.ok(entry.title.trim() && entry.items.length && entry.items.every((item) => item.trim()));
  if (i) assert.ok(CHANGELOG[i - 1].date >= entry.date, 'newest release should be first');
}

// Publish only descriptions of visible interface/visual changes.
// Quest solutions, secret names, unrevealed islands and future story beats must stay out of the client changelog.
const spoilers = /藏宝图|地图碎片|星光种子|旧钥匙|生锈钥匙|秘境|双星花灯|水晶树|花圃小岛|主岛|农场岛|工厂岛|矿洞岛|跑道岛|挖宝|封印破裂|上界妖物|最终结局|漂流瓶|旧邮筒|金果|彩虹小拱门|玻璃瓶|灯塔下/;
// Update this guard when ordinary gardens can use the expedition bag and return flow.
const unreleasedWarehouseFlow = /行囊|返乡/;
for (const entry of CHANGELOG) {
  const publicText = [entry.title, ...entry.items].join(' ');
  assert.doesNotMatch(publicText, spoilers, `public update leaks a clue: ${entry.id}`);
  assert.doesNotMatch(publicText, unreleasedWarehouseFlow, `public update describes an unreleased warehouse flow: ${entry.id}`);
  assert.doesNotMatch(entry.id, /mysteries|quest|starlight|farm|islet|island/i, `public update id leaks a hidden system: ${entry.id}`);
}
assert.ok(CHANGELOG.every((entry) => !entry.title.includes('未开放')), 'avoid promoting unreleased content');

// Completed garden events and public release notes must each trigger a new unread notice.
assert.equal(hasUnreadNews('r2', 'r1', 'b1', 'b1'), true, 'a new release matters after a garden expansion');
assert.equal(hasUnreadNews('r2', 'r2', 'b2', 'b1'), true, 'a new completed event matters after reading releases');
assert.equal(hasUnreadNews('r2', 'r2', 'b2', 'b2'), false, 'reading both categories clears the dot');
assert.equal(hasUnreadNews('r2', 'r2', '', ''), false, 'no event means no phantom dot');
assert.equal(hasUnreadNews('', '', '', ''), false, 'empty history means no dot');

assert.equal(previouslyReadEvent('', 'built:farm:123'), 'built:farm:123', 'legacy event read marker remains valid');
assert.equal(previouslyReadEvent('built:farm:456', 'built:farm:123'), 'built:farm:456');
assert.equal(previouslyReadEvent('', 'old-release'), '');

// Event names include player-entered text; never place raw text into innerHTML.
const hostile: ChangeEntry = {
  id: 'event', date: '2026-10-16', title: '<img src=x onerror=alert(1)>',
  items: ['&<script>alert(1)</script>"\''],
};
const html = renderNewsEntries([hostile]);
assert.ok(!html.includes('<script>') && !html.includes('<img'));
assert.ok(html.includes('&lt;img') && html.includes('&lt;script&gt;') && html.includes('&amp;'));
assert.ok(html.includes('10 月 16 日'));

console.log('garden news: public-safe text, unread markers and output escaping passed');
