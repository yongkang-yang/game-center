// The construction page's guidance: what the player can do next, how close each project is to starting,
// and what the waiting projects still need. Pure functions over the garden, so the page, the needs bar and
// the tests read the same answer. Nothing here changes state.
import type { Garden } from './sim.js';
import { activeSites } from './construction-sites.js';
import { availableProjects, constructionWaiting, deliveredShare, projectOf, PROJECTS, remaining, stonesMissing, type ProjectInfo, type Site } from './expansion.js';
import { ISLAND_DESIGN, type Region } from './islands.js';
import { towardsNextLevel } from './home-goal.js';
import { have, materialOf, type MaterialId } from './materials.js';

/** The projects a garden grows towards: each main-island level, each new island and the finished airport. */
const ISLAND_STEP = /^(farm|factory|factory_3|home_landscape|manor_woodshop|resource-|airport_hangar|refinery$)/;

export type CostId = MaterialId | 'petals';
export interface CostLine { id: CostId; need: number; have: number }

type GuideGarden = Pick<Garden, 'expansion' | 'members' | 'petals' | 'warehouse' | 'islands'> & Partial<Pick<Garden, 'freight' | 'tropicalIsland' | 'test'>>;

const owned = (g: GuideGarden, id: CostId) => id === 'petals' ? g.petals : have(g.warehouse, id);

/** Every cost of a project next to what the garden holds now. */
export function projectCosts(g: GuideGarden, p: Pick<ProjectInfo, 'petals' | 'materials'>): CostLine[] {
  const lines: CostLine[] = p.petals > 0 ? [{ id: 'petals', need: p.petals, have: owned(g, 'petals') }] : [];
  for (const [id, n] of Object.entries(p.materials) as [MaterialId, number][]) if (n > 0) lines.push({ id, need: n, have: owned(g, id) });
  return lines;
}
/** What is still short, by kind, after counting what the garden holds. */
export const shortages = (costs: CostLine[]) => costs.filter(c => c.have < c.need).map(c => ({ ...c, short: c.need - c.have }));
/** 0..1: the mean share of each cost already in hand, so a big petal bill does not hide missing bricks. */
export function readiness(costs: CostLine[]) {
  if (!costs.length) return 1;
  return costs.reduce((sum, c) => sum + Math.min(1, c.have / c.need), 0) / costs.length;
}
export const affordable = (costs: CostLine[]) => costs.every(c => c.have >= c.need);

/**
 * Projects that nothing else in the plan waits for (apart from their own next tier): bigger platforms, third-tier
 * workshops, manor extras. They are worth having, but never what the garden is held up by.
 */
const EXTRAS: ReadonlySet<string> = (() => {
  const open = new Set(PROJECTS.map(p => p.id as string));
  const keep = (id: string) => { if (open.delete(id)) for (const r of projectOf(id)!.requires) keep(r); };
  for (const p of PROJECTS) if (ISLAND_STEP.test(p.id)) keep(p.id);
  return open;
})();
export const isExtra = (id: string) => EXTRAS.has(id);

/**
 * What to build next: something already paid for, then a step towards the main island's next level, then the road to
 * the next new place, then extras. Within each group readiness decides; ties keep the plan's own order.
 */
export function recommendedProject(g: GuideGarden, list = availableProjects(g)): ProjectInfo | undefined {
  let best: ProjectInfo | undefined, score = -1;
  for (const p of list) {
    const ready = readiness(projectCosts(g, p)), tier = towardsNextLevel(g, p.id) ? 2 : isExtra(p.id) ? 0 : 1;
    // Paid for beats not paid for; then the main island's next level, then the road to new places, then extras.
    const r = (ready >= 1 ? 10 : 0) + tier * 2 + ready;
    if (r > score + 1e-9) { best = p; score = r; }
  }
  return best;
}

export const REGION_LABEL: Record<Region, string> = { manor: '庄园', industry: '工业港', airport: '云间机场' };
export const projectRegion = (p: Pick<ProjectInfo, 'island'>): Region => ISLAND_DESIGN[p.island]?.region ?? 'manor';
/** Groups in a stable order (manor, industry, airport), skipping empty regions. */
export function byRegion<T extends Pick<ProjectInfo, 'island'>>(list: T[]): { region: Region; label: string; items: T[] }[] {
  return (Object.keys(REGION_LABEL) as Region[])
    .map(region => ({ region, label: REGION_LABEL[region], items: list.filter(p => projectRegion(p) === region) }))
    .filter(group => group.items.length);
}

/**
 * Projects that are next in line but wait on a logistics gate. A project that would raise a new island
 * is not named until that island is shown, so the list never announces a place the players have not met.
 */
export function waitingProjects(g: GuideGarden): { name: string; reason: string }[] {
  return constructionWaiting(g).map(({ project, reason }) => ({
    name: g.islands.some(i => i.id === project.island) ? project.name : '新的岛屿工程',
    reason,
  }));
}

