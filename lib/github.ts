// Minimal GitHub REST client for the garden's wish board: each wish becomes a GitHub issue (user-facing),
// and its state there drives the board. Needs GITHUB_TOKEN (fine-grained, Issues read/write on the repo).
import { HttpError } from './game-db.js';

export const GH_REPO = process.env.GITHUB_REPO || 'yongkang-yang/game-center';
export const githubReady = () => !!process.env.GITHUB_TOKEN;

export interface GhIssue { number: number; html_url: string; state: 'open' | 'closed'; state_reason: string | null; labels: { name: string }[]; assignees?: { login: string }[] | null }

async function gh<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new HttpError(503, '许愿板还没连上 GitHub（缺少 GITHUB_TOKEN）');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_REPO}${path}`, {
      method, signal: ctl.signal,
      headers: {
        authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28',
        'user-agent': 'duet-garden', ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[github]', method, path, res.status, JSON.stringify(data).slice(0, 300));
      throw new HttpError(502, 'GitHub 暂时连不上，稍后再试');
    }
    return data as T;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'GitHub 暂时连不上，稍后再试');
  } finally { clearTimeout(t); }
}

export const createGhIssue = (title: string, body: string, labels: string[]) => gh<GhIssue>('POST', '/issues', { title, body, labels });
export const getGhIssue = (n: number) => gh<GhIssue>('GET', `/issues/${n}`);
export const commentGh = (n: number, body: string) => gh('POST', `/issues/${n}/comments`, { body });
export const labelGh = (n: number, labels: string[]) => gh('POST', `/issues/${n}/labels`, { labels });
export const closeGh = (n: number, reason: 'completed' | 'not_planned') => gh<GhIssue>('PATCH', `/issues/${n}`, { state: 'closed', state_reason: reason });

/** The wish board's view of a GitHub issue: 收到了 / 计划中 / 做好了 / 没做. */
export function wishStateOf(i: GhIssue): { state: string; stateType: string } {
  if (i.state === 'closed') return i.state_reason === 'not_planned' ? { state: '没做', stateType: 'canceled' } : { state: '做好了', stateType: 'completed' };
  // someone picked it up: an assignee counts as planned, same as the 'planned' / 'in progress' labels
  if (i.assignees?.length || i.labels.some((l) => ['planned', 'in progress', 'in-progress'].includes(l.name.toLowerCase()))) return { state: '计划中', stateType: 'started' };
  return { state: '收到了', stateType: 'triage' };
}
