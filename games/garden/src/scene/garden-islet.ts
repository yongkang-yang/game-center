import { GARDEN_ISLET_WALK } from '../island-placement';
// The finished Lv3 manor's flower garden: rose arch, cherry tree, bench, winding path and deep flower beds.
// Built around its own origin; the props the dog walks around come from the shared island rules.
import { GARDEN_ISLET_PROPS as AT, gardenIsletOutline } from '../islands';
import { Geo, P, Rand, lantern } from './artisan';
import * as art from './scenery';
import { IVY, ivyLeaf, starFlower } from './island-mesh';
import { flowerDrift, layPath, paveStones, type PavingStone } from './planting';
import type { Season } from './scenery';
import { CHERRY, speciesTree } from './species-trees';

export { flowerDrift };

export function gardenIslet(season: Season, leaves: string[]) {
  const ground = new Geo(), detail = new Geo(), r = new Rand(23), winter = season === 'winter';
  art.island(ground, gardenIsletOutline, 0, 0, 0, 3.2, 23, season, { vines: 12, pillars: 10, stones: 16,
    keepOut: (x, z) => Math.hypot(x + 1.05, z - 2.95) < .95 }); // the bridge landing stays open
  speciesTree(detail, r, { kind: 'sakura', season, leaves: CHERRY, stage: 2, size: .96, at: [AT.sakura.x, 0, AT.sakura.z] });
  art.tree(detail, r, AT.tree.x, AT.tree.z, .34, leaves, winter);

  const mid = (AT.archLeft.x + AT.archRight.x) / 2, half = (AT.archRight.x - AT.archLeft.x) / 2, az = AT.archLeft.z;
  for (const side of [-1, 1]) for (const dz of [-.14, .14]) detail.cyl([mid + side * half, 0, az + dz], [mid + side * half, 1.45, az + dz], .04, '#f2ece0', 6);
  for (let k = 0; k <= 22; k++) {
    // up one post, over the top and down the other
    const t = k / 22, a = Math.PI * (t - .25) / .5;
    const [vx, vy] = t < .25 ? [mid - half, t / .25 * 1.4] : t > .75 ? [mid + half, (1 - t) / .25 * 1.4]
      : [mid - Math.cos(a) * half, 1.4 + Math.sin(a) * .55];
    for (let i = 0; i < 16; i++) {
      const u = r.uniform(0, 6.283), v = r.uniform(-.17, .17), out: [number, number, number] = [Math.cos(u), Math.sin(u) * .7, v * 4];
      ivyLeaf(detail, [vx + Math.cos(u) * .07, vy + Math.sin(u) * .07, az + v], [r.uniform(-.6, .6), -.7, r.uniform(-.5, .5)], out, r.uniform(.09, .14), r.choice(IVY[season]), r.choice(IVY[season]));
    }
    if (!winter) for (let i = 0; i < 3; i++) starFlower(detail, r, [vx + r.uniform(-.1, .1), vy + r.uniform(-.07, .1), az + .2], [r.uniform(-.4, .4), .3, 1], r.uniform(.07, .1), r.choice([P.pink, '#ff98b6', '#fff1f2']));
  }
  const { x: bx, z: bz } = AT.bench;
  detail.box(bx, .26, bz, .34, .06, .95, P.woodlight);
  detail.box(bx + .17, .38, bz, .05, .22, .95, P.woodmid);
  for (const s of [-.36, .36]) detail.box(bx, 0, bz + s, .28, .26, .07, P.wooddark);

  // From the bridge landing, through the middle and under the arch.
  const walk: PavingStone[] = [];
  layPath(walk, r, GARDEN_ISLET_WALK.map(([x, z]) => ({ x, z })), .26);
  paveStones(detail, r, walk);
  // Beds hug the rim, leaving the middle open.
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12 + .13;
    if (Math.abs(Math.atan2(Math.sin(a - 1.93), Math.cos(a - 1.93))) < .3) continue; // the bridge landing
    const d = gardenIsletOutline(a) - .52;
    flowerDrift(detail, r, Math.cos(a) * d, Math.sin(a) * d, 7, .24);
  }
  for (const [x, z] of [[-1.25, .0], [-1.2, -.95], [.95, -1.0], [1.05, 1.15], [-1.35, 1.35]] as const) flowerDrift(detail, r, x, z, 9, .34);
  lantern(detail, AT.lantern.x, AT.lantern.z, 0, .8);
  return { ground, detail };
}
