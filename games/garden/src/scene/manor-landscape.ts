import { CatmullRomCurve3, Group, Mesh, PointLight, Vector3, type MeshStandardMaterial } from 'three';
import { constructionSiteOn, deliveredShare, shownIslands, type Site } from '../expansion';
import { homeComplete, homeLv3Complete, homePondShape, homeTerrainLevel, inPond, manorLv3Project, POND_FALL_ANGLE, pondCenter, pondPoint, type PondShape } from '../home-expansion';
import { AMENITIES, amenityPlot, builtAmenities, type Amenity } from '../manor-amenities';
import { HOME, homeOutline, bridgeLanding, linkEnds, linksFor, manorGrassOutline } from '../islands';
import { COTTAGE_AT, cottagePoint, cottageShift, inCottage, wideDecor } from '../layout';
import { manorGroundProps } from '../manor-grounds';
import { LANDSCAPE, LV2_RESERVED } from '../landscape';
import { inSecondaryCottage } from '../secondary-cottage';
import { originalPresent, type Garden } from '../sim';
import { Geo, GLOW_MAT, P, Rand, lantern, lanternBox, lanternGlowY, type V3 } from './artisan';
import { boulder, FIELD_STONE, IVY, ivyLeaf, starFlower } from './island-mesh';
import { flowerDrift, layPath, leafyBush, paveStones, plantingSeason, pottedPlant, topiary, type PavingStone } from './planting';
import { cypress, shrub, tree, TREE_BY_SEASON } from './scenery';

const TAU = Math.PI * 2;
const PAVING = ['#c6b298', '#cbb8a0', '#cebaa0', '#c2ad92', '#c9b49a'];
const polar = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];

/** Follow the walkable lawn inside the actual grass cap, clear of its undulating edge. */
export function manorWalkRadius(a: number, level = 3) {
  const ring = (level - 1) * 1.5;
  const walkable = 1 / Math.hypot(Math.cos(a) / (8.2 + ring), Math.sin(a) / (7 + ring));
  return Math.min(walkable - .55, homeOutline(level)(a) * .92 - .45);
}

type Point = { x: number; z: number };
const pathPoint = (a: number): Point => {
  const r = manorWalkRadius(a) - .26 + .33 * Math.sin(a * 3 + .9) + .21 * Math.cos(a * 5 - .4);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};

export function manorPathSegments(g: Garden) {
  const pondShape = homePondShape(g), water = pondCenter(pondShape), shift = cottageShift(g);
  const loop = Array.from({ length: 100 }, (_, i) => pathPoint(i * TAU / 100));
  const atCottage = (across: number, forward: number) => {
    const [x, z] = cottagePoint(across, forward);
    return { x: x + shift.x, z: z + shift.z };
  };
  const loopAnchors = [
    [pathPoint(3.11), { x: -7.85, z: .30 }, { x: -6.65, z: .45 }, atCottage(.05, 3.3), atCottage(.05, 2.16)],
    [pathPoint(1.78), { x: -1.69, z: 6.10 }, { x: -1.47, z: 4.75 }, { x: -.64, z: 4.02 }, { x: 0, z: 3.70 }],
  ];
  if (builtAmenities(g).includes('woodshop')) {
    const shop = amenityPlot(g, 'woodshop');
    const door = { x: shop.x - .42, z: shop.z + shop.radius + .32 };
    const angle = Math.atan2(door.z + 1.15, door.x);
    loopAnchors.push([pathPoint(angle), { x: door.x + .55, z: door.z + .52 }, door]);
  }
  for (const angle of [1.12, 1.91]) {
    const dock = pondPoint(pondShape, angle, .38);
    const at = { x: water.x + dock.x, z: water.z + dock.z };
    const start = pathPoint(Math.atan2(at.z, at.x));
    if (Math.hypot(start.x - at.x, start.z - at.z) > .4) loopAnchors.push([start, at]);
  }
  for (const bridge of linksFor(shownIslands(g), 'bridge').filter(link => link.a.island === HOME)) {
    const { a } = linkEnds(bridge);
    const angle = Math.atan2(a.z, a.x);
    const landing = bridgeLanding(bridge);
    loopAnchors.push([pathPoint(angle + (angle > 0 ? .06 : .05)),
      { x: landing.x * .98, z: landing.z * .98 }, landing]);
  }
  const branches = loopAnchors.map(points => {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(p.x, 0, p.z)));
    return curve.getSpacedPoints(Math.ceil(curve.getLength() / .25));
  });
  const footprints = [
    ...g.decor.map(o => ({ ...o, radius: wideDecor(o.kind) ? .85 : .50 })),
    ...g.trees.map(o => ({ ...o, radius: .75 })),
    ...(g.pet?.bed ? [{ ...g.pet.bed, radius: .5 }] : []),
  ].filter(o => (o.island ?? HOME) === HOME);
  const parcels = (Object.keys(AMENITIES) as Amenity[]).map(kind => amenityPlot(g, kind));
  const occupied = (x: number, z: number, width: number, route: number) => {
    const dx = x - shift.x - COTTAGE_AT.x, dz = z - shift.z - COTTAGE_AT.z;
    const across = dx * Math.cos(COTTAGE_AT.rot) - dz * Math.sin(COTTAGE_AT.rot);
    const forward = dx * Math.sin(COTTAGE_AT.rot) + dz * Math.cos(COTTAGE_AT.rot);
    const atSteps = route === 1 && Math.abs(across) < .45 && forward >= 2.14;
    return footprints.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + width)
      || inPond(x, z, pondShape, width + .18)
      || (!atSteps && inCottage(x - shift.x, z - shift.z, width - .25))
      || inSecondaryCottage(x, z, width)
      || parcels.some(a => Math.hypot(x - a.x, z - a.z) < a.radius + width);
  };

  return [[...loop, loop[0]], ...branches].flatMap((points, route) => points.slice(1).flatMap((b, i) => {
    const a = points[i], dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (length < .02) return [];
    const width = (j: number) => (route ? .24 : .31) + .098 * Math.sin(j * .24 + route) + .044 * Math.sin(j * 1.21);
    const wa = width(i), wb = width(route ? i + 1 : (i + 1) % loop.length);
    const reach = Math.max(wa, wb) + length / 2 + .12;
    if (occupied((a.x + b.x) / 2, (a.z + b.z) / 2, reach, route)) return [];
    return [{ a, b, nx: -dz / length, nz: dx / length, wa, wb, route }];
  }));
}

