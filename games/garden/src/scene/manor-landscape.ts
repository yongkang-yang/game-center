import { CatmullRomCurve3, Group, Mesh, PointLight, Vector3 } from 'three';
import { deliveredShare, shownIslands, type Site } from '../expansion';
import { homeComplete, homeLv3Complete, homePondShape, homeTerrainLevel, inPond, manorLv3Project, POND_CENTER, pondPoint, type PondShape } from '../home-expansion';
import { AMENITIES, amenityPlot, builtAmenities, type Amenity } from '../manor-amenities';
import { HOME, homeOutline, bridgeLanding, linkEnds, linksFor, manorGrassOutline } from '../islands';
import { COTTAGE_AT, cottagePoint, inCottage } from '../layout';
import { LANDSCAPE } from '../landscape';
import { inSecondaryCottage } from '../secondary-cottage';
import { originalPresent, type Garden } from '../sim';
import { Geo, GLOW_MAT, P, Rand, lantern, type V3 } from './artisan';
import { cypress, shrub, tree } from './scenery';
import { loadModel } from '../loading';
import { finishManorFacade } from './manor-model';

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
  const pondShape = homePondShape(g);
  const loop = Array.from({ length: 100 }, (_, i) => pathPoint(i * TAU / 100));
  const atCottage = (across: number, forward: number) => {
    const [x, z] = cottagePoint(across, forward);
    return { x, z };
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
    const at = { x: POND_CENTER.x + dock.x, z: POND_CENTER.z + dock.z };
    const start = pathPoint(Math.atan2(at.z, at.x));
    if (Math.hypot(start.x - at.x, start.z - at.z) > .4) loopAnchors.push([start, at]);
  }
  for (const bridge of linksFor(shownIslands(g), 'bridge')) {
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
    ...g.decor.map(o => ({ ...o, radius: ['bench', 'swing', 'arch'].includes(o.kind) ? .85 : .50 })),
    ...g.trees.map(o => ({ ...o, radius: .75 })),
    ...(g.pet?.bed ? [{ ...g.pet.bed, radius: .5 }] : []),
  ].filter(o => (o.island ?? HOME) === HOME);
  const parcels = (Object.keys(AMENITIES) as Amenity[]).map(kind => amenityPlot(g, kind));
  const occupied = (x: number, z: number, width: number, route: number) => {
    const dx = x - COTTAGE_AT.x, dz = z - COTTAGE_AT.z;
    const across = dx * Math.cos(COTTAGE_AT.rot) - dz * Math.sin(COTTAGE_AT.rot);
    const forward = dx * Math.sin(COTTAGE_AT.rot) + dz * Math.cos(COTTAGE_AT.rot);
    const atSteps = route === 1 && Math.abs(across) < .45 && forward >= 2.14;
    return footprints.some(o => Math.hypot(x - o.x, z - o.z) < o.radius + width)
      || inPond(x, z, pondShape, width + .18)
      || (!atSteps && inCottage(x, z, width - .25))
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

function perimeter(g: Garden) {
  const geo = new Geo(), random = new Rand(214);
  for (const { a, b, nx, nz, wa, wb, route } of manorPathSegments(g)) {
    if (route > 0) {
      geo.ell((a.x + b.x) / 2, .021, (a.z + b.z) / 2,
        .18 + (wa + wb) * .18, .029, .14 + (wa + wb) * .16,
        random.choice(PAVING), 7, 3);
      continue;
    }
    const point = (p: Point, offset: number, y: number): V3 => [p.x + nx * offset, y, p.z + nz * offset];
    const inner = (p: Point, width: number) => point(p, width, .029);
    geo.quad(inner(a, wa), inner(b, wb), inner(b, -wb), inner(a, -wa), random.choice(PAVING));
    for (const side of [-1, 1]) {
      const aw = side * wa, bw = side * wb, edging = random.uniform(.05, .11) * side;
      const edge = [inner(a, aw), inner(b, bw), point(b, bw + edging, .016), point(a, aw + edging, .016)] as const;
      geo.quad(...(side > 0 ? edge : [edge[3], edge[2], edge[1], edge[0]] as const), random.choice(['#a99c71', '#afa177', '#b5a17d']));
    }
  }
  // Edge groups stay beyond the placeable lawn. Low plants leave the sky and the two-person estate open.
  for (const a of [.4, 1.35, 2.05, 3.14, 4.1, 4.78, 5.9]) {
    const r = manorGrassOutline(a) * .92;
    const [x, , z] = polar(a, r, 0);
    const placeable = (x / 10.9) ** 2 + (z / 9.9) ** 2;
    if (placeable < 1.12) continue;
    shrub(geo, random, x, z, .42);
    geo.ell(x + .15, .055, z - .17, .22, .12, .18, P.rock2, 7, 3);
    geo.ell(x - .17, .05, z + .12, .12, .10, .12, P.rock1, 7, 3);
  }

  // Lv3 open central meadow (replacing the relocated flowerbed) — shade tree, picnic table, benches,
  // low wooden garden fences, colorful flower clusters, and upper-right observatory terrace (Lv3 reference).
  const placed = [
    ...g.decor.map(o => ({ ...o, r: .85 })),
    ...g.trees.map(o => ({ ...o, r: .9 })),
    ...(g.pet?.bed ? [{ ...g.pet.bed, r: .6 }] : []),
  ].filter(o => (o.island ?? HOME) === HOME);
  const clearAt = (x: number, z: number, r: number) => !placed.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r);
  const addBench = (x: number, z: number, rot: number) => {
    if (!clearAt(x, z, .75)) return;
    geo.box(x, .24, z, .86, .06, .34, P.woodlight, rot);
    geo.box(x - Math.sin(rot) * .13, .44, z - Math.cos(rot) * .13, .86, .16, .05, P.woodmid, rot);
    for (const s of [-.34, .34]) {
      const lx = x + Math.cos(rot) * s, lz = z - Math.sin(rot) * s;
      geo.box(lx, .12, lz, .07, .24, .30, P.wooddark, rot);
    }
  };
  const addFenceRail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(2, Math.round(len / .65));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
      if (!clearAt(px, pz, .35)) return;
      geo.cyl([px, 0, pz], [px, .46, pz], .038, P.wooddark, 6);
      geo.cyl([px, .46, pz], [px, .49, pz], .044, P.woodlight, 6);
    }
    geo.cyl([x0, .35, z0], [x1, .35, z1], .026, P.woodmid, 5);
    geo.cyl([x0, .18, z0], [x1, .18, z1], .024, P.woodmid, 5);
  };
  const addFlowerCluster = (x: number, z: number, n = 4) => {
    if (!clearAt(x, z, .35)) return;
    for (let k = 0; k < n; k++) {
      const ox = random.uniform(-.22, .22), oz = random.uniform(-.22, .22);
      geo.ell(x + ox, .09, z + oz, .14, .10, .13, random.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
      geo.ell(x + ox, .17, z + oz, .062, .048, .062, random.choice([P.pink, P.yellow, P.white, P.purple]), 5, 3);
    }
  };

  // Central meadow shade tree + round picnic table & stools + park benches
  if (clearAt(-.45, -.55, 1.15)) {
    tree(geo, random, -.45, -.55, .74, [P.leaf, P.leaf2, P.leaf3, '#97bf5a'], false, 0);
  }
  if (clearAt(.75, .55, .85)) {
    geo.cyl([.75, 0, .55], [.75, .36, .55], .09, P.wooddark, 7);
    geo.cyl([.75, .36, .55], [.75, .42, .55], .42, P.woodlight, 10);
    for (const [sx, sz] of [[.22, .45], [1.26, .42], [.80, 1.08]] as const) {
      geo.cyl([sx, 0, sz], [sx, .24, sz], .13, P.woodmid, 7);
    }
  }
  addBench(-.65, 1.05, .32);
  addBench(-.15, 3.85, -.52);
  addBench(4.5, 6.1, .22);
  // Low wooden fences framing the pond boardwalk terrace, meadow edges, and observatory (Lv3 reference)
  addFenceRail(-2.2, 2.7, -.2, 4.4);
  addFenceRail(.1, 4.5, 2.1, 5.25);
  addFenceRail(2.4, 5.25, 4.6, 5.05);
  addFenceRail(1.5, -3.5, 4.3, -4.4);
  for (const [fx, fz] of [
    [-2.0, 2.2], [-1.3, 3.1], [.1, 4.3], [1.6, 4.9], [3.0, 5.1],
    [-2.2, -1.3], [1.6, -1.6], [2.6, 1.2], [4.5, 4.5], [-6.8, 1.3],
  ] as const) {
    addFlowerCluster(fx, fz, 4);
  }

  // Enlarged upper-right observatory terrace (unobstructed, beside the upper bridge — Lv3 reference)
  const ox = 7.2, oz = -3.8;
  geo.cyl([ox, 0, oz], [ox, .20, oz], 2.15, '#d4cab4', 24);
  geo.cyl([ox, .20, oz], [ox, .28, oz], 1.95, '#e4dcc8', 24);
  for (let s = 0; s < 3; s++) {
    geo.box(ox - .68 - s * .24, .05 + (2 - s) * .07, oz + 1.78 + s * .26, 1.32, .07, .28, '#ded5c0', -.38);
  }
  addFenceRail(ox - 2.35, oz - .55, ox - 2.22, oz + .65);
  addFenceRail(ox - 2.22, oz + .65, ox - 1.22, oz + 1.95);
  addFenceRail(ox + .45, oz + 2.02, ox + 2.05, oz + .92);
  addFenceRail(ox + 2.05, oz + .92, ox + 2.32, oz - .42);
  cypress(geo, random, ox - 2.05, oz - .85, .64, false);
  cypress(geo, random, ox + 1.95, oz - .65, .62, false);
  cypress(geo, random, ox + 1.55, oz - 1.55, .54, false);
  addFlowerCluster(ox - 1.78, oz + 1.35, 4);
  addFlowerCluster(ox + 1.42, oz + 1.48, 4);

  // Connected cobblestone / flagstone stepping-stone pathways across the entire Lv3 island
  const pondShape = homePondShape(g);
  const stonePalette = ['#e4d8bf', '#dbd0b5', '#d2c4a6', '#e8dec9', '#d7cab0'];
  const shopPlot = amenityPlot(g, 'woodshop');
  const fountainPlot = amenityPlot(g, 'fountain');
  const lv3Routes: Point[][] = [
    // Main cottage front steps -> Fountain plaza
    [{ x: -3.75, z: -1.35 }, { x: -3.45, z: -.45 }, { x: fountainPlot.x, z: fountainPlot.z }],
    // Fountain plaza -> West waterfall overlook & upper-left garden
    [{ x: fountainPlot.x - 1.25, z: fountainPlot.z }, { x: -5.8, z: .55 }, { x: -7.6, z: .95 }, { x: -9.1, z: 2.1 }, { x: -9.7, z: 3.6 }],
    // Fountain plaza -> Guest cottage -> Observatory -> Upper-right bridge
    [
      { x: fountainPlot.x + 1.1, z: fountainPlot.z - .6 }, { x: -.95, z: -1.65 }, { x: .55, z: -3.45 },
      { x: 2.15, z: -4.25 }, { x: 4.1, z: -3.85 }, { x: 5.7, z: -2.05 }, { x: 7.9, z: -1.75 }, { x: 10.6, z: -2.0 },
    ],
    // Fountain plaza -> Pond boardwalk -> South meadow -> Woodshop -> Lower-right bridge
    [
      { x: fountainPlot.x + .85, z: fountainPlot.z + 1.05 }, { x: -1.55, z: 2.65 }, { x: -.45, z: 4.25 },
      { x: 1.45, z: 5.65 }, { x: 3.85, z: 6.15 }, { x: 6.05, z: 5.35 }, { x: 8.15, z: 4.15 }, { x: 10.2, z: 3.1 },
    ],
    // Central meadow cross-walkway linking Fountain / Center Lawn -> Observatory & Woodshop
    [{ x: -1.45, z: .35 }, { x: .65, z: -.95 }, { x: 2.95, z: -1.45 }, { x: 5.55, z: -1.65 }],
    [{ x: 2.95, z: -1.45 }, { x: 4.15, z: .85 }, { x: 4.75, z: 2.85 }, { x: 5.45, z: 4.85 }],
    // East garden rim connecting Woodshop to Upper-right bridge
    [{ x: 8.15, z: 4.15 }, { x: 8.95, z: 1.95 }, { x: 9.15, z: -.25 }, { x: 8.85, z: -1.85 }],
  ];
  const stoneBlocked = (x: number, z: number) =>
    inPond(x + .85, z - .42, pondShape, .32)
    || Math.hypot(x - fountainPlot.x, z - fountainPlot.z) < 1.38
    || Math.hypot(x - shopPlot.x, z - shopPlot.z) < 1.55
    || Math.hypot(x - ox, z - oz) < 2.08
    || inSecondaryCottage(x, z, .22)
    || (Math.abs(x - (-4.05)) < 2.15 && z > -5.5 && z < -1.7)
    || !clearAt(x, z, .24);
  for (const pts of lv3Routes) {
    const curve = new CatmullRomCurve3(pts.map(p => new Vector3(p.x, 0, p.z)));
    const count = Math.max(4, Math.ceil(curve.getLength() / .46));
    const samples = curve.getSpacedPoints(count);
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (stoneBlocked(p.x, p.z)) continue;
      // Compute tangent for paired cobblestone feel
      const prev = samples[Math.max(0, i - 1)], next = samples[Math.min(samples.length - 1, i + 1)];
      const tx = next.x - prev.x, tz = next.z - prev.z, tlen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tlen, nz = tx / tlen;
      // Main stepping stone
      geo.ell(p.x + random.uniform(-.06, .06), .024, p.z + random.uniform(-.06, .06),
        random.uniform(.23, .32), .030, random.uniform(.18, .26),
        random.choice(stonePalette), 7, 3);
      // Companion side cobble for rich handcrafted garden path width
      const side = i % 2 === 0 ? 1 : -1;
      const sx = p.x + nx * side * .25 + random.uniform(-.04, .04);
      const sz = p.z + nz * side * .25 + random.uniform(-.04, .04);
      if (!stoneBlocked(sx, sz)) {
        geo.ell(sx, .022, sz, random.uniform(.14, .21), .026, random.uniform(.12, .18),
          random.choice(stonePalette), 6, 3);
      }
    }
  }

  return geo.toGroup({ receive: true });
}

