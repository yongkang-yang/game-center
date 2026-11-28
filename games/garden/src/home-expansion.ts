import type { Garden } from './sim.js';
import { HOME } from './islands.js';

export const HOME_PROJECTS = ['home_land', 'home_cottage', 'home_pond', 'home_final_land', 'home_landscape'] as const;
export type HomeProject = typeof HOME_PROJECTS[number];
export const MANOR_LV3_RELEASE_ENABLED = true;
export const MANOR_LV3_REQUIRED = ['home_final_land', 'home_landscape'] as const;
export const MANOR_LV3_OPTIONAL = ['manor_fountain', 'manor_woodshop', 'manor_observatory'] as const;
export const manorLv3Optional = (id: string) => MANOR_LV3_OPTIONAL.some(project => project === id);
export const manorLv3Project = (id: string) => MANOR_LV3_REQUIRED.some(project => project === id) || manorLv3Optional(id);
export const manorLv3Available = (g: Partial<Pick<Garden, 'test'>>) => MANOR_LV3_RELEASE_ENABLED || g.test === true;
type Construction = Pick<Garden, 'expansion'>;
type State = Construction & Pick<Garden, 'islands'>;
export const homeProject = (id: string): id is HomeProject => (HOME_PROJECTS as readonly string[]).includes(id);
export const homeDone = (g: Construction, id: HomeProject) => g.expansion.built.some(b => b.project === id);
export const homeLv3Complete = (g: Construction) => MANOR_LV3_REQUIRED.every(id => homeDone(g, id));
export function homeTierLabel(g: State) {
  if (homeLv3Complete(g)) return '主岛 Lv.3';
  if (homeDone(g, 'home_final_land') || MANOR_LV3_REQUIRED.some(id => id === g.expansion.site?.project)) return '三级扩建中';
  if (homeComplete(g)) return '主岛 Lv.2';
  return homeDone(g, 'home_land') || g.expansion.site?.project === 'home_land' ? '二级扩建中' : '主岛 Lv.1';
}
export function homeTerrainLevel(g: State) {
  const island = g.islands.find(i => i.id === HOME);
  const earned = homeDone(g, 'home_final_land') ? 3 : homeDone(g, 'home_land') ? 2 : 1;
  return Math.min(3, Math.max(island?.terrainLevel ?? 1, island?.level ?? 1, earned));
}

/** Older saves stored the footprint in island.level, including test gardens with a pre-grown ring. */
export function syncHomeProgress(g: State) {
  const island = g.islands.find(i => i.id === HOME);
  if (!island) return;
  island.terrainLevel = homeTerrainLevel(g);
  island.level = homeLv3Complete(g) ? 3 : homeComplete(g) ? 2 : 1;
}
export const homePondLevel = (g: State) => homeLv3Complete(g) ? 3 : homeDone(g, 'home_pond') ? 2 : 1;
export const homeComplete = (g: Construction) => HOME_LV2_PROJECTS.every(id => homeDone(g, id));
export const fishCapacity = (g: State) => homePondLevel(g) >= 2 ? 16 : 10;
const HOME_LV2_PROJECTS = ['home_land', 'home_cottage', 'home_pond'] as const;
function manorCompletion(g: Construction) {
  const built = g.expansion.built;
  if (homeLv3Complete(g)) return built.find(b => b.project === 'home_landscape');
  if (homeComplete(g)) return built.filter(b => HOME_LV2_PROJECTS.some(id => id === b.project)).at(-1);
}

/** A short scene celebration for a final completion during a continuous garden visit. */
export class ManorCelebration {
  private watchingSince: number | null = null;
  private playedAt = -Infinity;
  private until = -Infinity;

  observe(g: Construction, now: number, frameTime: number) {
    const since = this.watchingSince;
    this.watchingSince ??= now;
    if (since === null) return;
    const built = manorCompletion(g);
    // Completion dates use the garden clock. The eight seconds of playback use the browser clock.
    if (built && built.at > since && built.at > this.playedAt && built.at <= now && now - built.at < 60_000) {
      this.playedAt = built.at;
      this.until = frameTime + 8000;
    }
  }

  pause() {
    this.watchingSince = null;
    this.playedAt = -Infinity;
    this.until = -Infinity;
  }

  active(frameTime: number) { return frameTime < this.until; }
}

/** Legacy saves can have a completion without a stored opening ceremony. */
export function homeLv3Milestones(g: State) {
  const result: { kind: 'foundation' | 'completion'; id: string; at: number; names: string[]; title: string }[] = [];
  const foundation = g.expansion.lv3Foundation;
  if (foundation) result.push({
    kind: 'foundation', id: `home:lv3-foundation:${foundation.at}`, at: foundation.at,
    names: foundation.names, title: '主岛三级奠基纪念',
  });
  const completion = homeLv3Complete(g) && g.expansion.built.find(b => b.project === 'home_landscape');
  if (completion) result.push({
    kind: 'completion', id: `built:home_landscape:${completion.at}`, at: completion.at,
    names: completion.names, title: '主岛三级竣工啦',
  });
  return result;
}

export function liveHomeLv3Milestones(g: State, now: number) {
  return homeLv3Milestones(g).filter(e => now >= e.at && now - e.at < 60_000);
}

export const POND_CENTER = { x: -4.7, z: 3.7 };
/** Grow towards the new west/south lawn; the old garden-facing bank and centre stay fixed. */
export function pondRadii(level: number, x: number, z: number) {
  return { rx: 1.55 + (level >= 2 && x < 0 ? .75 : 0), rz: 1.2 + (level >= 2 && z > 0 ? .65 : 0) };
}
export function pondPoint(level: number, angle: number, margin = 0) {
  const x = Math.cos(angle), z = Math.sin(angle), { rx, rz } = pondRadii(level, x, z);
  return { x: x * (rx + margin), z: z * (rz + margin) };
}
export function inPond(x: number, z: number, level = 1, margin = 0) {
  const dx = x - POND_CENTER.x, dz = z - POND_CENTER.z, { rx, rz } = pondRadii(level, dx, dz);
  return (dx / (rx + margin)) ** 2 + (dz / (rz + margin)) ** 2 < 1;
}