/** Lays a smooth, slightly wandering flagstone walk through `points`; the caller paves every route together. */
function pave(stones: PavingStone[], random: Rand, points: Point[], blocked: (x: number, z: number) => boolean, half = .4) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(p.x, 0, p.z)));
  layPath(stones, random, curve.getSpacedPoints(Math.max(3, Math.ceil(curve.getLength() / .3))), half, blocked);
}

/** Draw the furniture that the shared rules say is standing. */
function furnish(geo: Geo, random: Rand, g: Garden) {
  for (const p of manorGroundProps(g)) {
    if (p.kind === 'fence') {
      const steps = Math.max(2, Math.round(Math.hypot(p.x2 - p.x, p.z2 - p.z) / .6));
      for (let i = 0; i <= steps; i++) {
        const x = p.x + (p.x2 - p.x) * i / steps, z = p.z + (p.z2 - p.z) * i / steps;
        geo.cyl([x, 0, z], [x, .46, z], .038, P.wooddark, 6);
        geo.cyl([x, .46, z], [x, .49, z], .044, P.woodlight, 6);
      }
      for (const y of [.35, .18]) geo.cyl([p.x, y, p.z], [p.x2, y, p.z2], .025, P.woodmid, 5);
    } else if (p.kind === 'lamp') lantern(geo, p.x, p.z, 0, .84);
    else if (p.kind === 'cypress') cypress(geo, new Rand(Math.round(p.x * 100 + p.z * 1000)), p.x, p.z, .34 + .04 * Math.sin(p.x * 3));
    else if (p.kind === 'hedge') {
      // a clipped box hedge in a low plank trough
      geo.box(p.x, 0, p.z, 1.5, .13, .3, P.woodmid, p.rot); geo.box(p.x, .13, p.z, 1.42, .02, .22, P.soil3, p.rot);
      const own = new Rand(41); for (let i = 0; i < 7; i++) leafyBush(geo, own, [p.x - .6 + i * .2, .2, p.z], [.13, .11, .12], undefined, i % 2 ? ['#fffaf0'] : [], 1, true);
    } else if (p.kind === 'tree') tree(geo, random, p.x, p.z, .66, plantingSeason() === 'summer' ? [P.leaf2, P.leaf3, '#8fb653'] : TREE_BY_SEASON[plantingSeason()], plantingSeason() === 'winter', 0);
    else if (p.kind === 'table') {
      geo.cyl([p.x, 0, p.z], [p.x, .36, p.z], .09, P.wooddark, 7);
      geo.cyl([p.x, .36, p.z], [p.x, .42, p.z], .40, P.woodlight, 10);
      geo.ell(p.x + .08, .47, p.z - .05, .09, .07, .09, P.white, 7, 4);
      for (const a of [.5, 2.6, 4.7]) {
        const x = p.x + Math.cos(a) * .58, z = p.z + Math.sin(a) * .58;
        geo.cyl([x, 0, z], [x, .24, z], .13, P.woodmid, 7);
      }
    } else if (p.kind === 'bench') {
      geo.box(p.x, .24, p.z, .86, .06, .34, P.woodlight, p.rot);
      geo.box(p.x - Math.sin(p.rot) * .13, .36, p.z - Math.cos(p.rot) * .13, .86, .20, .05, P.woodmid, p.rot);
      for (const s of [-.34, .34]) geo.box(p.x + Math.cos(p.rot) * s, 0, p.z - Math.sin(p.rot) * s, .07, .24, .30, P.wooddark, p.rot);
    }
  }
}

const placedOnLawn = (g: Garden) => [
  ...g.decor.map(o => ({ ...o, r: wideDecor(o.kind) ? .85 : .5 })),
  ...g.trees.map(o => ({ ...o, r: .5 })),
  ...(g.pet?.bed ? [{ ...g.pet.bed, r: .5 }] : []),
].filter(o => (o.island ?? HOME) === HOME);

