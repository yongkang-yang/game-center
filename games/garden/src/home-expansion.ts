import type { Garden } from './sim.js';

export const HOME_PROJECTS = ['home_land', 'home_cottage', 'home_pond', 'home_final_land', 'home_landscape'] as const;
export type HomeProject = typeof HOME_PROJECTS[number];
type State = Pick<Garden, 'expansion' | 'islands'>;
export const homeProject = (id: string): id is HomeProject => (HOME_PROJECTS as readonly string[]).includes(id);
export const homeDone = (g: State, id: HomeProject) => g.expansion.built.some(b => b.project === id);
export const homeTerrainLevel = (g: State) => Math.min(3, Math.max(g.islands.find(i => i.id === 'home')?.level ?? 1, homeDone(g, 'home_final_land') ? 3 : homeDone(g, 'home_land') ? 2 : 1));
export const homePondLevel = (g: State) => homeDone(g, 'home_landscape') ? 3 : homeDone(g, 'home_pond') ? 2 : 1;
export const homeComplete = (g: State) => ['home_land','home_cottage','home_pond'].every(id => homeDone(g, id as HomeProject));
export const fishCapacity = (g: State) => homePondLevel(g) >= 2 ? 16 : 10;
/** Only the last subproject celebrates the whole tier, regardless of the chosen order. */
export function homeFinalCompletion(g: State, id: string) {
  if (!homeProject(id)) return false;
  if (id === 'home_landscape') return homeDone(g, 'home_final_land') && homeDone(g, 'home_landscape');
  if (id === 'home_final_land' || !homeComplete(g)) return false;
  return g.expansion.built.filter(b => ['home_land','home_cottage','home_pond'].includes(b.project)).at(-1)?.project === id;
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
