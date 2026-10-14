// Minimal Linear GraphQL client for the garden's wish board. Needs LINEAR_API_KEY (a personal API key).
import { HttpError } from './game-db.js';

const ENDPOINT = 'https://api.linear.app/graphql';
export const LINEAR_TEAM = process.env.LINEAR_TEAM_ID || 'b55c26a1-2fc0-4a1a-af0a-9bd09918e8f8';        // Build
export const LINEAR_PROJECT = process.env.LINEAR_PROJECT_ID || '1d2de00c-56d2-4d4b-a029-df44bda012d3';  // Duet Garden
export const LINEAR_LABEL = process.env.LINEAR_LABEL_ID || '608f7446-cf0a-44c7-9e06-098df1d37c64';      // From game

export interface LinearIssue { id: string; identifier: string; url: string; state: { name: string; type: string } }

export const linearReady = () => !!process.env.LINEAR_API_KEY;

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const key = process.env.LINEAR_API_KEY;
  if (!key) throw new HttpError(503, '许愿板还没连上 Linear（缺少 LINEAR_API_KEY）');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: key },
      body: JSON.stringify({ query, variables }),
    });
    const data = await res.json().catch(() => ({})) as { data?: T; errors?: { message: string }[] };
    if (!res.ok || data.errors?.length) {
      console.error('[linear]', res.status, JSON.stringify(data.errors ?? data).slice(0, 500));
      throw new HttpError(502, 'Linear 暂时连不上，稍后再试');
    }
    return data.data as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'Linear 暂时连不上，稍后再试');
  } finally { clearTimeout(t); }
}

const FIELDS = 'id identifier url state { name type }';

export async function createIssue(title: string, description: string): Promise<LinearIssue> {
  const input: Record<string, unknown> = { teamId: LINEAR_TEAM, projectId: LINEAR_PROJECT, title, description };
  if (LINEAR_LABEL) input.labelIds = [LINEAR_LABEL];
  const r = await gql<{ issueCreate: { success: boolean; issue: LinearIssue } }>(
    `mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { ${FIELDS} } } }`, { input });
  if (!r.issueCreate?.success) throw new HttpError(502, 'Linear 没有接受这个需求');
  return r.issueCreate.issue;
}

export async function issuesByIds(ids: string[]): Promise<LinearIssue[]> {
  if (!ids.length) return [];
  const r = await gql<{ issues: { nodes: LinearIssue[] } }>(
    `query($ids: [ID!]) { issues(first: 100, filter: { id: { in: $ids } }) { nodes { ${FIELDS} } } }`, { ids });
  return r.issues?.nodes ?? [];
}

/**
 * Linear issues that point at any of these URLs (in their description, or as a link attachment). Used to
 * find which planned work covers which GitHub wish. Returns url -> state types of the linked issues.
 */
export async function linearStatesFor(urls: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!urls.length || !linearReady()) return out;
  const add = (url: string, type: string) => { const l = out.get(url) ?? []; l.push(type); out.set(url, l); };
  // exact match: ".../issues/1" must not match ".../issues/12"
  const mentions = (text: string, url: string) => new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)').test(text);
  try {
    const r = await gql<{ issues: { nodes: { description: string | null; state: { type: string } }[] } }>(
      `query($f: IssueFilter) { issues(first: 100, filter: $f) { nodes { description state { type } } } }`,
      { f: { or: urls.map((u) => ({ description: { contains: u } })) } });
    for (const i of r.issues?.nodes ?? []) for (const u of urls) if (i.description && mentions(i.description, u)) add(u, i.state.type);
  } catch { /* fall through to attachments */ }
  try {
    const r = await gql<{ attachments: { nodes: { url: string; issue: { state: { type: string } } | null }[] } }>(
      `query($urls: [String!]) { attachments(first: 100, filter: { url: { in: $urls } }) { nodes { url issue { state { type } } } } }`, { urls });
    for (const a of r.attachments?.nodes ?? []) if (a.issue) add(a.url, a.issue.state.type);
  } catch { /* ignore */ }
  return out;
}

/** URLs attached to a Linear issue, plus its description (to find GitHub wish links in either). */
export async function issueLinks(id: string): Promise<{ description: string; urls: string[] }> {
  const r = await gql<{ issue: { description: string | null; attachments: { nodes: { url: string }[] } } | null }>(
    `query($id: String!) { issue(id: $id) { description attachments { nodes { url } } } }`, { id });
  return { description: r.issue?.description ?? '', urls: r.issue?.attachments.nodes.map((a) => a.url) ?? [] };
}