type Covered = (x: number, z: number) => boolean;
/** A quick test for ground hidden under paving. */
function underPaving(stones: readonly PavingStone[]): Covered {
  const cells = new Map<string, PavingStone[]>(), key = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  for (const s of stones) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const k = key(s.x + i * .5, s.z + j * .5), cell = cells.get(k);
    if (cell) cell.push(s); else cells.set(k, [s]);
  }
  return (x, z) => (cells.get(key(x, z)) ?? []).some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < (s.r + .06) ** 2);
}

/** Dressing for the turf outside the placeable lawn: lamp posts, low stone piers, topiary and flowers, never in the way. */
function rimPlanting(geo: Geo, r: Rand, g: Garden, stones: readonly PavingStone[], shape: PondShape) {
  const water = pondCenter(shape), bridges = linksFor(shownIslands(g), 'bridge').filter(l => l.a.island === HOME).map(l => l.a);
  const paved = underPaving(stones), n = 58;
  for (let k = 0; k < n; k++) {
    const a = ((k + r.uniform(-.25, .25)) / n) * TAU, edge = manorGrassOutline(a), d = edge - r.uniform(.34, .5);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if ((x / 10.9) ** 2 + (z / 9.9) ** 2 < 1.05 || paved(x, z)) continue;
    if (bridges.some(b => Math.hypot(b.x - x, b.z - z) < 1.35) || inPond(x, z, shape, .9)) continue;
    if (Math.hypot(water.x - x, water.z - z) < 1) continue;
    const kind = k % 6;
    if (kind === 0) {
      // a low stone pier with a pot on it
      geo.box(x, 0, z, .24, .05, .24, P.stone, -a);
      geo.box(x, .05, z, .18, .3, .18, '#d8ccb6', -a);
      geo.box(x, .35, z, .24, .05, .24, '#e6dcc8', -a);
      if (k % 12 === 0) pottedPlant(geo, r, x, .4, z, .34, k % 24 === 0);
      flowerDrift(geo, r, x - Math.sin(a) * .45, z + Math.cos(a) * .45, 3, .16);
    } else if (kind === 3 && z < 0) topiary(geo, r, x, 0, z, r.uniform(.24, .32), true);
    else if (kind === 2 || kind === 5) {
      boulder(geo, r, [x, .08, z], [r.uniform(.2, .3), r.uniform(.16, .24), r.uniform(.18, .24)], FIELD_STONE, 17);
      boulder(geo, r, [x - Math.sin(a) * .34, .04, z + Math.cos(a) * .34], [.15, .13, .14], FIELD_STONE, 14);
      leafyBush(geo, r, [x + Math.sin(a) * .36, .13, z - Math.cos(a) * .36], [.22, .18, .21], undefined, [['#fffaf0', '#f28fae', '#a98adb'][k % 3]], .9);
    } else flowerDrift(geo, r, x, z, 4 + (k % 3), .24);
  }
}