/** Lv2 stepping-stone paths and two stone-bordered reserved earth plots matching the Lv2 reference. */
function lv2Grounds(g: Garden) {
  const geo = new Geo(), random = new Rand(202);
  const pondShape = homePondShape(g);
  const footprints = [
    ...g.decor.map(o => ({ ...o, radius: ['bench', 'swing', 'arch'].includes(o.kind) ? .85 : .55 })),
    ...g.trees.map(o => ({ ...o, radius: .85 })),
    ...(g.pet?.bed ? [{ ...g.pet.bed, radius: .55 }] : []),
  ].filter(o => (o.island ?? HOME) === HOME);

  const plots = [
    { x: 5.8, z: .4, w: 2.6, d: 2.2, rot: -.07 },
    { x: 3.9, z: 4.2, w: 2.8, d: 2.2, rot: .05 },
  ];
  for (const plot of plots) {
    const blocked = footprints.some(o =>
      Math.abs(o.x - plot.x) < plot.w / 2 + o.radius && Math.abs(o.z - plot.z) < plot.d / 2 + o.radius);
    if (blocked) continue;
    geo.box(plot.x, .032, plot.z, plot.w, .032, plot.d, '#ba956e', plot.rot);
    const c = Math.cos(plot.rot), s = Math.sin(plot.rot);
    const placeStone = (lx: number, lz: number) => {
      const wx = plot.x + lx * c - lz * s, wz = plot.z + lx * s + lz * c;
      geo.ell(wx, .055, wz, random.uniform(.13, .19), .068, random.uniform(.11, .16),
        random.choice(['#cdc6b7', '#c2baa9', '#d4cebf']), 7, 3);
    };
    const nx = Math.round(plot.w / .34), nz = Math.round(plot.d / .34);
    for (let i = 0; i <= nx; i++) {
      const lx = -plot.w / 2 + plot.w * i / nx;
      placeStone(lx, -plot.d / 2);
      placeStone(lx, plot.d / 2);
    }
    for (let j = 1; j < nz; j++) {
      const lz = -plot.d / 2 + plot.d * j / nz;
      placeStone(-plot.w / 2, lz);
      placeStone(plot.w / 2, lz);
    }
  }

  const pierEnd = pondShorePoint(pondShape, .95, .55);
  const routes: Point[][] = [
    [
      { x: POND_CENTER.x + pierEnd.x, z: POND_CENTER.z + pierEnd.z },
      { x: -.2, z: 5.8 }, { x: .5, z: 4.4 }, { x: 1.0, z: 2.2 }, { x: 3.0, z: 1.5 },
      { x: 5.4, z: .7 }, { x: 7.4, z: .2 },
    ],
    [
      { x: 3.0, z: 1.5 }, { x: 4.8, z: 2.3 }, { x: 6.8, z: 2.6 }, { x: 8.2, z: 2.8 },
    ],
    [
      { x: .5, z: 4.4 }, { x: -1.8, z: 3.5 }, { x: -3.2, z: 1.4 }, { x: -4.8, z: .5 },
    ],
  ];
  for (const pts of routes) {
    const curve = new CatmullRomCurve3(pts.map(p => new Vector3(p.x, 0, p.z)));
    for (const p of curve.getSpacedPoints(Math.ceil(curve.getLength() / .48))) {
      if (inPond(p.x, p.z, pondShape, .32) || inCottage(p.x, p.z, .3)) continue;
      if (Math.abs(p.x) < 2.9 && Math.abs(p.z) < 2.2) continue;
      if (plots.some(pl => Math.abs(p.x - pl.x) < pl.w / 2 + .26 && Math.abs(p.z - pl.z) < pl.d / 2 + .26)) continue;
      if (footprints.some(o => Math.hypot(p.x - o.x, p.z - o.z) < o.radius + .25)) continue;
      geo.ell(p.x + random.uniform(-.06, .06), .022, p.z + random.uniform(-.06, .06),
        random.uniform(.18, .27), .028, random.uniform(.14, .21),
        random.choice(PAVING), 7, 3);
    }
  }
  return geo.toGroup({ receive: true });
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

/** A straight wooden pier at Lv2 and a wider, continuous curved deck at Lv3. */
export function manorBoardwalk(shape: PondShape = 3, level = 3) {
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
      geo.cyl([p.x, .58, p.z], [p.x, .604, p.z], .062, P.woodlight, 8);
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
        geo.ell(mx, h + .08, mz, .14, .07, .14, rand.choice([P.leaf, P.leaf2, P.leaf3]), 6, 3);
        if (k % 2 === 0) geo.ell(mx, h + .14, mz, .055, .042, .055, rand.choice([P.pink, P.white, P.yellow]), 5, 3);
      }
    }
  }
  return geo.toGroup({ receive: true });
}

