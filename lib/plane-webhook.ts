// Pure webhook authentication and event routing, shared by the handler and tests.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './game-db.js';
import { PLANE_PROJECT, PLANE_WORKSPACE_ID } from './plane.js';

export function verifyPlaneSignature(raw: Buffer, signature: string | null, secret = process.env.PLANE_WEBHOOK_SECRET) {
  if (!secret) throw new HttpError(503, 'PLANE_WEBHOOK_SECRET is not configured');
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) throw new HttpError(401, 'bad signature');
  const want = createHmac('sha256', secret).update(raw).digest();
  if (!timingSafeEqual(Buffer.from(signature, 'hex'), want)) throw new HttpError(401, 'bad signature');
}
interface Payload {
  version?: string; workspace_id?: string; event?: string; entity_id?: string;
  data?: Record<string, unknown>; previous_attributes?: Record<string, unknown>;
}
/** `removed` is true only when the work item itself is gone; a deleted link leaves the item's other links in place. */
export function planeEvent(payload: Payload): { workitemId?: string; url?: string; removed?: true } | null {
  if (payload.version !== 'v2' || payload.workspace_id !== PLANE_WORKSPACE_ID) return null;
  const event = payload.event ?? '';
  if (!['workitem.created', 'workitem.updated', 'workitem.archived', 'workitem.deleted', 'workitem.link.created', 'workitem.link.updated', 'workitem.link.deleted'].includes(event)) return null;
  const data = event.endsWith('.deleted') ? payload.previous_attributes ?? {} : payload.data ?? {};
  if (data.project_id !== PLANE_PROJECT) return null;
  if (event.startsWith('workitem.link.')) return { workitemId: String(data.work_item_id ?? data.issue_id ?? ''), url: typeof data.url === 'string' ? data.url : undefined };
  const workitemId = typeof data.id === 'string' ? data.id : payload.entity_id;
  return event === 'workitem.deleted' ? { workitemId, removed: true } : { workitemId };
}