function perimeter(g: Garden, glow: MeshStandardMaterial) {
  const geo = new Geo(), random = new Rand(214);
  const stones: PavingStone[] = [];
  for (const { a, b, wa, wb, route } of manorPathSegments(g)) {
    const width = wa + wb;
    layPath(stones, random, [a, b], route > 0 ? Math.min(.36, width * .62) : width * .66);
  }
  // Edge groups stay beyond the placeable lawn. Low plants leave the sky and the two-person estate open.
  for (const a of [.4, 1.35, 2.05, 3.14, 4.1, 4.78, 5.9]) {
    const r = manorGrassOutline(a) * .92;
    const [x, , z] = polar(a, r, 0);
    const placeable = (x / 10.9) ** 2 + (z / 9.9) ** 2;
    if (placeable < 1.12) continue;
    shrub(geo, random, x, z, .5);
    boulder(geo, random, [x + .24, .07, z - .2], [.2, .17, .17], FIELD_STONE, 16);
    boulder(geo, random, [x - .22, .04, z + .2], [.13, .11, .12], FIELD_STONE, 13);
  }

  const placed = placedOnLawn(g), shape = homePondShape(g), shift = cottageShift(g);
  const clearAt = (x: number, z: number, r: number) => !placed.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r);
  const fountain = amenityPlot(g, 'fountain'), shop = amenityPlot(g, 'woodshop'), tower = amenityPlot(g, 'observatory');
  const built = builtAmenities(g);
  furnish(geo, random, g);

  const blocked = (x: number, z: number) => inPond(x, z, shape, .30)
    || Math.hypot(x - fountain.x, z - fountain.z) < (built.includes('fountain') ? 1.9 : fountain.radius + .2)
    || Math.hypot(x - shop.x, z - shop.z) < shop.radius + .12
    || Math.hypot(x - tower.x, z - tower.z) < tower.radius + .12
    || inSecondaryCottage(x, z, .15) || inCottage(x - shift.x, z - shift.z, .1) || !clearAt(x, z, .24);
  const [sx, sz] = cottagePoint(.05, 3.35), steps = { x: sx + shift.x, z: sz + shift.z };
  const routes: Point[][] = [
    // front steps, around the plaza
    [steps, { x: fountain.x, z: fountain.z - 1.0 }],
    // plaza to the waterfall and the west rim
    [{ x: fountain.x - 1.7, z: fountain.z - .2 }, { x: -6.4, z: .55 }, { x: -8.0, z: 1.0 }, { x: -9.2, z: 1.9 }],
    // plaza to the guest cottage, the observatory and the farm bridge
    [{ x: fountain.x + 1.5, z: fountain.z - .9 }, { x: -.9, z: -1.9 }, { x: .5, z: -3.2 }, { x: 2.35, z: -4.4 },
      { x: 4.2, z: -2.9 }, { x: 5.6, z: -1.45 }, { x: 7.6, z: -1.2 }, { x: 9.2, z: -2.0 }, { x: 10.2, z: -2.9 }],
    // plaza along the water to the workshop and the flower islet's bridge
    [{ x: fountain.x + 1.6, z: fountain.z + .9 }, { x: -.8, z: 2.35 }, { x: .3, z: 4.1 }, { x: 1.6, z: 5.4 },
      { x: 4.0, z: 5.35 }, { x: 6.2, z: 5.35 }, { x: 8.1, z: 4.7 }, { x: 9.3, z: 4.3 }],
    // east side: workshop to observatory
    [{ x: 8.3, z: 4.5 }, { x: 8.55, z: 2.3 }, { x: 8.2, z: .5 }, { x: 7.6, z: -1.2 }],
  ];
  for (const points of routes) pave(stones, random, points, blocked);
  paveStones(geo, random, stones);

  // Generous drifts beside the house, the water, the paths and the facilities. They leave the lawn open.
  const at = (across: number, forward: number): [number, number] => {
    const [x, z] = cottagePoint(across, forward);
    return [x + shift.x, z + shift.z];
  };
  const drifts: [number, number][] = [
    at(-2.6, 2.3), at(-2.3, 2.75), at(-1.9, 3.05), at(1.8, 3.05), at(2.35, 2.75), at(2.65, 2.1), at(2.7, 1.3), at(2.7, .5),
    [-1.35, -1.15], [-.75, -2.75], [-1.5, 1.9], [-.35, 1.65], [.95, 4.0], [2.6, 4.75], [4.0, -2.0], [3.2, -3.6],
    [5.0, 1.5], [4.55, 2.4], [4.5, 4.2], [8.0, 5.45], [7.1, -.5], [9.6, -1.1], [9.35, 2.95], [-8.6, .35], [-6.9, 1.35], [-9.6, .8],
    [.1, -5.2], [4.9, -5.5], [5.35, -5.9], [4.75, -4.7], [9.0, .15], [2.4, 6.6], [5.3, 6.3], [.8, 7.3],
  ];
  for (const [x, z] of drifts) {
    if (clearAt(x, z, .4) && !inPond(x, z, shape, .3) && !inSecondaryCottage(x, z, -.1)
      && [fountain, shop, tower].every(p => Math.hypot(x - p.x, z - p.z) > p.radius + .25)) flowerDrift(geo, random, x, z, 7, .3);
  }
  rimPlanting(geo, new Rand(733), g, stones, shape);
  const paved = underPaving(stones);
  return { group: geo.toGroup({ glow, receive: true }), covered: (x: number, z: number) => paved(x, z) || [fountain, shop, tower].some((p, i) => built.includes((['fountain', 'woodshop', 'observatory'] as const)[i]) && Math.hypot(x - p.x, z - p.z) < p.radius) || inSecondaryCottage(x, z, 0) };
}

