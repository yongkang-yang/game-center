// What the main island's next level still needs, in the order it can be built, and what the level opens.
// One answer for the construction page, the locked vegetables' card, the shop and the needs bar.
import { activeSites } from './construction-sites.js';
import { availableProjects, constructionWaiting, isBuilt, projectOf, type ProjectId, type ProjectInfo, type Site } from './expansion.js';
import { homeComplete, homeLv3Complete, MANOR_LV3_OPTIONAL, MANOR_LV3_REQUIRED } from './home-expansion.js';
import { CROPS, LEVEL_NAMES, type Garden } from './sim.js';

type GoalGarden = Pick<Garden, 'expansion' | 'members' | 'petals' | 'warehouse' | 'islands'> & Partial<Pick<Garden, 'freight' | 'tropicalIsland' | 'test'>>;
export type HomeGoalLevel = 2 | 3;
export type GoalState = 'done' | 'building' | 'site' | 'ready' | 'later';
export interface GoalStep { project: ProjectInfo; state: GoalState; hint?: string; site?: Site }
export interface HomeGoal {
  level: HomeGoalLevel;
  /** The steps the players may see. Buildings on islands they have not met are only counted. */
  steps: GoalStep[];
  hidden: number;
  done: number;
  total: number;
  gains: string[];
}

const TARGETS: Record<HomeGoalLevel, readonly ProjectId[]> = { 2: ['home_land', 'home_cottage', 'home_pond'], 3: MANOR_LV3_REQUIRED };
const paths = new Map<HomeGoalLevel, ProjectId[]>();
/** Everything that has to be built for a level, prerequisites first. */
export function goalPath(level: HomeGoalLevel): ProjectId[] {
  const known = paths.get(level);
  if (known) return known;
  const out: ProjectId[] = [];
  const add = (id: ProjectId) => { if (out.includes(id)) return; for (const r of projectOf(id)!.requires) add(r); out.push(id); };
  TARGETS[level].forEach(add);
  paths.set(level, out);
  return out;
}
export const nextHomeLevel = (g: Pick<Garden, 'expansion'>): HomeGoalLevel | null => homeLv3Complete(g) ? null : homeComplete(g) ? 3 : 2;
/** Is this project one of the steps to the main island's next level? */
export const towardsNextLevel = (g: Pick<Garden, 'expansion'>, id: ProjectId) => { const level = nextHomeLevel(g); return level !== null && goalPath(level).includes(id); };

export const levelGains = (level: HomeGoalLevel): string[] => [
  `能种${CROPS.filter(c => c.level === level).map(c => c.name).join('、')}`,
  ...(level === 2 ? ['池塘更宽，能养 16 条鱼'] : [`可以选建${MANOR_LV3_OPTIONAL.map(id => projectOf(id)!.name).join('、')}`]),
];

export function homeGoal(g: GoalGarden, level = nextHomeLevel(g)): HomeGoal | null {
  if (level === null) return null;
  const path = goalPath(level), available = availableProjects(g), waiting = constructionWaiting(g), sites = activeSites(g.expansion);
  const all = path.map((id): GoalStep & { shown: boolean } => {
    const project = projectOf(id)!, site = sites.find(s => s.project === id), can = available.some(p => p.id === id);
    const shown = !!site || can || isBuilt(g, id) || g.islands.some(i => i.id === project.island);
    if (isBuilt(g, id)) return { project, state: 'done', shown };
    if (site) return { project, state: site.startedAt ? 'building' : 'site', site, shown, hint: site.startedAt ? '正在施工' : '工地已经开了，去放奠基石、送材料' };
    if (can) return { project, state: 'ready', shown, hint: '现在就可以开始' };
    const missing = project.requires.filter(r => !isBuilt(g, r)).map(r => projectOf(r)!);
    const named = missing.filter(p => g.islands.some(i => i.id === p.island) || available.includes(p));
    return { project, state: 'later', shown, hint: missing.length
      ? named.length === missing.length ? `先建成${named.map(p => p.name).join('、')}` : '先完成前面的工程'
      : waiting.find(w => w.project.id === id)?.reason ?? '等这座岛上的工地先完工' };
  });
  return {
    level, total: all.length, done: all.filter(s => s.state === 'done').length, hidden: all.filter(s => !s.shown).length,
    steps: all.filter(s => s.shown).map(({ shown: _, ...step }) => step), gains: levelGains(level),
  };
}
export const LEVEL_TAG = (g: Pick<Garden, 'expansion'>) => { const level = nextHomeLevel(g); return level ? `主岛${LEVEL_NAMES[level]}需要` : ''; };
export const goalTitle = (level: HomeGoalLevel) => `主岛升到${LEVEL_NAMES[level]}`;
/** The step to take now: what is under way first, then what can start, in building order. */
export const goalNext = (goal: HomeGoal) => goal.steps.find(s => s.state === 'site') ?? goal.steps.find(s => s.state === 'ready') ?? goal.steps.find(s => s.state === 'building');

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const MARK: Record<GoalState, string> = { done: '✓', building: '…', site: '→', ready: '→', later: '' };
/** The level's checklist, as shown on the construction page and under a locked vegetable. */
export function goalHtml(goal: HomeGoal, gains = true) {
  const next = goalNext(goal);
  const rows = goal.steps.map(s => `<li class="is-${s.state}${s === next ? ' next' : ''}"><i aria-hidden="true">${MARK[s.state]}</i><b>${esc(s.project.name)}</b>${s.hint ? `<span>${esc(s.hint)}</span>` : ''}</li>`);
  if (goal.hidden) rows.push(`<li class="is-later"><i aria-hidden="true">?</i><b>还有 ${goal.hidden} 项工程</b><span>建到那一步就会看到</span></li>`);
  return `<section class="goal"><header><b>${goalTitle(goal.level)}</b><small>${goal.done} / ${goal.total}</small></header>
    <div class="bar"><i style="width:${Math.round(goal.done / goal.total * 100)}%"></i></div>
    ${gains ? `<p class="goal-gains">升级以后：${goal.gains.map(esc).join('；')}</p>` : ''}<ol class="goal-steps">${rows.join('')}</ol></section>`;
}
