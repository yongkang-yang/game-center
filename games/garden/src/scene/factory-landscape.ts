// The workshop island's grounds: a round square with a clock at its heart, flagged streets to every door, a yard for
// each workshop with its own materials, clipped hedges between the yards and planted borders along the rim.
// Streets, lots and docks come from the shared rules; the square keeps to the ground those rules already reserve.
import { WALKS, WORKSHOP_WALKS } from '../factory-walks';
import { FACTORIES, REFINERY_FOOTPRINT, WAREHOUSE_AT, factoryOf } from '../industry';
import { ISLAND_DESIGN } from '../islands';
import { SQUARE } from '../factory-square';
import { barrel, Geo, lantern, P, Rand, range, type V3 } from './artisan';
import { footing, hedge, rimBorder } from './island-borders';
import { BED, flowerClump, layPath, leafyBush, paveRings, paveStones, plantingSeason, topiary, type PavingStone } from './planting';
import { stoneGroup } from './pond-parts';
import { underLanding } from './port-docks';
import { crate, goodsPile, logPile, placed, plankStack, sack } from './yard-kit';

const at = ISLAND_DESIGN.factory.at;

/** The clock on the square: a stone foot in a ring of flowers, a turned post and four lit faces under a little roof. */
function clock(g: Geo, r: Rand, x: number, z: number) {
  const winter = plantingSeason() === 'winter', kerb = .52;
  for (const k of range(14)) { const a = k / 14 * 6.283; placed(g, x + Math.cos(a) * kerb, 0, z + Math.sin(a) * kerb, -a, () => g.box(0, 0, 0, .1, .13 + r.uniform(0, .015), .215, r.choice(['#d8d0be', '#c9c1b0', '#c1b59f']))); }
  g.cyl([x, 0, z], [x, .09, z], kerb - .03, '#6f5238', 14);
  const tones = BED[plantingSeason()];
  for (const k of range(15)) { const a = k * 2.4, q = .2 + .22 * Math.sqrt((k + .5) / 15); flowerClump(g, r, x + Math.cos(a) * q, z + Math.sin(a) * q, .08, .72, winter ? '#fffaf0' : tones[k % 3], k % 3 ? 'daisy' : 'cup'); }
  g.cyl([x, .08, z], [x, .26, z], .15, '#c9c1b0', 8, .13); g.cyl([x, .26, z], [x, .3, z], .165, '#d8d0be', 8);
  g.lathe(x, .3, z, [[.075, 0], [.05, .06], [.045, .5], [.07, .56], [.045, .6], [.04, .98], [.075, 1.04], [.09, 1.08]], '#33564f', 10);
  for (const y of [.86, .9]) g.cyl([x, y, z], [x, y + .02, z], .076, '#e0ab45', 10);
  const y = 1.38, s = .17; g.box(x, y, z, s * 2, .36, s * 2, '#33564f');
  for (const k of range(4)) placed(g, x, y + .18, z, k * Math.PI / 2, () => {
    g.cyl([0, 0, s], [0, 0, s + .02], .145, '#e0ab45', 16); g.cyl([0, 0, s + .018], [0, 0, s + .026], .125, P.window, 16);
    for (const h of range(12)) { const a = h / 12 * 6.283; g.box(Math.sin(a) * .1, Math.cos(a) * .1 - .008, s + .03, .012, .016, .006, '#4a3a2c'); }
    g.cyl([0, 0, s + .034], [.045, .05, s + .034], .008, '#4a3a2c', 4); g.cyl([0, 0, s + .037], [-.03, .09, s + .037], .006, '#4a3a2c', 4);
  });
  g.box(x, y + .36, z, s * 2 + .1, .035, s * 2 + .1, '#e0ab45');
  const e = s + .09, base = y + .395, apex: V3 = [x, base + .24, z], c: V3[] = [[x - e, base, z - e], [x + e, base, z - e], [x + e, base, z + e], [x - e, base, z + e]];
  for (const k of range(4)) g.tri(c[(k + 1) % 4], c[k], apex, k % 2 ? '#bf5940' : '#cf6a4c');
  g.cyl(apex, [x, base + .34, z], .012, '#e0ab45', 5); g.ell(x, base + .35, z, .03, .03, .03, '#f3c96a', 6, 4);
}

