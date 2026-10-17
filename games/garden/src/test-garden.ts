// Operator test gardens: ordinary gardens flagged `test`, where an operator can skip the usual limits to try
// features (including expansions players cannot open yet). Cheats only ever run on a test garden, and only
// through the operator endpoint (api/garden/operator.ts); a player's garden is never touched by them.
import { GardenError, type Garden } from './sim.js';
import { PROJECTS, projectOf, isBuilt, settleExpansion, type ProjectId } from './expansion.js';
import { MATERIALS, freeSP, SP, type MaterialId } from './materials.js';
import { MAX_LEVEL } from './islands.js';

export type TestCheat =
  | { kind: 'petals' }
  | { kind: 'materials' }
  | { kind: 'finishSite' }
  | { kind: 'buildNext' }
  | { kind: 'maxLevels' }
  | { kind: 'skip'; hours: number };

export const TEST_PETALS = 99_999;

/** Moves a test garden's clock: the server serves it `skew` ms in the future. */
export const testNow = (g: Pick<Garden, 'testSkew'>, real = Date.now()) => real + (g.testSkew ?? 0);

/** The next project in build order whose prerequisites are done, including ones not yet offered to players. */
export function nextTestProject(g: Garden): ProjectId | null {
  return PROJECTS.find((p) => !isBuilt(g, p.id) && p.requires.every((r) => isBuilt(g, r)))?.id ?? null;
}

/** Completes the current construction site at once: every stone laid, everything delivered, work done. */
function finishSite(g: Garden, now: number) {
  const s = g.expansion.site;
  if (!s) throw new GardenError('现在没有在盖的东西');
  const p = projectOf(s.project)!;
  for (const m of g.members) s.stones[m.id] ??= now;
  s.delivered = { ...p.materials, petals: p.petals };
  s.startedAt = now - p.hours * 3600_000;
  s.readyAt = now;
  return settleExpansion(g, now);
}

export function applyTestCheat(g: Garden, cheat: TestCheat, now: number) {
  if (!g.test) throw new GardenError('只有测试花园可以这样做');
  switch (cheat.kind) {
    case 'petals':
      g.petals = TEST_PETALS;
      return '花瓣已补满';
    case 'materials': {
      const w = g.warehouse;
      w.level = 3;
      // fill every material evenly while the warehouse has room
      const ids = MATERIALS.map((m) => m.id as MaterialId);
      for (let round = 0; round < 200; round++) {
        let added = false;
        for (const id of ids) {
          const sp = SP[id] ?? 1;
          if (freeSP(w) >= sp * 5) { w.stock[id] = (w.stock[id] ?? 0) + 5; added = true; }
        }
        if (!added) break;
      }
      return '仓库已升到 3 级并装满各种材料';
    }
    case 'finishSite':
      finishSite(g, now);
      return '工地已完工';
    case 'buildNext': {
      if (!g.expansion.site) {
        const id = nextTestProject(g);
        if (!id) throw new GardenError('所有扩建都已经完成了');
        g.expansion.site = { project: id, openedAt: now, stones: {}, delivered: {}, startedAt: null, readyAt: null };
      }
      const built = finishSite(g, now);
      return `已建成：${projectOf(built!.project)!.name}`;
    }
    case 'maxLevels':
      for (const i of g.islands) i.level = Math.max(i.level, MAX_LEVEL[i.theme] ?? i.level);
      if (g.lighthouse) { g.lighthouse.tank = 3; g.lighthouse.power = 3; }
      if (g.railway) g.railway.level = 3;
      g.warehouse.level = 3;
      return '岛屿、仓库、铁路和灯塔都已升到最高级';
    case 'skip': {
      const hours = Math.round(Number(cheat.hours));
      if (!Number.isFinite(hours) || hours < 1 || hours > 24 * 30) throw new GardenError('跳过的时间要在 1 小时到 30 天之间');
      g.testSkew = (g.testSkew ?? 0) + hours * 3600_000;
      return `时间已前进 ${hours} 小时`;
    }
  }
}
