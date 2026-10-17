// Operator visits are recorded in the garden, capped, shown to members and acknowledged per member.
import assert from 'node:assert/strict';
import { newGarden, join, applyAll, normalize, recordOperatorView, OPERATOR_VIEWS_KEPT, type Garden } from '../src/sim';

const t0 = Date.UTC(2026, 9, 17, 12);
const g = newGarden('测试花园', { id: 'a', nick: '甲' }, t0);
join(g, { id: 'b', nick: '乙' }, t0 + 1);

// Old saves without the field read as "no visits".
const old = structuredClone(g) as Garden; delete (old as { operatorViews?: unknown }).operatorViews;
assert.deepEqual(normalize(old, t0).operatorViews, []);

recordOperatorView(g, 'v1', t0 + 10, '排查玩家反馈的问题');
assert.equal(g.operatorViews!.length, 1);
assert.deepEqual(g.operatorViews![0], { id: 'v1', at: t0 + 10, reason: '排查玩家反馈的问题', seenBy: [] });

// Each member acknowledges independently; repeating is harmless.
applyAll(g, [{ op: 'ackOperatorViews' }], 'a', t0 + 20);
applyAll(g, [{ op: 'ackOperatorViews' }], 'a', t0 + 21);
assert.deepEqual(g.operatorViews![0].seenBy, ['a']);
applyAll(g, [{ op: 'ackOperatorViews' }], 'b', t0 + 22);
assert.deepEqual(g.operatorViews![0].seenBy, ['a', 'b']);

// Long reasons are cut, and the list keeps only the newest visits.
recordOperatorView(g, 'long', t0 + 30, 'x'.repeat(200));
assert.equal(g.operatorViews!.at(-1)!.reason.length, 80);
for (let i = 0; i < OPERATOR_VIEWS_KEPT + 5; i++) recordOperatorView(g, `v${i + 2}`, t0 + 40 + i, '检查');
assert.equal(g.operatorViews!.length, OPERATOR_VIEWS_KEPT);
assert.equal(g.operatorViews!.at(-1)!.id, `v${OPERATOR_VIEWS_KEPT + 6}`);

console.log('operator: visits recorded in the garden, capped, acknowledged per member, old saves normalised');
