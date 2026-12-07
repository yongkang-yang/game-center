// The board's two kinds of posts become GitHub issues with a label and a fixed source footer.
export type WishKind = 'wish' | 'bug';

/** The issue to open for a post on the board. */
export function issueFor(kind: WishKind, title: string, detail: string) {
  const bug = kind === 'bug';
  const source = bug ? '问题反馈' : '许愿板';
  return {
    title: bug ? `[问题] ${title}` : title,
    body: [detail || '（没有补充说明）', '', '---', `来自 Duet Garden 游戏内${source}`].join('\n'),
    labels: [kind, 'garden'],
  };
}
