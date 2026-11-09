import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyPlaneSignature, planeEvent } from '../../../lib/plane-webhook.js';
import { planeStatesFor, issuesByIds, PLANE_PROJECT, PLANE_WORKSPACE_ID } from '../../../lib/plane.js';

const raw = Buffer.from('{"version":"v2"}');
const signature = createHmac('sha256', 'test-secret').update(raw).digest('hex');
verifyPlaneSignature(raw, signature, 'test-secret');
assert.throws(() => verifyPlaneSignature(Buffer.from('{}'), signature, 'test-secret'));
assert.throws(() => verifyPlaneSignature(raw, '', 'test-secret'));
assert.throws(() => verifyPlaneSignature(raw, 'zz'.repeat(32), 'test-secret'));
const base = { version: 'v2', workspace_id: PLANE_WORKSPACE_ID, event: 'workitem.updated', entity_id: 'item', data: { id: 'item', project_id: PLANE_PROJECT } };
assert.deepEqual(planeEvent(base), { workitemId: 'item' });
assert.equal(planeEvent({ ...base, workspace_id: 'other' }), null);
assert.equal(planeEvent({ ...base, data: { ...base.data, project_id: 'other' } }), null);
assert.equal(planeEvent({ ...base, event: 'workitem.comment.created' }), null);
// Only deleting the work item itself drops all its links; deleting one link must not.
const prev = { project_id: PLANE_PROJECT };
assert.deepEqual(planeEvent({ ...base, event: 'workitem.deleted', data: undefined, previous_attributes: { ...prev, id: 'item' } }), { workitemId: 'item', removed: true });
assert.deepEqual(planeEvent({ ...base, event: 'workitem.link.deleted', data: undefined, previous_attributes: { ...prev, issue_id: 'item', url: 'https://github.com/yongkang-yang/game-center/issues/1' } }), { workitemId: 'item', url: 'https://github.com/yongkang-yang/game-center/issues/1' });
assert.equal(planeEvent({ ...base, event: 'workitem.archived' })?.removed, undefined);
assert.deepEqual(planeEvent({ ...base, event: 'workitem.link.created', data: { project_id: PLANE_PROJECT, issue_id: 'item', url: 'https://github.com/yongkang-yang/game-center/issues/1' } }), { workitemId: 'item', url: 'https://github.com/yongkang-yang/game-center/issues/1' });

const originalFetch = globalThis.fetch;
const originalKey = process.env.PLANE_API_KEY;
process.env.PLANE_API_KEY = 'test-key';
const url = 'https://github.com/yongkang-yang/game-center/issues/1';
const item = (id: string, group: string, description_html = '') => ({ id, sequence_id: Number(id), external_id: `old-${id}`, project_id: PLANE_PROJECT, state_id: group, state: { group, name: group }, description_html });
let failed = false;
const calls: URL[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const target = new URL(String(input)); calls.push(target);
  assert.equal(target.hostname, 'api.plane.so');
  assert.ok(target.pathname.includes(PLANE_PROJECT));
  assert.equal((init?.headers as Record<string, string>)['X-Api-Key'], 'test-key');
  if (target.pathname.endsWith('/work-items/')) {
    if (!target.searchParams.has('description_html') && !String(target.searchParams.get('fields')).includes('description_html')) {
      return Response.json({ data: [item('1', 'completed')], next: null });
    }
    return Response.json(target.searchParams.get('offset') === '100'
      ? { data: [item('2', 'started', `${url}2`)], next: null }
      : { data: [item('1', 'completed', url)], next: 100 });
  }
  if (failed && target.pathname.includes('/2/links/')) return new Response('unavailable', { status: 503 });
  return Response.json({ data: target.pathname.includes('/2/links/') ? [{ url }] : [], next: null });
}) as typeof fetch;
try {
  const result = await planeStatesFor([url], new Map([[url, ['2']]]));
  assert.deepEqual(result.get(url), ['completed', 'started']);
  assert.ok(calls.some((call) => call.searchParams.get('offset') === '100'));
  const legacy = await issuesByIds(['old-1']);
  assert.equal(legacy[0].identifier, 'DUET-1');
  assert.equal(legacy[0].externalId, 'old-1');
  failed = true;
  await assert.rejects(() => planeStatesFor([url], new Map([[url, ['missing-id']]])));
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.PLANE_API_KEY; else process.env.PLANE_API_KEY = originalKey;
}
console.log('Plane webhook signature, project isolation, legacy UUID mapping, complete pagination and partial-read failure checks passed');
