// Plane REST v2 adapter for developer work items covering GitHub garden wishes.
import { HttpError } from './game-db.js';

export const PLANE_WORKSPACE = 'yongkang';
export const PLANE_PROJECT = '3df72bd7-fff6-4eae-b5e9-f5c4b4a49b38';
export const PLANE_WORKSPACE_ID = '9413299a-fcca-4f4b-822f-722e92ac9ba5';
const BASE = 'https://api.plane.so/api/v2';
const PROJECT_PATH = `workspaces/${PLANE_WORKSPACE}/projects/${PLANE_PROJECT}/`;
export const planeReady = () => !!process.env.PLANE_API_KEY;
interface WorkItem {
  id: string; sequence_id: number; external_id?: string | null; description_html?: string; updated_at?: string;
  state_id: string; project_id: string; state?: { name: string; group: string };
}
export interface PlaneIssue { id: string; identifier: string; url: string; state: { name: string; type: string }; externalId?: string | null }

async function request<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const key = process.env.PLANE_API_KEY;
  if (!key) throw new HttpError(503, 'Plane 同步暂时不可用');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  const query = new URLSearchParams(params).toString();
  try {
    const res = await fetch(`${BASE}/${PROJECT_PATH}${path}${query ? `?${query}` : ''}`, {
      signal: ctl.signal, headers: { 'X-Api-Key': key, accept: 'application/json' },
    });
    if (res.status === 429) {
      const error = new HttpError(503, 'Plane 请求限流，请稍后重试') as HttpError & { retryAfter: number };
      error.retryAfter = Math.max(1, Number(res.headers.get('retry-after')) || 60); throw error;
    }
    if (!res.ok) throw Object.assign(new HttpError(502, 'Plane 暂时连不上，稍后再试'), { planeStatus: res.status });
    return await res.json() as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, 'Plane 暂时连不上，稍后再试');
  } finally { clearTimeout(timer); }
}

async function list<T>(path: string, params: Record<string, string> = {}): Promise<T[]> {
  const result: T[] = [];
  let offset = 0;
  const seen = new Set<number>();
  for (;;) {
    const page = await request<{ data: T[]; next: number | null }>(path, { per_page: '100', ...params, offset: String(offset) });
    if (!Array.isArray(page.data)) throw new HttpError(502, 'Plane 返回了不完整的数据');
    result.push(...page.data);
    if (page.next === null) return result;
    if (!Number.isInteger(page.next) || seen.has(page.next) || page.next <= offset) throw new HttpError(502, 'Plane 分页数据不完整');
    seen.add(page.next); offset = page.next;
  }
}

function issue(item: WorkItem): PlaneIssue {
  if (!item.state?.group || !item.state.name || item.project_id !== PLANE_PROJECT) throw new HttpError(502, 'Plane 工作项状态不完整');
  const identifier = `DUET-${item.sequence_id}`;
  return { id: item.id, identifier, url: `https://app.plane.so/${PLANE_WORKSPACE}/browse/${identifier}`,
    state: { name: item.state.name, type: item.state.group === 'cancelled' ? 'canceled' : item.state.group }, externalId: item.external_id };
}

export async function projectItems(): Promise<WorkItem[]> {
  return list<WorkItem>('work-items/', { fields: 'id,sequence_id,external_id,description_html,state_id,project_id,updated_at', expand: 'state', archived: 'true', is_draft: 'false' });
}

/** Read live states in bulk; attachment references come from the initialized link index. */
export async function planeStatesFor(urls: string[], associations: Map<string, string[]>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!urls.length) return out;
  const items = await projectItems();
  const live = new Set(items.map((item) => item.id));
  for (const url of urls) {
    for (const id of associations.get(url) ?? []) if (!live.has(id)) throw new HttpError(502, 'Plane 关联数据不完整');
  }
  for (const item of items) {
    const state = issue(item).state.type;
    for (const url of urls) {
      const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(escaped + '(?![0-9])').test(item.description_html ?? '') || (associations.get(url) ?? []).includes(item.id)) {
        const states = out.get(url) ?? []; states.push(state); out.set(url, states);
      }
    }
  }
  return out;
}

/** Legacy wishes are resolved by the imported external UUID, never by old issue numbers. */
export async function issuesByIds(ids: string[]): Promise<PlaneIssue[]> {
  if (!ids.length) return [];
  const items = await list<WorkItem>('work-items/', { fields: 'id,sequence_id,external_id,state_id,project_id', expand: 'state', archived: 'true' });
  return items.filter((item) => ids.includes(item.id) || (!!item.external_id && ids.includes(item.external_id))).map(issue);
}

export async function issueLinks(id: string, knownItem?: WorkItem): Promise<{ description: string; urls: string[] }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Invalid Plane work item');
  let item = knownItem;
  if (!item) {
    try { item = await request<WorkItem>(`work-items/${id}/`, { fields: 'id,project_id,description_html' }); }
    catch (error) {
      if ((error as { planeStatus?: number }).planeStatus !== 404) throw error;
      item = (await projectItems()).find((candidate) => candidate.id === id);
      if (!item) throw error;
    }
  }
  if (item.project_id !== PLANE_PROJECT) throw new HttpError(400, 'Unexpected Plane project');
  const links = await list<{ url: string }>(`work-items/${id}/links/`);
  return { description: item.description_html ?? '', urls: links.map((link) => link.url) };
}
