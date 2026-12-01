import { AMENITIES, amenityPlot } from './manor-amenities.js';
import type { Garden } from './sim.js';
import { FARM, FLOWER_ISLET, HOME, ISLAND_DESIGN, manorIslandPose, type IslandId } from './islands.js';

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
export function syncHomeProgress(g: State & Partial<Pick<Garden, 'notes'>>) {
  const island = g.islands.find(i => i.id === HOME);
  if (!island) return;
  island.terrainLevel = homeTerrainLevel(g);
  island.level = homeLv3Complete(g) ? 3 : homeComplete(g) ? 2 : 1;
  // Notes predate island-local storage. Their shuffled hints also move with the
  // grass beneath them, including a decoy on a different island from the note.
  for (const note of g.notes ?? []) {
    const p = note.place;
    if (!p?.island || (p.terrainLevel ?? 1) === island.terrainLevel) continue;
    const delta = (id: IslandId) => {
      const old = manorIslandPose(id, p.terrainLevel ?? 1).at;
      const next = manorIslandPose(id, island.terrainLevel).at;
      return { x: next.x - old.x, z: next.z - old.z };
    };
    const d = delta(p.island);
    if (p.x !== undefined) p.x += d.x;
    if (p.z !== undefined) p.z += d.z;
    if (p.cx !== undefined) p.cx += d.x;
    if (p.cz !== undefined) p.cz += d.z;
    for (const circle of p.areas ?? []) {
      // Legacy circles record island ground height, unique among these three lawns.
      const id = [FLOWER_ISLET, FARM].find(id => ISLAND_DESIGN[id].at.y === circle.y);
      if (!id) continue;
      const shift = delta(id);
      circle.x += shift.x;
      circle.z += shift.z;
    }
    p.terrainLevel = island.terrainLevel;
  }
}
export const homePondLevel = (g: State): 1 | 2 | 3 => homeLv3Complete(g) ? 3 : homeDone(g, 'home_pond') ? 2 : 1;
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

export type PondShape = 1 | 2 | 3 | 'legacy';
type PondOccupants = Partial<Pick<Garden, 'decor' | 'trees' | 'pet'>>;

// The steeply curving front bay can cross the side of the old basin even
// when its center is dry. Test its full footprint for each expanded bank once.
const oldFountainWet = new Set<PondShape>();
{
  const plot = amenityPlot({ expansion: { built: [{ project: 'manor_fountain' }] } }, 'fountain');
  for (const shape of [2, 3] as const) {
    for (let i = 0; i < 64; i++) {
      const angle = i * Math.PI / 32;
      const radius = plot.radius + .18;
      if (inPond(plot.x + radius * Math.cos(angle), plot.z + radius * Math.sin(angle), shape, .08)) {
        oldFountainWet.add(shape);
        break;
      }
    }
  }
}

/** Older shorelines remain available when the expanded bank would cover saved objects. */
export function homePondShape(g: State & PondOccupants): PondShape {
  const level = homePondLevel(g);
  if (level === 1) return 1;
  const fountain = amenityPlot(g, 'fountain');
  const oldFountain = fountain !== AMENITIES.fountain;
  const overlaps = (shape: PondShape) => {
    if (oldFountain && oldFountainWet.has(shape)) return true;
    const nearBank = (o: { island?: string; x: number; z: number }, margin: number) =>
      (o.island ?? HOME) === HOME && inPond(o.x, o.z, shape, margin + .16);
    return g.decor?.some(o => nearBank(o, ['bench', 'swing', 'arch'].includes(o.kind) ? .85 : .55))
      || g.trees?.some(o => nearBank(o, .75))
      || (g.pet?.bed && nearBank(g.pet.bed, .5));
  };
  if (overlaps(2)) return 'legacy';
  return level === 3 && !overlaps(3) ? 3 : 2;
}

function pondRadius(shape: PondShape, angle: number) {
  const x = Math.cos(angle), z = Math.sin(angle);
  const expanded = shape !== 1;
  const rx = x < 0 ? (shape === 3 ? 4.80 : shape === 2 ? 3.55 : expanded ? 2.3 : 1.55)
    : 1.55 + Math.max(0, z) ** 2 * (shape === 3 ? 5.2 : shape === 2 ? 1.35 : 0);
  const rz = z > 0 ? (shape === 3 ? 4.45 : shape === 2 ? 2.85 : expanded ? 1.85 : 1.2)
    : (shape === 3 ? .98 : shape === 2 ? 1.42 : 1.2);
  const scallop = shape === 2 || shape === 3
    ? (Math.sin(3 * angle + .72) - Math.sin(.72)) * .096 + Math.sin(5 * angle) * .094
    : 0;
  // The garden's southwest lantern stands at the inside shoulder of the cove.
  const coveAngle = Math.atan2(z, x);
  const lanternCove = (shape === 2 || shape === 3) && coveAngle > 0 && coveAngle < .44
    ? .70 * Math.sin(coveAngle * Math.PI / .44) ** 2 : 0;
  // The waterfront widens into the front lawn, along the diagonal between
  // the south fence and the island rim. Keep the lamp on its dry shoulder.
  const terraceArc = (coveAngle - .25) / 1.15;
  const frontBay = terraceArc > 0 && terraceArc < 1
    ? Math.sin(Math.PI * terraceArc) ** 2 * (shape === 3 ? 3.6 : shape === 2 ? .55 : 0)
    : 0;
  return 1 / Math.hypot(x / rx, z / rz) + scallop - lanternCove + frontBay;
}

/** Pond-local coordinates along the shoreline. Margin is measured radially in world units. */
export function pondPoint(shape: PondShape, angle: number, margin = 0) {
  const r = Math.max(0, pondRadius(shape, angle) + margin);
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}
export function inPond(x: number, z: number, shape: PondShape = 1, margin = 0) {
  const dx = x - POND_CENTER.x, dz = z - POND_CENTER.z;
  if (shape === 1 || shape === 'legacy') {
    const rx = shape === 'legacy' && dx < 0 ? 2.3 : 1.55;
    const rz = shape === 'legacy' && dz > 0 ? 1.85 : 1.2;
    return (dx / (rx + margin)) ** 2 + (dz / (rz + margin)) ** 2 < 1;
  }
  if (dx < -4.7 - margin || dx > 6.5 + margin || dz < -1.6 - margin || dz > 6.5 + margin) return false;
  return Math.hypot(dx, dz) < pondRadius(shape, Math.atan2(dz, dx)) + margin;
}
