import assert from 'node:assert/strict';
import { issueFor } from '../src/feedback';

const wish = issueFor('wish', '给小狗一个狗窝', '');
assert.equal(wish.title, '给小狗一个狗窝');
assert.deepEqual(wish.labels, ['wish', 'garden']);
assert.equal(wish.body, '（没有补充说明）\n\n---\n来自 Duet Garden 游戏内许愿板');

const bug = issueFor('bug', '浇水没反应', '点了浇水按钮');
assert.equal(bug.title, '[问题] 浇水没反应');
assert.deepEqual(bug.labels, ['bug', 'garden']);
assert.equal(bug.body, '点了浇水按钮\n\n---\n来自 Duet Garden 游戏内问题反馈');

console.log('feedback: wishes and bug reports become labelled issues with a fixed source footer');