/** Lv2 stone paths, furniture and the two stone-bordered earth plots. */
function lv2Grounds(g: Garden, glow: MeshStandardMaterial) {
  const geo = new Geo(), random = new Rand(202);
  const shape = homePondShape(g), water = pondCenter(shape), placed = placedOnLawn(g);
  for (const plot of LV2_RESERVED) {
    if (placed.some(o => Math.abs(o.x - plot.x) < plot.w / 2 + o.r && Math.abs(o.z - plot.z) < plot.d / 2 + o.r)) continue;
    geo.box(plot.x, .012, plot.z, plot.w, .032, plot.d, '#ba956e', plot.rot);
    const c = Math.cos(plot.rot), s = Math.sin(plot.rot);
    const world = (lx: number, lz: number): [number, number] => [plot.x + lx * c + lz * s, plot.z - lx * s + lz * c];
    const stone = (lx: number, lz: number) => {
      const [x, z] = world(lx, lz);
      boulder(geo, random, [x, .05, z], [random.uniform(.14, .19), random.uniform(.075, .1), random.uniform(.11, .15)], FIELD_STONE, 13);
    };
    const nx = Math.round(plot.w / .34), nz = Math.round(plot.d / .34);
    for (let i = 0; i <= nx; i++) for (const side of [-1, 1]) stone(-plot.w / 2 + plot.w * i / nx, side * plot.d / 2);
    for (let j = 1; j < nz; j++) for (const side of [-1, 1]) stone(side * plot.w / 2, -plot.d / 2 + plot.d * j / nz);
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const [x, z] = world(ex * plot.w / 2, ez * plot.d / 2);
      geo.box(x, 0, z, .17, .42, .17, P.woodmid, plot.rot);
    }
  }
  furnish(geo, random, g);

  const blocked = (x: number, z: number) => inPond(x, z, shape, .32) || inCottage(x, z, .2)
    || (Math.abs(x) < 3.45 && Math.abs(z - .7) < 3.45)
    || LV2_RESERVED.some(p => Math.abs(x - p.x) < p.w / 2 + .3 && Math.abs(z - p.z) < p.d / 2 + .3)
    || placed.some(o => Math.hypot(x - o.x, z - o.z) < o.r + .24);
  const pier = pondShorePoint(shape, .95, .6);
  const [sx, sz] = cottagePoint(.05, 3.4);
  const routes: Point[][] = [
    // house steps to the garden, the west bank and the pier
    [{ x: sx, z: sz }, { x: -4.6, z: .9 }, { x: -3.75, z: 1.0 }],
    [{ x: sx, z: sz }, { x: -6.6, z: .75 }, { x: -8.0, z: 1.7 }],
    // pier, around the front of the garden, to the flower islet's bridge
    [{ x: water.x + pier.x, z: water.z + pier.z }, { x: -.9, z: 5.2 }, { x: .6, z: 4.65 }, { x: 2.4, z: 4.35 }, { x: 3.75, z: 3.3 },
      { x: 5.2, z: 2.75 }, { x: 6.8, z: 3.0 }, { x: 7.9, z: 3.9 }],
    // up the east side and around the back of the garden to the house
    [{ x: 3.85, z: 3.2 }, { x: 3.95, z: 1.2 }, { x: 4.0, z: -1.0 }, { x: 3.6, z: -2.9 }, { x: 1.4, z: -3.6 }, { x: -1.0, z: -3.6 }, { x: -3.2, z: -3.0 }],
    // to the farm bridge
    [{ x: 4.0, z: -1.0 }, { x: 5.9, z: -2.0 }, { x: 7.7, z: -2.2 }, { x: 9.2, z: -2.75 }],
  ];
  const stones: PavingStone[] = [];
  for (const points of routes) pave(stones, random, points, blocked, .34);
  paveStones(geo, random, stones);
  for (const [x, z] of [[-3.9, 3.95], [-1.4, 6.6], [1.5, 5.6], [3.4, 6.9], [6.5, 5.3], [4.4, -2.0], [7.5, 1.5], [7.6, -.8], [-8.7, .1], [-2.4, -4.5], [2.6, -4.3], [5.9, 3.5]]) {
    if (!blocked(x, z)) flowerDrift(geo, random, x, z, 5, .26);
  }
  const paved = underPaving(stones);
  return { group: geo.toGroup({ glow, receive: true }), covered: (x: number, z: number) => paved(x, z) || LV2_RESERVED.some(p => {
    const c = Math.cos(p.rot), n = Math.sin(p.rot), dx = x - p.x, dz = z - p.z;
    return Math.abs(dx * c - dz * n) < p.w / 2 + .1 && Math.abs(dx * n + dz * c) < p.d / 2 + .1;
  }) };
}

function lotMarkers(kind: Amenity) {
  const a = AMENITIES[kind], g = new Geo();
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12;
    g.box(Math.cos(angle) * a.radius, .018, Math.sin(angle) * a.radius, .15, .018, .085, P.stone2, -angle - Math.PI / 2);
  }
  const group = g.toGroup({ cast: false, receive: true });
  group.name = `manor-${kind}-plot`;
  group.position.set(a.x, 0, a.z);
  return group;
}

/** Offset perpendicular to the actual shoreline tangent so curved bays keep a uniform deck width. */
export function pondShorePoint(shape: PondShape, angle: number, offset = 0) {
  const p = pondPoint(shape, angle, 0);
  if (!offset) return p;
  const eps = .01;
  const prev = pondPoint(shape, angle - eps, 0);
  const next = pondPoint(shape, angle + eps, 0);
  const tx = next.x - prev.x, tz = next.z - prev.z;
  const len = Math.hypot(tx, tz) || 1;
  return { x: p.x + (tz / len) * offset, z: p.z - (tx / len) * offset };
}

/** Climbing leaves and roses along a beam, with a few tendrils hanging below it. */
export function climber(geo: Geo, r: Rand, a: V3, b: V3, width = .12) {
  const season = plantingSeason(), tones = IVY[season], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 58);
  for (let i = 0; i < n; i++) {
    const t = r.random(), u = r.uniform(0, TAU), hang = r.random() < .18 ? r.uniform(.05, .26) : 0;
    const p: V3 = [a[0] + (b[0] - a[0]) * t + Math.cos(u) * width * r.random(), a[1] + (b[1] - a[1]) * t + r.uniform(-.02, .09) - hang, a[2] + (b[2] - a[2]) * t + Math.sin(u) * width * r.random()];
    ivyLeaf(geo, p, [Math.cos(u) * .7, -.5, Math.sin(u) * .7], [Math.cos(u) * .5, .85, Math.sin(u) * .5], r.uniform(.07, .115), r.choice(tones), r.choice(tones));
    if (season !== 'winter' && r.random() < .16) starFlower(geo, r, [p[0], p[1] + .04, p[2]], [Math.cos(u) * .6, .6, Math.sin(u) * .6], r.uniform(.045, .065), r.choice(['#f28fae', '#fffaf0', '#f8b7c8', '#ffd257']));
  }
}