/** What lies ready beside each workshop, kept inside its own lot. */
function yard(g: Geo, r: Rand, id: string, x: number, z: number) {
  if (id === 'sawmill') { placed(g, x + 1.28, 0, z - 1.02, 1.45, () => logPile(g, r, 0, 0, 3, .95, .1)); placed(g, x - 1.05, 0, z + 1.62, .08, () => plankStack(g, r, 0, 0, 0, .8, .34, 3)); }
  if (id === 'brick_kiln') { placed(g, x - 1.28, 0, z - .55, .3, () => goodsPile(g, { brick: 8 }, true, 5)); placed(g, x + 1.2, 0, z + 1.2, -.2, () => goodsPile(g, { stone: 8 }, true, 8)); }
  if (id === 'glass_workshop') { g.ell(x + 1.32, 0, z + 1.95, .3, .2, .27, '#e6cf9a', 11, 5); g.ell(x + 1.05, 0, z + 2.08, .2, .12, .18, '#dcc288', 9, 4); }
  if (id === 'blacksmith') { placed(g, x + 1.62, 0, z + .8, .5, () => goodsPile(g, { ore: 8 }, true, 4)); barrel(g, x + 1.62, 0, z + .3, .8); }
  if (id === 'mixer') { g.ell(x - 1.15, 0, z + 1.3, .27, .18, .22, '#dcc288', 10, 5); g.ell(x - .75, 0, z + 1.42, .22, .14, .19, '#b9b3a6', 9, 4); }
}

