// What to build next on a resource island, in the order its goods travel: gather, load, ship, then the rest.
// The islands' own panels and the needs bar read the same answer.
import { isBuilt } from './expansion.js';
import { hasResourceIsland } from './resource-island.js';
import { hasPortAccess, hasVolcano } from './volcano-island.js';
import { hasSnow } from './snow-island.js';
import { hasTropical } from './tropical-island.js';
import type { Garden } from './sim.js';

export type GuidedIsland = 'beach' | 'volcano' | 'snow' | 'tropical';
export interface FacilityStep { id: string; name: string; why: string; building?: boolean }
type Row = readonly [id: string, name: string, why: string];

/** Each row needs only the rows above it (tests/resource-flow.test.ts checks this against the build rules). */
export const FACILITY_ORDER: Record<GuidedIsland, readonly Row[]> = {
  beach: [
    ['sand', '采沙点', '沙子能烧成玻璃，后面的扩建都要用'],
    ['port', '海滩港口', '采到的东西先集中到港口，才能装船'],
    ['sailboat', '飞行帆船', '有了船，沙子、原木和石头才能运回工业港'],
    ['logging', '伐木区', '原木能锯成木板'],
    ['quarry', '采石场', '石头能烧成砖、拌成水泥'],
  ],
  volcano: [
    ['anchor', '工业港锚台', '飞艇要有地方卸货'],
    ['mine', '矿场', '金属矿能打成金属件和钢梁'],
    ['mooring', '系泊站', '矿石先集中到系泊站，才能装上飞艇'],
    ['airship', '熔岩飞艇', '有了飞艇，矿石才能运回工业港'],
    ['oil', '油井', '原油能炼成灯塔要用的燃油'],
  ],
  snow: [
    ['mine', '采矿点', '冰晶、寒铁矿和寒玉都从这里来'],
    ['station', '装卸站', '矿石先集中到装卸站，才能装上缆车'],
    ['cable', '缆车', '有了缆车，冰晶才能运回工业港'],
  ],
  tropical: [
    ['seed', '种子采集区', '种子能用来扩建机场栈桥、做热带盆景'],
    ['depot', '航空装卸站', '货物先集中到装卸站，才能装上货机'],
    ['herb', '灵草培育区', '灵草能催花，灵木能搭小亭子'],
  ],
};
/** A panel's cards in the order worth building them; anything the guide does not list (the freighter) stays last. */
export function inOrder<T extends string>(island: GuidedIsland, ids: readonly T[]): T[] {
  const at = (id: string) => { const i = FACILITY_ORDER[island].findIndex(r => r[0] === id); return i < 0 ? 99 : i; };
  return [...ids].sort((a, b) => at(a) - at(b));
}
const facilitiesOf = (g: Garden, island: GuidedIsland) => (island === 'beach' ? hasResourceIsland(g) && g.resourceIsland
  : island === 'volcano' ? hasPortAccess(g) && g.volcanoIsland : island === 'snow' ? hasSnow(g) && g.snowIsland : hasTropical(g) && g.tropicalIsland) || undefined;

export function nextFacility(g: Garden, island: GuidedIsland): FacilityStep | undefined {
  const f = facilitiesOf(g, island)?.facilities as Record<string, { level: number; construction?: unknown }> | undefined;
  if (!f) return;
  for (const [id, name, why] of FACILITY_ORDER[island]) {
    // the harbour's half of the line is a building project first; until it stands the plan is what to follow
    if (island === 'volcano' && !(id === 'anchor' ? isBuilt(g, 'volcano_anchor') : hasVolcano(g))) return;
    if (!f[id].level) return { id, name, why, ...(f[id].construction ? { building: true } : {}) };
  }
}
export function facilityHint(g: Garden, island: GuidedIsland) {
  const s = nextFacility(g, island);
  return !s ? '' : `<p class="facility-hint">${s.building ? `正在建${s.name}` : `下一步：建${s.name}`} · ${s.why}</p>`;
}
