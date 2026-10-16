// Keeps GitHub wish issues in step with the Linear issues that cover them. Idempotent: it reads the GitHub
// issue first and only labels / comments / closes when that step hasn't happened yet, so it is safe to run
// from both the wish board's lazy sync and the Linear webhook.
import { GH_REPO, getGhIssue, labelGh, commentGh, closeGh, GhIssue } from './github.js';

const ISSUE_URL = new RegExp(`https://github\\.com/${GH_REPO.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/issues/(\\d+)`, 'g');

/** GitHub wish issue URLs (in this repo) mentioned in some text or link list. */
export function wishUrlsIn(text: string, links: string[] = []) {
  const out = new Set<string>();
  for (const src of [text, ...links]) for (const m of src.matchAll(ISSUE_URL)) out.add(`https://github.com/${GH_REPO}/issues/${m[1]}`);
  return [...out];
}
export const issueNumber = (url: string) => Number(url.split('/issues/')[1]);

/** What the sync says on the issue: a bug report (labelled 'bug', from the 反馈问题 tab) isn't a wish. */
export function progressNote(issue: Pick<GhIssue, 'labels'>, step: 'planned' | 'done') {
  const bug = issue.labels.some((l) => l.name.toLowerCase() === 'bug');
  if (step === 'done') return bug ? '这个问题修好了，已经上线 🛠️ 去花园里看看吧。' : '这个愿望已经实现，上线啦 ✨ 去花园里看看吧。';
  return bug ? '这个问题已经在修了 🛠️' : '这个愿望已经排进开发计划了 🌱';
}

const isPlanned = (i: GhIssue) => i.labels.some((l) => ['planned', 'in progress', 'in-progress'].includes(l.name.toLowerCase()));

/** Apply the linked Linear states to GitHub issue `n`; returns the issue as it is afterwards. */
export async function pushProgress(n: number, linked: string[] | undefined): Promise<GhIssue> {
  let issue = await getGhIssue(n);
  if (!linked?.length || issue.state !== 'open') return issue;
  const done = linked.some((t) => t === 'completed') && linked.every((t) => t === 'completed' || t === 'canceled');
  const planned = linked.some((t) => t === 'started' || t === 'unstarted' || t === 'completed');
  if (done) {
    await commentGh(n, progressNote(issue, 'done'));
    issue = await closeGh(n, 'completed');
  } else if (planned && !isPlanned(issue)) {
    await labelGh(n, ['planned']);
    await commentGh(n, progressNote(issue, 'planned'));
    issue = await getGhIssue(n);
  }
  return issue;
}