/** A straight wooden pier at Lv2 and a wider, continuous curved deck at Lv3. */
export function manorBoardwalk(shape: PondShape = 3, level = 3, glow = GLOW_MAT) {
  const geo = new Geo(), rand = new Rand(8);
  if (level === 2) {
    // Straight wooden pier along the front-right pond edge matching the Lv2 reference.
    const a0 = .74, a1 = 1.18, count = 11;
    const p0 = pondShorePoint(shape, a0, -.20), p1 = pondShorePoint(shape, a1, -.20);
    const dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz) || 1;
    const nx = dz / len, nz = -dx / len; // outward normal toward shore
    const pt = (t: number, w: number, y: number): V3 => [
      p0.x + dx * t + nx * w, y, p0.z + dz * t + nz * w,
    ];
    for (let i = 0; i < count; i++) {
      const t0 = i / count, t1 = (i + .92) / count;
      geo.quad(pt(t0, -.44, .225), pt(t1, -.44, .225), pt(t1, .34, .225), pt(t0, .34, .225),
        rand.choice([P.woodlight, P.woodmid, '#c18d61']));
      geo.quad(pt(t0, -.44, .125), pt(t1, -.44, .125), pt(t1, -.44, .225), pt(t0, -.44, .225), P.woodmid);
    }
    for (const side of [-.38, .28]) {
      geo.cyl(pt(.02, side, .40), pt(.98, side, .40), .028, P.woodmid, 6);
      for (let i = 0; i < 4; i++) {
        const t = .02 + .96 * i / 3;
        const [px, , pz] = pt(t, side, 0);
        geo.cyl([px, -.34, pz], [px, .46, pz], .048, P.wooddark, 8);
        geo.cyl([px, .46, pz], [px, .485, pz], .055, P.woodlight, 8);
      }
    }
    return geo.toGroup({ receive: true });
  }
  const arcs = [[.43, 1.94, 42]];
  for (const [start, end, count] of arcs) {
    const point = (a: number, margin: number, y: number): V3 => {
      const p = pondShorePoint(shape, a, margin);
      return [p.x, y, p.z];
    };
    for (let i = 0; i < count; i++) {
      const a = start + (end - start) * i / count, b = a + (end - start) / count * .95;
      geo.quad(point(a, -.64, .224), point(b, -.64, .224), point(b, .06, .224), point(a, .06, .224),
        rand.choice([P.woodlight, P.woodmid, '#c18d61']));
      geo.quad(point(a, -.64, .121), point(b, -.64, .121), point(b, -.64, .224), point(a, -.64, .224), P.woodmid);
    }
    const posts = level === 2 ? 2 : 9;
    for (let i = 0; i < posts; i++) {
      const a = start + (end - start) * i / (posts - 1);
      const p = pondShorePoint(shape, a, -.56);
      geo.cyl([p.x, -.38, p.z], [p.x, .58, p.z], .054, P.wooddark, 8);
      geo.cyl([p.x, .51, p.z], [p.x, .55, p.z], .061, P.rope, 8);
      if (i === 1 || i === 6) { geo.cyl([p.x, .55, p.z], [p.x, .82, p.z], .046, P.wooddark, 8); lanternBox(geo, p.x, 1.1, p.z, .8); }
      else geo.cyl([p.x, .58, p.z], [p.x, .604, p.z], .062, P.woodlight, 8);
      const land = pondShorePoint(shape, a, .02);
      geo.cyl([land.x, -.04, land.z], [land.x, .17, land.z], .05, P.wooddark, 7);
      geo.cyl([p.x, .135, p.z], [land.x, .135, land.z], .046, P.woodmid, 6);
      if (level === 3 && i < posts - 1) {
        const b = start + (end - start) * (i + 1) / (posts - 1);
        let previous = point(a, -.56, .52);
        for (let k = 1; k <= 5; k++) {
          const t = k / 5;
          const next = point(a + (b - a) * t, -.56, .52 - .085 * Math.sin(Math.PI * t));
          geo.cyl(previous, next, .021, P.rope, 5);
          previous = next;
        }
      }
    }
    if (level === 3) {
      // Walk-through 4-post floral timber pergola spanning the front-right boardwalk bend (Lv3 reference)
      const a0 = .88, a1 = 1.04, h = 1.42;
      const p0i = pondShorePoint(shape, a0, -.54), p0o = pondShorePoint(shape, a0, .02);
      const p1i = pondShorePoint(shape, a1, -.54), p1o = pondShorePoint(shape, a1, .02);
      for (const p of [p0i, p0o, p1i, p1o]) {
        geo.cyl([p.x, .22, p.z], [p.x, h, p.z], .046, P.wooddark, 7);
      }
      // Longitudinal side beams & transverse rafters
      geo.cyl([p0i.x, h, p0i.z], [p1i.x, h, p1i.z], .042, P.woodmid, 6);
      geo.cyl([p0o.x, h, p0o.z], [p1o.x, h, p1o.z], .042, P.woodmid, 6);
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const ix = p0i.x + (p1i.x - p0i.x) * t, iz = p0i.z + (p1i.z - p0i.z) * t;
        const ox = p0o.x + (p1o.x - p0o.x) * t, oz = p0o.z + (p1o.z - p0o.z) * t;
        geo.cyl([ix, h + .04, iz], [ox, h + .04, oz], .032, P.woodlight, 6);
        const mx = (ix + ox) / 2, mz = (iz + oz) / 2;
        climber(geo, rand, [ix, h + .06, iz], [ox, h + .06, oz]);
      }
    }
  }
  return geo.toGroup({ glow, receive: true });
}

