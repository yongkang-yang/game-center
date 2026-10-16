import assert from 'node:assert/strict';
import { issueFor } from '../src/feedback';
import { progressNote } from '../../../lib/wish-sync';

const footer = '来自 Duet Garden 游戏内许愿板 · 花园「小岛」· 甲 提交';

// a wish stays exactly as before
const wish = issueFor('wish', '给小狗一个狗窝', '', footer);
assert.equal(wish.title, '给小狗一个狗窝');
assert.deepEqual(wish.labels, ['wish', 'garden']);
assert.equal(wish.body, ['（没有补充说明）', '', '---', footer].join('\n'));

// a bug report is labelled and carries the device details, one line each
const bug = issueFor('bug', '浇水没反应', '点了浇水按钮', footer, { build: 'abc123', ua: 'Mozilla/5.0\nSafari', screen: '390×844 @3x', at: '2026-10-16T19:00:00Z' });
assert.equal(bug.title, '[问题] 浇水没反应');
assert.deepEqual(bug.labels, ['bug', 'garden']);
assert(bug.body.startsWith('点了浇水按钮\n'));
assert(bug.body.includes('- 版本：abc123'));
assert(bug.body.includes('- 浏览器：Mozilla/5.0 Safari'), 'newlines cannot break the list');
assert(bug.body.includes('- 屏幕：390×844 @3x'));
assert(bug.body.endsWith('来自 Duet Garden 游戏内问题反馈 · 花园「小岛」· 甲 提交'));

// without details (the player unticked the box) there is no device section; oversized fields are cut
assert(!issueFor('bug', 'x', '', footer).body.includes('设备信息'));
assert(issueFor('bug', 'x', '', footer, { ua: 'u'.repeat(5000) }).body.length < 600);

// the sync's comments on the issue match what was filed
const labels = (...names: string[]) => ({ labels: names.map((name) => ({ name })) });
assert.match(progressNote(labels('wish', 'garden'), 'planned'), /愿望/);
assert.match(progressNote(labels('wish', 'garden'), 'done'), /愿望/);
assert.match(progressNote(labels('bug', 'garden'), 'planned'), /问题已经在修/);
assert.match(progressNote(labels('Bug', 'garden', 'planned'), 'done'), /问题修好了/);
assert.doesNotMatch(progressNote(labels('bug'), 'done'), /愿望/);

console.log('feedback: bug reports become labelled issues with device details');
