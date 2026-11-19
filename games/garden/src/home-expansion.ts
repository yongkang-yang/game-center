import type { Garden } from './sim.js';

export const HOME_PROJECTS = ['home_land', 'home_cottage', 'home_pond', 'home_final_land', 'home_landscape'] as const;
export type HomeProject = typeof HOME_PROJECTS[number];
const HOME_LV2_PROJECTS = ['home_land', 'home_cottage', 'home_pond'] as const;
type Construction = Pick<Garden, 'expansion'>;
type State = Construction & Pick<Garden, 'islands'>;
export const homeProject = (id: string): id is HomeProject => (HOME_PROJECTS as readonly string[]).includes(id);
export const homeDone = (g: Construction, id: HomeProject) => g.expansion.built.some(b => b.project === id);
export const homeTerrainLevel = (g: State) => Math.min(3, Math.max(g.islands.find(i => i.id === 'home')?.level ?? 1, homeDone(g, 'home_final_land') ? 3 : homeDone(g, 'home_land') ? 2 : 1));
export const homePondLevel = (g: State) => homeDone(g, 'home_landscape') ? 3 : homeDone(g, 'home_pond') ? 2 : 1;
export const homeComplete = (g: Construction) => HOME_LV2_PROJECTS.every(id => homeDone(g, id));
export const fishCapacity = (g: State) => homePondLevel(g) >= 2 ? 16 : 10;

function manorCompletion(g: Construction) {
  const built = g.expansion.built;
  const landscape = built.find(b => b.project === 'home_landscape');
  if (landscape && homeDone(g, 'home_final_land')) return landscape;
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
