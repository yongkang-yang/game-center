// Ordinary, public scene descriptions only. No story names, identities or unlock data.
import { LANDSCAPE, landscapeItem } from './landscape';
import { alongLink, linksFor, HOME, FLOWER_ISLET } from './islands';
import { PET_DOOR, HOUR, regrown, type Garden } from './sim';

export type ObservationTarget = { kind: 'landscape'; id: string } | { kind: 'ground'; x: number; z: number } | { kind: 'dog'; x: number; z: number };
export interface GardenObservation {
  line: string;
  motion?: 'sniff' | 'glance';
  target: ObservationTarget;
}
/** BD-283 integration seam: a suggestion is NOT a discovery or an authorized fact.
 * The future adapter must validate membership, effective action/location and personal
 * knowledge on the server. No persistence, retry queue, story IDs or API in this PR.
 */
export type ObservationSuggestionPort = (target: ObservationTarget) => void | Promise<void>;
export const ignoreObservationSuggestion: ObservationSuggestionPort = () => {};

export function ordinaryObservation(g: Garden, target: ObservationTarget, now: number): GardenObservation | null {
  const result = (line: string, motion?: GardenObservation['motion']) => ({ line, motion, target });
  if (target.kind === 'dog') {
    if (!g.pet || Math.hypot(target.x - PET_DOOR.x, target.z - PET_DOOR.z) > 1.4) return null;
    return result('它先望了一眼门，才转过头来。', 'glance');
  }
  if (target.kind === 'landscape') {
    const item = landscapeItem(target.id);
    if (!item || item.kind !== 'mushroom' || (g.cleared.includes(item.id) && !regrown(g, now).has(item.id))) return null;
    const raining = g.weather && now - g.weather.at < 12 * HOUR && ['drizzle', 'rain', 'heavy', 'thunder', 'sleet', 'hail'].includes(g.weather.kind)
      || g.happenings.some(h => ['rain', 'storm', 'realrain'].includes(h.kind) && h.until > now);
    const afterRain = g.rainAt > 0 && now >= g.rainAt && now - g.rainAt < 24 * HOUR;
    return result(raining ? '雨水顺着小蘑菇的边缘落进草里。' : afterRain ? '雨停以后，草地里有几朵小蘑菇。' : '几朵小蘑菇挤在草叶之间。', 'sniff');
  }
  const bridge = linksFor(g.islands, 'bridge').find(l => l.a.island === HOME && l.b.island === FLOWER_ISLET);
  if (bridge) {
    const b = alongLink(bridge, target.x, target.z);
    if (b.t > 0.05 && b.t < 0.95 && b.d < 0.4) return result('绳子绕过木板边缘，板缝下露着一线云海。', 'sniff');
  }
  // Repeatable, dog/rain/mushroom-independent optional encounter, without reviving scenery.
  if (LANDSCAPE.some(item => item.kind === 'mushroom' && Math.hypot(item.x - target.x, item.z - target.z) < 1.6)) return result('风从草地上吹过，草叶低下去，又慢慢立起来。');
  return null;
}

/** Page-local pacing only; never used as story memory. A suppressed display consumes nothing. */
export class ObservationPacing {
  private next = 0;
  ready(now: number) { return now >= this.next; }
  take(now: number) {
    if (!this.ready(now)) return false;
    this.next = now + 90_000;
    return true;
  }
  reset() { this.next = 0; }
}