export type GuideKind = 'stone' | 'deliver' | 'gather' | 'partner' | 'building' | 'start' | 'save' | 'waiting' | 'idle';
export interface GuideStep {
  kind: GuideKind;
  /** One short line: what to do. */
  title: string;
  /** Optional second line: why, or where the missing pieces come from. */
  detail?: string;
  /** The project the step is about, for a button that lays a stone or starts it. */
  project?: ProjectInfo;
  site?: Site;
}

const nameOf = (id: CostId) => id === 'petals' ? '花瓣' : materialOf(id)?.name ?? id;
const iconOf = (id: CostId) => id === 'petals' ? '✿' : materialOf(id)?.icon ?? '';
export const shortText = (lines: { id: CostId; short: number }[]) => lines.map(l => `${iconOf(l.id)} ${nameOf(l.id)} ${l.short}`).join(' · ');
/** Where the first short material comes from (petals come from flowers, so they need no hint). */
export function sourceHint(lines: { id: CostId }[]) {
  const first = lines.find(l => l.id !== 'petals');
  const from = first && first.id !== 'petals' ? materialOf(first.id)?.from : undefined;
  return from ? `${nameOf(first!.id)}从哪来：${from}` : lines.some(l => l.id === 'petals') ? '花开了用种植工具采花瓣' : undefined;
}

const HOUR = 3_600_000;
export const hoursLeft = (ms: number) => ms <= HOUR ? `${Math.max(1, Math.round(ms / 60_000))} 分钟` : `${Math.round(ms / HOUR)} 小时`;

function siteStep(g: GuideGarden, me: string, site: Site, now: number): GuideStep {
  const p = projectOf(site.project)!;
  if (site.startedAt) return { kind: 'building', title: `${p.name}正在施工${site.readyAt ? `，还要 ${hoursLeft(site.readyAt - now)}` : ''}`, project: p, site };
  if (stonesMissing(g, site).includes(me)) return { kind: 'stone', title: `去${p.name}工地放下你的奠基石`, detail: '两块奠基石都放好、材料送齐就开工', project: p, site };
  const left = remaining(site);
  const ids = Object.keys(left) as CostId[];
  if (!ids.length) return { kind: 'partner', title: `${p.name}的材料送齐了`, detail: '等另一块奠基石放好就开工', project: p, site };
  const deliverable = ids.some(id => owned(g, id) > 0);
  const lines = ids.map(id => ({ id, short: Math.max(0, left[id]! - owned(g, id)) })).filter(l => l.short > 0);
  if (deliverable) return {
    kind: 'deliver', title: `给${p.name}工地送材料`,
    detail: `已送 ${Math.round(deliveredShare(site) * 100)}%${lines.length ? `，送完仓库里的之后还差 ${shortText(lines)}` : '，仓库里的就够了'}`,
    project: p, site,
  };
  return { kind: 'gather', title: `${p.name}还差 ${shortText(lines)}`, detail: sourceHint(lines), project: p, site };
}

const STEP_RANK: Record<GuideKind, number> = { stone: 0, deliver: 1, gather: 2, partner: 3, building: 4, start: 5, save: 6, waiting: 7, idle: 8 };

/** The single most useful next step for this player on the construction page. */
export function nextStep(g: GuideGarden, me: string, now: number): GuideStep {
  const steps = activeSites(g.expansion).map(site => siteStep(g, me, site, now)).sort((a, b) => STEP_RANK[a.kind] - STEP_RANK[b.kind]);
  if (steps[0] && steps[0].kind !== 'building') return steps[0];
  const available = availableProjects(g);
  const pick = recommendedProject(g, available);
  // Only extras are open while the road ahead waits for a first delivery: name that first.
  const gate = pick && isExtra(pick.id) ? constructionWaiting(g).findIndex(w => !isExtra(w.project.id)) : -1;
  if (gate >= 0 && !steps[0]) {
    const w = waitingProjects(g)[gate];
    return { kind: 'waiting', title: `${w.name}：${w.reason}`, detail: `等待时可以盖${pick!.name}` };
  }
  if (pick) {
    const costs = projectCosts(g, pick);
    if (affordable(costs)) return { kind: 'start', title: `材料够了，可以开始盖${pick.name}`, detail: `工期约 ${pick.hours} 小时`, project: pick };
    const short = shortages(costs);
    // A site already at work comes first; the next project is a suggestion for the wait.
    if (steps[0]) return { ...steps[0], detail: `等待时可以为${pick.name}攒 ${shortText(short)}` };
    return { kind: 'save', title: `下一个建议：${pick.name}`, detail: `还差 ${shortText(short)}${sourceHint(short) ? `。${sourceHint(short)}` : ''}`, project: pick };
  }
  if (steps[0]) return steps[0];
  const waiting = waitingProjects(g)[0];
  if (waiting) return { kind: 'waiting', title: `${waiting.name}：${waiting.reason}` };
  return { kind: 'idle', title: '目前没有可开始的建设，先享受花园吧 ✿' };
}
