// The board's two kinds of posts: wishes (new features) and bug reports. Both become GitHub issues;
// a bug report is labelled 'bug' and carries the device details the player agreed to send with it.
export type WishKind = 'wish' | 'bug';

/** What the client sends along with a bug report (all optional, all trimmed on the server). */
export interface BugInfo { build?: string; ua?: string; screen?: string; at?: string }

const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);

/** The issue to open for a post on the board. */
export function issueFor(kind: WishKind, title: string, detail: string, footer: string, info: BugInfo = {}) {
  if (kind !== 'bug') return { title, body: [detail || '（没有补充说明）', '', '---', footer].join('\n'), labels: ['wish', 'garden'] };
  const device = [
    ['版本', clip(info.build, 40)], ['浏览器', clip(info.ua, 300)], ['屏幕', clip(info.screen, 40)], ['发生在', clip(info.at, 80)],
  ].filter(([, v]) => v).map(([k, v]) => `- ${k}：${v}`);
  return {
    title: `[问题] ${title}`,
    body: [detail || '（没有补充说明）', '', ...(device.length ? ['**设备信息**', ...device, ''] : []), '---', footer.replace('许愿板', '问题反馈')].join('\n'),
    labels: ['bug', 'garden'],
  };
}
