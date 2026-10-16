import assert from 'node:assert/strict';
import { wishStateOf, type GhIssue } from '../../../lib/github';

const issue = (o: Partial<GhIssue>): GhIssue => ({ number: 1, html_url: '', state: 'open', state_reason: null, labels: [], assignees: [], ...o });

assert.equal(wishStateOf(issue({})).state, '收到了');
assert.equal(wishStateOf(issue({ assignees: null })).state, '收到了');
assert.equal(wishStateOf(issue({ assignees: [{ login: 'someone' }] })).state, '计划中', 'assigned wishes are planned');
assert.equal(wishStateOf(issue({ assignees: [{ login: 'someone' }] })).stateType, 'started');
assert.equal(wishStateOf(issue({ labels: [{ name: 'Planned' }] })).state, '计划中');
assert.equal(wishStateOf(issue({ state: 'closed', state_reason: 'completed', assignees: [{ login: 'someone' }] })).state, '做好了');
assert.equal(wishStateOf(issue({ state: 'closed', state_reason: 'not_planned', assignees: [{ login: 'someone' }] })).state, '没做');

console.log('wish state: assigned issues show as planned');
