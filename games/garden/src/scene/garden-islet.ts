// The finished Lv3 manor's flower garden: rose arch, cherry tree, bench, winding path and deep flower beds.
// Built around its own origin; the props the dog walks around come from the shared island rules.
import { GARDEN_ISLET_PROPS as AT, gardenIsletOutline } from '../islands';
import { Geo, P, Rand, lantern } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';

/** A low drift: leaves first, then blossoms clearly above them. */
export function flowerDrift(g: Geo, r: Rand, x: number, z: number, n = 4, spread = .22, y = 0) {
  for (let k = 0; k < n; k++) {
    const px = x + r.uniform(-spread, spread), pz = z + r.uniform(-spread, spread), color = r.choice([P.pink, P.yellow, P.white, P.purple]);
    g.ell(px, y + .07, pz, .13, .09, .12, r.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
    for (let b = 0; b < 3; b++) g.ell(px + r.uniform(-.08, .08), y + r.uniform(.17, .23), pz + r.uniform(-.08, .08), .05, .04, .05, color, 5, 3);
  }
}

export function gardenIslet(season: Season, leaves: string[]) {
  const ground = new Geo(), detail = new Geo(), r = new Rand(23), winter = season === 'winter';
  art.island(ground, gardenIsletOutline, 0, 0, 0, 3.2, 23, season, { vines: 12, pillars: 10, stones: 16,
    keepOut: (x, z) => Math.hypot(x + 1.05, z - 2.95) < .95 }); // the bridge landing stays open
  art.tree(detail, r, AT.sakura.x, AT.sakura.z, .62, ['#f4b4c6', '#f8cad6', '#ea9eb4', '#fcdde5'], false);
  art.tree(detail, r, AT.tree.x, AT.tree.z, .34, leaves, winter);

  const mid = (AT.archLeft.x + AT.archRight.x) / 2, half = (AT.archRight.x - AT.archLeft.x) / 2, az = AT.archLeft.z;
  for (const side of [-1, 1]) for (const dz of [-.14, .14]) detail.cyl([mid + side * half, 0, az + dz], [mid + side * half, 1.45, az + dz], .04, '#f2ece0', 6);
  for (let k = 0; k <= 22; k++) {
    // up one post, over the top and down the other
    const t = k / 22, a = Math.PI * (t - .25) / .5;
    const [vx, vy] = t < .25 ? [mid - half, t / .25 * 1.4] : t > .75 ? [mid + half, (1 - t) / .25 * 1.4]
      : [mid - Math.cos(a) * half, 1.4 + Math.sin(a) * .55];
    detail.ell(vx, vy, az, .15, .13, .22, r.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
    detail.ell(vx + r.uniform(-.06, .06), vy + .08, az + .20, .08, .075, .06, r.choice([P.pink, '#ff98b6', P.white]), 6, 3);
  }
  const { x: bx, z: bz } = AT.bench;
  detail.box(bx, .26, bz, .34, .06, .95, P.woodlight);
  detail.box(bx + .17, .38, bz, .05, .22, .95, P.woodmid);
  for (const s of [-.36, .36]) detail.box(bx, 0, bz + s, .28, .26, .07, P.wooddark);

  // From the bridge landing, through the middle and under the arch.
  for (const [x, z] of [[-1.0, 2.55], [-.72, 2.1], [-.38, 1.62], [.02, 1.15], [.2, .62], [.1, .08], [-.06, -.46], [-.1, -1.0], [-.08, -1.5], [-.08, -2.05]] as const) {
    detail.ell(x, .022, z, .27, .03, .21, r.choice(['#dfd5c0', '#d5cab4', '#e7dec9']), 7, 3);
    detail.ell(x + r.uniform(.28, .36), .02, z + r.uniform(-.1, .1), .15, .026, .13, r.choice(['#dfd5c0', '#d5cab4']), 6, 3);
  }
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
