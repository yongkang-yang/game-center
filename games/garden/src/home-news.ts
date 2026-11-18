// Home/global news only. Never derive announcements from quests, story receipts, wishes or logs.
import type { Garden } from './sim.js';
import { CHANGELOG } from './changelog.js';
import { homeLv3Milestones } from './home-expansion.js';
import { projectOf } from './expansion.js';

export interface HomeMemory {
  id: string;
  at: number;
  title: string;
  by: string[];
  names: string[];
}
export interface HomeNewsEntry {
  id: string;
  category: 'messages' | 'memories';
  at: number;
  title: string;
  items: string[];
}

/** Allowlist projection used for both rendering and validating read requests on the server.
 * Public releases are manually edited; garden events require durable records of milestones that have happened.
 * No plan, local-world news or personal story can enter this feed, including its count/history.
 */
export function homeNews(g: Garden, who: string): HomeNewsEntry[] {
  if (!g.members.some((m) => m.id === who)) return [];
  const releases: HomeNewsEntry[] = CHANGELOG.map((e) => ({
    id: `release:${e.id}`, category: 'messages', at: Date.parse(`${e.date}T00:00:00Z`), title: e.title, items: [...e.items],
  }));
  const milestones = homeLv3Milestones(g);
  const milestoneEntries: HomeNewsEntry[] = milestones.filter(e => e.kind === 'foundation').map(e => ({
    id: e.id, category: 'memories', at: e.at, title: e.title,
    items: [`${e.names.filter(Boolean).join(' 和 ') || '你们'}为最后一圈地皮放下了奠基石。`],
  }));
  const builds: HomeNewsEntry[] = g.expansion.built.flatMap((b) => {
    const p = projectOf(b.project);
    if (!p) return [];
    const names = b.names.filter(Boolean);
    const completion = names.length > 1 ? `${names.join(' 和 ')}一起盖好了${p.name}。`
      : names.length ? `${names[0]}发起的${p.name}完工了。` : `${p.name}完工了。`;
    const id = `built:${b.project}:${b.at}`;
    return [{ id, category: 'memories' as const, at: b.at,
      title: milestones.find(e => e.id === id)?.title ?? (b.project === 'runway_3' ? '跑道通航啦' : `扩建完成：${p.name}`), items: [completion, p.blurb] }];
  });
  const dates: HomeNewsEntry[] = (g.homeMemories ?? []).map((e) => ({ id: e.id, category: 'memories', at: e.at,
    title: e.title, items: [`${e.names.filter(Boolean).join(' 和 ') || '你们'}在花园留下了这一天的纪念。`] }));
  const partner = g.members[1];
  const joined: HomeNewsEntry[] = partner ? [{ id: `home:joined:${partner.joinedAt}`, category: 'memories', at: partner.joinedAt,
    title: '一起照料花园', items: [`${g.members.map((m) => m.nick).join(' 和 ')}成为了花园的两位主人。`] }] : [];
  return [...releases, ...milestoneEntries, ...builds, ...dates, ...joined].sort((a, b) => b.at - a.at);
}

/** Merge exact IDs, never a last-read cursor: concurrent releases/completions cannot clear each other. */
export function readHomeNews(g: Garden, who: string, ids: unknown): boolean {
  if (!g.members.some((m) => m.id === who)) return false;
  if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => typeof id !== 'string')) return false;
  const visible = new Set(homeNews(g, who).map((e) => e.id));
  if (ids.some((id) => !visible.has(id))) return false;
  g.newsRead ??= {};
  g.newsRead[who] = [...new Set([...(g.newsRead[who] ?? []).filter((id) => visible.has(id)), ...ids])];
  return true;
}

export function unreadHomeNews(g: Garden, who: string): HomeNewsEntry[] {
  const read = new Set(g.newsRead?.[who] ?? []);
  return homeNews(g, who).filter((e) => !read.has(e.id));
}