export const POND_FALL_ANGLE = -2.62;
export function manorWaterfallShore(shape: PondShape) {
  const geo = new Geo(), rand = new Rand(741);
  // Multi-tiered sculpted stepped cliff ledges matching the user's stepped rocky waterfall reference.
  // Three crisp terraced rock tiers rise behind the spring, flanked by mossy low-poly boulders.
  const tiers: readonly [number, number, number, number][] = [
    [.76, .88, 1.35, .36],   // upper cliff terrace
    [.34, .62, 1.55, .34],   // middle rock terrace
    [-.06, .34, 1.72, .30],  // lower pond-edge rock shelf
  ];
  for (const [tierIdx, [out, topY, halfW, depth]] of tiers.entries()) {
    const blocks = 7;
    for (let i = 0; i < blocks; i++) {
      const u = (i / (blocks - 1)) * 2 - 1;
      // Leave the central waterfall channel lower so the water curtain spills cleanly over the rocks
      const channelDip = tierIdx > 0 && Math.abs(u) < .38 ? .24 : 0;
      const side = u * halfW;
      const p = pondPoint(shape, POND_FALL_ANGLE, out + rand.uniform(-.06, .06));
      const x = p.x - Math.sin(POND_FALL_ANGLE) * side;
      const z = p.z + Math.cos(POND_FALL_ANGLE) * side;
      const h = Math.max(.16, topY - channelDip + rand.uniform(-.04, .05));
      const w = (halfW * 2 / blocks) * rand.uniform(.88, 1.15);
      geo.box(x, h / 2, z, w, h, depth * rand.uniform(.85, 1.12),
        [P.rock1, P.rock2, '#b4b2a1', '#9c9e92'][(i + tierIdx) % 4],
        -POND_FALL_ANGLE + rand.uniform(-.15, .15));
      if (Math.abs(u) >= .35 || tierIdx === 0) {
        geo.ell(x, h + .03, z, w * .52, .07, depth * .46,
          rand.choice(['#98b468', '#89a75c', '#a6be74']), 7, 3);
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
    geo.ell(x, y, z, w, h, d, [P.rock1, P.rock2, '#b4b2a1'][i % 3], 8, 4);
    if (i < 4) geo.ell(x, y + h * .76, z, w * .70, .08, d * .68, '#95b265', 7, 3);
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
  private pondLamp: PointLight | null = null;
  private pondLantern: Group | null = null;
  private observatory: Group | null = null;
  private observatoryLamp: PointLight | null = null;
  private observatoryLoaded = false;

  constructor(private glow = GLOW_MAT) {}

  setNight(night: boolean) {
    if (this.pondLamp) this.pondLamp.intensity = night ? 1.1 : 0;
    if (this.observatoryLamp) this.observatoryLamp.intensity = night ? 1.8 : 0;
  }

  sync(g: Garden) {
    const lv2 = homeComplete(g);
    const complete = homeLv3Complete(g);
    if (lv2 && !this.pondLantern) {
      const geometry = new Geo();
      lantern(geometry, 0, 0, 0, .88);
      this.pondLantern = geometry.toGroup({ glow: this.glow, receive: true });
      this.pondLamp = new PointLight('#ffd294', 0, 2.9, 1.6);
      this.pondLamp.position.y = .82;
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
    if (complete && !this.observatoryLoaded) {
      this.observatoryLoaded = true;
      const anchor = new Group();
      anchor.name = 'manor-observatory-terrace';
      anchor.position.set(7.2, .28, -3.8);
      anchor.rotation.y = -.35;
      const lampGeo = new Geo();
      lantern(lampGeo, -1.48, 1.42, -.28, .82);
      anchor.add(lampGeo.toGroup({ glow: this.glow, receive: true }));
      const light = new PointLight('#ffd08a', 0, 5.2, 1.5);
      light.position.set(-.75, 1.15, 1.42);
      anchor.add(light);
      this.observatoryLamp = light;
      this.observatory = anchor;
      this.group.add(anchor);
      void loadModel('./models/manor/observatory.glb').then(({ scene }) => {
        const model = scene.clone(true);
        model.scale.set(1.68, 1.78, 1.68);
        model.traverse(o => { if (o instanceof Mesh) { finishManorFacade(o, true); o.castShadow = true; o.receiveShadow = true; } });
        anchor.add(model);
      }).catch(() => { /* Optional exterior must not block garden load. */ });
    }
    if (this.observatory) this.observatory.visible = complete;
    this.group.visible = lv2;
    if (lv2) {
      const pondShape = homePondShape(g);
      const lamp = complete ? pondShorePoint(pondShape, 1.0, .34) : pondShorePoint(pondShape, 1.24, .34);
      this.pondLantern?.position.set(POND_CENTER.x - (complete ? .85 : 0) + lamp.x, 0, POND_CENTER.z + (complete ? .42 : 0) + lamp.z);
      const key = JSON.stringify([complete, g.decor.map(o => [o.id, o.kind, o.island, o.x, o.z]),
        g.trees.map(o => [o.id, o.island, o.x, o.z]), g.pet?.bed, pondShape, amenityPlot(g, 'fountain').x, amenityPlot(g, 'woodshop').x, builtAmenities(g).includes('woodshop'), shownIslands(g).some(i => i.id === 'farm')]);
      if (key !== this.groundsKey) {
        this.groundsKey = key;
        this.grounds?.removeFromParent();
        this.grounds?.traverse(o => { if (o instanceof Mesh) o.geometry.dispose(); });
        this.grounds = complete ? perimeter(g) : lv2Grounds(g);
        this.grounds.name = complete ? 'manor-perimeter-path' : 'manor-lv2-grounds';
        this.group.add(this.grounds);
      }
    }
    const built = builtAmenities(g);
    const site = g.expansion.site;
    for (const [kind, marker] of this.lots) marker.visible = complete && !built.includes(kind) && site?.project !== AMENITIES[kind].project;

    const pos = site && manorLv3Project(site.project) ? workPosition(g, site) : null;
    const key = site && pos ? [site.project, pos.x, pos.z, Object.keys(site.stones).length, site.startedAt, Math.ceil(deliveredShare(site) * 3)].join(':') : '';
    if (key === this.siteKey) return;
    this.siteKey = key;
    this.site.traverse(node => { if (node instanceof Mesh) node.geometry.dispose(); });
    this.site.clear();
    if (!site || !pos) return;
    this.site.position.set(pos.x, 0, pos.z);
    this.site.userData.manorSite = true;
    this.site.add(workDetails(site));
  }
}