export function factoryGrounds(level: number, outline: (a: number) => number, nearTrack: (x: number, z: number, width: number) => boolean, taken: (x: number, z: number, radius: number) => boolean) {
  const g = new Geo(), r = new Rand(2164), grown = level >= 2, { x: cx, z: cz, r: cr } = SQUARE;
  const lots = [...FACTORIES.filter(f => grown || !['blacksmith', 'mixer', 'refinery'].includes(f.id)).map(f => ({ id: f.id as string, x: f.x, z: f.z,
    hx: { sawmill: 1.75, brick_kiln: 1.55, glass_workshop: 1.65, blacksmith: 1.4, mixer: 1.5, refinery: REFINERY_FOOTPRINT.halfWidth + .25 }[f.id], hz: { sawmill: 1.55, brick_kiln: 1.4, glass_workshop: 1.55, blacksmith: 1.4, mixer: 1.2, refinery: REFINERY_FOOTPRINT.halfDepth + .25 }[f.id] })),
  { id: 'warehouse', ...WAREHOUSE_AT, hx: 1.3, hz: 1.35 }];
  const inLot = (x: number, z: number, q: number) => lots.some(l => Math.abs(x - l.x) < l.hx + q && Math.abs(z - l.z) < l.hz + q);

  // streets, knitted into the square
  const walk: PavingStone[] = [], blocked = (x: number, z: number) => Math.hypot(x - cx, z - cz) < cr + .1 || underLanding(x, z) || nearTrack(x, z, .85);
  for (const points of grown ? [...WALKS, ...WORKSHOP_WALKS] : WALKS) layPath(walk, r, points.map(([x, z]) => ({ x, z })), .3, blocked);
  paveStones(g, r, walk);
  paveRings(g, r, cx, cz, .012, [[.56, .8, 14], [.8, 1.0, 20], [1.0, cr, 24]], .024);
  g.cyl([cx, 0, cz], [cx, .013, cz], cr + .06, '#cdb288', 28);
  clock(g, r, cx, cz);

  const paved = (x: number, z: number, q: number) => Math.hypot(x - cx, z - cz) < cr + q || walk.some(s => Math.hypot(s.x - x, s.z - z) < s.r + q * .8);
  const free = (x: number, z: number, q: number) => !taken(x, z, q) && !paved(x, z, q) && !inLot(x, z, q) && !nearTrack(x, z, .95 + q) && !underLanding(x, z)
    && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => underLanding(x + a * q, z + b * q));
  rimBorder(g, outline, free, 58, { inset: .62, scale: .86 });
  // tubs of flowers and clipped box on the square's edge, clear of the streets
  for (const k of range(8)) { const a = k / 8 * 6.283 + .39, x = cx + Math.cos(a) * (cr + .2), z = cz + Math.sin(a) * (cr + .2); if (taken(x, z, .2) || walk.some(s => Math.hypot(s.x - x, s.z - z) < .4)) continue; topiary(g, r, x, 0, z, .17, k % 2 > 0); }

  const line = (a: [number, number], b: [number, number]) => {
    // hedges give way to streets and to whatever the players have put there
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .3)), p = (k: number): [number, number] => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
    let from = -1;
    for (const k of range(n + 1)) { const [x, z] = p(Math.min(n, k + .5)), ok = k < n && !taken(x, z, .2) && !paved(x, z, .1) && !nearTrack(x, z, 1) && !underLanding(x, z); if (ok && from < 0) from = k; if (!ok && from >= 0) { if (k - from > 1) hedge(g, r, p(from), p(k)); from = -1; } }
  };
  line([-4.35, .06], [-2.75, .06]); line([.35, -.62], [.35, -1.75]); line([.75, 3.55], [.75, 4.35]);
  if (grown) { line([-6.35, -2.75], [-5.35, -2.75]); line([.2, -4.35], [3.6, -4.35]); }
  for (const l of lots) if (!taken(l.x, l.z, 0)) yard(g, r, l.id, l.x, l.z);
  // planting at the foot of the walls
  const foot = (x: number, z: number, s: number, color: string) => { if (!taken(x, z, .25) && !paved(x, z, .16) && !nearTrack(x, z, 1.05)) footing(g, r, x, z, s, color); };
  const glass = factoryOf('glass_workshop')!, kiln = factoryOf('brick_kiln')!, mill = factoryOf('sawmill')!, { x: wx, z: wz } = WAREHOUSE_AT;
  for (const [x, z, s, c] of [[glass.x - 1.72, glass.z + .55, .8, '#f4869f'], [glass.x - 1.72, glass.z - .3, .7, '#fff6ec'], [glass.x - 1.7, glass.z - 1.1, .85, '#a886e6'], [glass.x + 1.72, glass.z + .4, .8, '#ffcf4d'],
    [kiln.x - 1.55, kiln.z + .45, .75, '#ffcf4d'], [kiln.x + 1.62, kiln.z - .5, .85, '#fff6ec'], [mill.x + 1.72, mill.z + .05, .7, '#8fa4f0'],
    [wx + 1.32, wz + .6, .75, '#fff6ec'], [wx + 1.32, wz - .3, .85, '#ee93b8'], [wx + 1.3, wz - 1.05, .7, '#ffcf4d'], [wx - 1.3, wz + .5, .8, '#a886e6']] as const) foot(x, z, s, c);
  if (!taken(wx + 1.45, wz + 1.35, .25)) { crate(g, wx + 1.42, 0, wz + 1.12, .3); sack(g, r, wx + 1.72, 0, wz + 1.2, .8); }

  // a green in front of the square, with a tree-shaded look: loose clumps of flowers in two broad drifts and a few stones
  const season = plantingSeason();
  for (const [x, z, tone, head] of [[-2.0, 3.65, 0, 'cup'], [-3.1, 3.85, 1, 'spire'], [2.0, 4.15, 2, 'star']] as const) for (const k of range(11)) { const a = k * 2.4, q = .52 * Math.sqrt((k + .3) / 11), px = x + Math.cos(a) * q * 1.5, pz = z + Math.sin(a) * q * .8; if (free(px, pz, .12)) flowerClump(g, r, px, pz, 0, .95, BED[season][tone], head); }
  for (const [x, z, s] of [[-1.05, 3.95, .16], [3.05, 4.2, .15], [-2.85, .55, .13]] as const) if (free(x, z, s)) stoneGroup(g, r, x, .06, z, s);
  for (const [x, z] of [[-1.62, 3.05], [-2.05, .62]] as const) if (free(x, z, .28)) leafyBush(g, r, [x, .17, z], [.3, .24, .27], undefined, [BED[season][1]], 1);
  if (level >= 3) for (const [x, z] of [[cx - 1.05, cz + 1.05], [cx + 1.05, cz - 1.05], [cx + 1.05, cz + 1.05]]) if (!taken(x, z, .15) && !walk.some(s => Math.hypot(s.x - x, s.z - z) < .28)) lantern(g, x, z, 0, .72);
  return g;
}