export function manorWaterfallShore(shape: PondShape) {
  const geo = new Geo(), rand = new Rand(741);
  // Rounded boulders stacked into three ledges. The middle stays low so the water can spill over it.
  const tiers: readonly [number, number, number, number][] = [
    [.98, .74, 1.30, .40], [.50, .50, 1.50, .38], [.02, .22, 1.66, .34],
  ];
  for (const [tierIdx, [out, topY, halfW, size]] of tiers.entries()) {
    const stones = 6;
    for (let i = 0; i < stones; i++) {
      const u = (i / (stones - 1)) * 2 - 1, side = u * halfW + rand.uniform(-.06, .06);
      const channel = Math.abs(u) < .5;
      const p = pondPoint(shape, POND_FALL_ANGLE, out + rand.uniform(-.08, .08));
      const x = p.x - Math.sin(POND_FALL_ANGLE) * side, z = p.z + Math.cos(POND_FALL_ANGLE) * side;
      const top = topY * (channel ? .86 : 1.05 + (1 - Math.abs(u)) * .25) + rand.uniform(-.03, .06);
      const w = size * rand.uniform(.95, 1.2), h = top * .62;
      boulder(geo, rand, [x, top - h, z], [w * .95, h, w * rand.uniform(.8, .95)], FIELD_STONE, 18);
      boulder(geo, rand, [x, (top - h) * .4, z], [w, Math.max(.12, h * .8), w * .95], FIELD_STONE, 16);
      if (!channel) {
        if (rand.random() < .75) leafyBush(geo, rand, [x, top + .02, z], [w * .42, .09, w * .38], undefined, ['#fffaf0', '#f28fae', '#ffd257'], 1, true);
      }
    }
  }
  // Flanking rounded low-poly boulders anchoring the waterfall into the pond shoreline
  const flanks: readonly [number, number, number, number, number, number][] = [
    [-1.18, -.16, .28, .48, .38, .44], [1.18, -.14, .26, .48, .38, .44],
    [-.95, -.52, .16, .36, .26, .34], [.95, -.50, .15, .36, .26, .34],
    [-1.45, .35, .38, .44, .42, .40], [1.42, .38, .36, .42, .40, .38],
  ];
  for (const [i, [side, out, y, w, h, d]] of flanks.entries()) {
    const p = pondPoint(shape, POND_FALL_ANGLE, out);
    const x = p.x - Math.sin(POND_FALL_ANGLE) * side;
    const z = p.z + Math.cos(POND_FALL_ANGLE) * side;
    boulder(geo, rand, [x, y, z], [w * .95, h, d], FIELD_STONE, 18);
    if (i < 4 && i % 2 === 0) leafyBush(geo, rand, [x, y + h * .82, z], [w * .42, .09, d * .4], undefined, ['#fffaf0'], 1, true);
  }
  return geo.toGroup({ receive: true });
}

function workPosition(g: Garden, site: Site) {
  const amenity = (Object.keys(AMENITIES) as Amenity[]).find(k => AMENITIES[k].project === site.project);
  if (amenity) return amenityPlot(g, amenity);
  const level = homeTerrainLevel(g);
  const placed = [...g.decor, ...g.trees, ...(g.pet?.bed ? [g.pet.bed] : [])].filter(o => (o.island ?? HOME) === HOME);
  const original = LANDSCAPE.filter(o => o.island === HOME && o.kind !== 'grass' && (o.minHomeLevel ?? 1) <= level && originalPresent(g, o.id));
  const preferred = site.project === 'home_final_land' ? [.1, -.27, 1.7, 4.4, 2.95] : [1.72, 1.48, .17, 4.4, 2.95];
  const angles = [...preferred, ...Array.from({ length: 32 }, (_, i) => i * TAU / 32)];
  for (const a of angles) {
    const [x, , z] = polar(a, manorWalkRadius(a, level) - .12, 0);
    if (inPond(x, z, 2, .9) || inCottage(x, z, .9) || inSecondaryCottage(x, z, .9)) continue;
    if (placed.some(o => Math.hypot(x - o.x, z - o.z) < 1.45)) continue;
    if (original.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + .8)) continue;
    return { x, z };
  }
  return null;
}

function workDetails(site: Site) {
  const geo = new Geo();
  geo.box(0, .018, 0, 1.26, .027, .92, '#b29a79');
  for (const x of [-.56, .56]) {
    geo.box(x, .025, -.32, .08, .80, .10, P.wooddark);
    geo.box(x, .83, -.32, .125, .06, .135, P.woodlight);
  }
  geo.box(0, .45, -.32, 1.16, .10, .07, P.woodmid);
  if (site.startedAt !== null) geo.box(0, .27, -.32, 1.16, .10, .07, P.woodlight);
  const stones = Object.keys(site.stones).length;
  for (let i = 0; i < Math.min(2, stones); i++) geo.ell(-.4 + i * .30, .13, .22, .135, .12, .12, P.stone, 7, 4);
  for (let i = 0; i < Math.ceil(deliveredShare(site) * 3); i++) geo.box(.28, .04 + i * .09, .10, .47, .08, .41, i % 2 ? P.woodmid : P.woodlight);
  if (site.project === 'home_final_land' && stones > 1) {
    geo.tri([-.52, .81, -.32], [-.16, .81, -.32], [-.36, .57, -.32], P.pink);
    geo.tri([.16, .81, -.32], [.52, .81, -.32], [.36, .57, -.32], P.terra);
  }
  return geo.toGroup({ receive: true });
}

export class ManorLandscape {
  readonly group = new Group();
  readonly site = new Group();
  private grounds: Group | null = null;
  private lots = new Map<Amenity, Group>();
  private siteKey = '';
  private groundsKey = '';
  /** Where the lamps along the walks burn. */
  lamps: [number, number, number][] = [];
  private pondLamp: PointLight | null = null;
  private pondLantern: Group | null = null;

  constructor(private glow = GLOW_MAT) {}

  setNight(night: boolean) {
    if (this.pondLamp) this.pondLamp.intensity = night ? 1.1 : 0;
  }

  /** Places the lawn's grass and daisies keep off: paths, earth lots and terraces. */
  readonly covers = (x: number, z: number) => this.group.visible && this.covered(x, z);
  private covered: Covered = () => false;

  /** Returns true when the ground cover changed, so the lawn can be cut around it. */
  sync(g: Garden): boolean {
    const lv2 = homeComplete(g);
    const complete = homeLv3Complete(g);
    if (lv2 && !this.pondLantern) {
      const geometry = new Geo();
      lantern(geometry, 0, 0, 0, .88);
      this.pondLantern = geometry.toGroup({ glow: this.glow, receive: true });
      this.pondLamp = new PointLight('#ffd294', 0, 2.9, 1.6);
      this.pondLamp.position.y = lanternGlowY(.88);
      this.pondLantern.add(this.pondLamp);
      this.group.add(this.pondLantern);
    }
    if (complete && !this.lots.size) {
      for (const kind of Object.keys(AMENITIES) as Amenity[]) {
        const lot = lotMarkers(kind);
        this.lots.set(kind, lot);
        this.group.add(lot);
      }
    }
    const site = constructionSiteOn(g.expansion, HOME);
    let changed = this.group.visible !== lv2;
    this.group.visible = lv2;
    if (lv2) {
      const pondShape = homePondShape(g);
      const lamp = complete ? pondShorePoint(pondShape, 1.0, .34) : pondShorePoint(pondShape, 1.24, .34);
      const water = pondCenter(pondShape);
      this.pondLantern?.position.set(water.x + lamp.x, 0, water.z + lamp.z);
      const key = JSON.stringify([complete, g.decor.map(o => [o.id, o.kind, o.island, o.x, o.z]),
        g.trees.map(o => [o.id, o.island, o.x, o.z]), g.pet?.bed, pondShape, cottageShift(g).x, site?.project, builtAmenities(g).map(kind => [kind, amenityPlot(g, kind).x]), [...g.cleared].filter(id => id.startsWith('native-tree')), shownIslands(g).some(i => i.id === 'farm')]);
      if (key !== this.groundsKey) {
        this.groundsKey = key;
        this.grounds?.removeFromParent();
        this.grounds?.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); });
        const { group, covered } = complete ? perimeter(g, this.glow) : lv2Grounds(g, this.glow);
        this.grounds = group;
        this.covered = covered;
        this.lamps = manorGroundProps(g).filter(p => p.kind === 'lamp').map(p => [p.x, lanternGlowY(.84), p.z]);
        changed = true;
        this.grounds.name = complete ? 'manor-perimeter-path' : 'manor-lv2-grounds';
        this.group.add(this.grounds);
      }
    }
    const built = builtAmenities(g);
    for (const [kind, marker] of this.lots) marker.visible = complete && !built.includes(kind) && site?.project !== AMENITIES[kind].project;

    const pos = site && manorLv3Project(site.project) ? workPosition(g, site) : null;
    const key = site && pos ? [site.project, pos.x, pos.z, Object.keys(site.stones).length, site.startedAt, Math.ceil(deliveredShare(site) * 3)].join(':') : '';
    if (key === this.siteKey) return changed;
    this.siteKey = key;
    this.site.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
    this.site.clear();
    if (!site || !pos) return changed;
    this.site.position.set(pos.x, 0, pos.z);
    this.site.userData.manorSite = true;
    this.site.add(workDetails(site));
    return changed;
  }
}
