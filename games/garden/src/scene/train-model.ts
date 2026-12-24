// The garden railway's rolling stock: a green and brass tank engine, high-sided goods wagons and a flower car.
// Cars face +z with the rail at y = 0 and share the gauge, couplers and body ends of rail-path.ts. Axles, the
// engine's rods and the cargo are separate objects, so the scene can turn, move and show them.
import { Group, type Material } from 'three';
import { Geo, P, Rand, range, type V3 } from './artisan';
import { climber } from './manor-landscape';
import { leafyBush, plantingSeason } from './planting';
import { BODY_Z, COUPLER_Y, COUPLER_Z, GAUGE, type RailModel } from './rail-path';
import { boulder, FIELD_STONE } from './island-mesh';
import { goodsPile, logPile, plankStack } from './yard-kit';

/** Axles of each car: position along the body and wheel radius. Drivers are linked by the engine's rods. */
export const AXLES: Record<RailModel, { z: number; r: number; driver?: boolean }[]> = {
  locomotive: [{ z: .98, r: .15 }, { z: .42, r: .25, driver: true }, { z: -.16, r: .25, driver: true }, { z: -.9, r: .17 }],
  cargo_wagon: [{ z: .64, r: .19 }, { z: -.64, r: .19 }],
  flower_wagon: [{ z: .64, r: .19 }, { z: -.64, r: .19 }],
};
/** How far the crank pins stand out from the axle. */
export const CRANK = .11;

const GREEN = '#2f6f58', GREEN2 = '#3d8469', DEEP = '#244f43', CREAM = '#f3e3bd', RED = '#b9472f', BRASS = '#e0ab45', BRASS2 = '#f3c96a', IRON = '#3b454a', COAL = '#2d2c32';

/** An axle with two spoked wheels, turning about x. */
function axle(r: number, driver: boolean): Geo {
  const g = new Geo(), n = r > .2 ? 18 : 14, x = GAUGE / 2 + .02, spokes = driver ? 9 : 7;
  g.cyl([-x, 0, 0], [x, 0, 0], .03, IRON, 6);
  for (const s of [-1, 1]) {
    const at = (a: number, q: number, d: number): V3 => [s * (x + d), Math.sin(a) * q, Math.cos(a) * q];
    for (const k of range(n)) {
      const a = k / n * 6.2832, b = (k + 1) / n * 6.2832;
      // tyre, its flange on the inside, and a painted rim
      g.quad(at(a, r, -.02), at(b, r, -.02), at(b, r, .035), at(a, r, .035), P.metal2);
      g.quad(at(a, r + .018, -.035), at(b, r + .018, -.035), at(b, r, -.02), at(a, r, -.02), P.metal);
      g.quad(at(a, r, .035), at(b, r, .035), at(b, r * .84, .035), at(a, r * .84, .035), P.metal2);
      g.quad(at(a, r * .84, .035), at(b, r * .84, .035), at(b, r * .74, .022), at(a, r * .74, .022), RED);
      g.quad(at(a, r * .74, .022), at(b, r * .74, .022), at(b, r * .74, -.02), at(a, r * .74, -.02), RED);
      g.quad(at(a, r + .018, -.035), at(b, r + .018, -.035), at(b, r * .74, -.02), at(a, r * .74, -.02), IRON);
    }
    for (const k of range(spokes)) { const a = k / spokes * 6.2832; g.cyl(at(a, r * .12, .006), at(a, r * .78, .006), r * .055, '#cf6044', 4); }
    g.cyl(at(0, 0, -.02), at(0, 0, .05), r * .24, RED, 9); g.cyl(at(0, 0, .05), at(0, 0, .062), r * .13, BRASS, 7);
    if (driver) {
      // counterweight opposite the crank pin
      const c = Math.PI; g.poly([at(c - .75, r * .76, .026), at(c - .4, r * .78, .026), at(c, r * .79, .026), at(c + .4, r * .78, .026), at(c + .75, r * .76, .026), at(c, r * .34, .026)], '#a03b29');
      g.cyl(at(0, CRANK, .02), at(0, CRANK, .095), .026, P.metal2, 7);
    }
  }
  return g;
}

/** Buffers, hook and the bar to the coupling point, on either end. */
function ends(g: Geo, model: RailModel, beam: string) {
  for (const [i, s] of [1, -1].entries()) {
    const z = BODY_Z[model][i] * s, reach = COUPLER_Z[model] * s;
    g.box(0, .27, z - s * .04, .86, .15, .08, beam); g.box(0, .335, z + s * .003, .82, .018, .01, CREAM);
    for (const x of [-.29, .29]) { g.cyl([x, .345, z], [x, .345, z + s * .07], .034, IRON, 7); g.cyl([x, .345, z + s * .07], [x, .345, z + s * .092], .062, P.metal2, 9); }
    g.cyl([0, COUPLER_Y, z], [0, COUPLER_Y, reach], .028, P.metal, 6); g.cyl([0, COUPLER_Y - .05, reach - s * .02], [0, COUPLER_Y + .05, reach - s * .02], .02, P.metal, 5);
  }
}

function engine(g: Geo) {
  // frames, footplate and its brass edge
  g.box(0, .3, 0, .5, .13, 2.66, DEEP); g.box(0, .5, .35, .98, .045, 2.0, '#4a5450');
  for (const x of [-.49, .49]) g.box(x, .485, .35, .02, .06, 2.0, BRASS);
  for (const s of [-1, 1]) {
    // splashers over the drivers
    for (const a of AXLES.locomotive.filter(q => q.driver)) for (const k of range(7)) {
      const a0 = Math.PI * k / 7, a1 = Math.PI * (k + 1) / 7, q = a.r + .045, p = (t: number, x: number): V3 => [s * x, .25 + Math.sin(t) * q + .02, a.z + Math.cos(t) * q];
      if (p((a0 + a1) / 2, 0)[1] < .5) continue;
      g.quad(p(a0, .33), p(a1, .33), p(a1, .47), p(a0, .47), GREEN2); g.tri(p(a0, .47), p(a1, .47), [s * .47, .53, a.z], GREEN);
    }
    // cylinders with their guide bars, steps and a handrail
    g.box(s * .42, .24, .98, .13, .1, .32, DEEP); g.cyl([s * .47, .3, .8], [s * .47, .3, 1.17], .095, GREEN2, 10); for (const z of [.8, 1.17]) g.cyl([s * .47, .3, z - .015], [s * .47, .3, z + .015], .102, BRASS, 10);
    g.cyl([s * .47, .36, .5], [s * .47, .36, .8], .012, P.metal2, 4);
    for (const y of [.18, .32]) g.box(s * .45, y, -.62, .1, .02, .16, P.woodmid); for (const z of [-.7, -.54]) g.box(s * .49, .18, z, .015, .32, .02, IRON);
    g.cyl([s * .325, .97, -.3], [s * .325, .97, 1.1], .012, BRASS2, 5); for (const z of [-.1, .5, 1.05]) g.cyl([s * .28, .94, z], [s * .33, .97, z], .012, BRASS, 4);
  }
  // boiler with brass bands, smokebox and its hinged door
  g.cyl([0, .84, -.42], [0, .84, .98], .295, GREEN, 16); g.cyl([0, .84, .96], [0, .84, 1.26], .31, IRON, 16);
  for (const z of [-.36, -.02, .34, .7, .96]) g.cyl([0, .84, z - .014], [0, .84, z + .014], .304, BRASS, 16);
  g.cyl([0, .84, 1.26], [0, .84, 1.285], .275, '#4d585c', 16); g.cyl([0, .84, 1.285], [0, .84, 1.325], .225, IRON, 14, .16); g.cyl([0, .84, 1.32], [0, .84, 1.35], .045, BRASS2, 8);
  g.box(-.1, .83, 1.325, .22, .024, .014, BRASS); g.box(0, .5, 1.1, .34, .09, .34, IRON);
  // chimney, domes, bell and whistle
  g.lathe(0, 1.1, 1.1, [[.14, 0], [.115, .05], [.1, .1], [.105, .26], [.15, .37], [.165, .4], [.165, .44], [.12, .45], [.09, .4]], COAL, 14); g.lathe(0, 1.1, 1.1, [[.155, .365], [.178, .39], [.178, .425], [.155, .445]], BRASS, 14);
  g.lathe(0, 1.1, .52, [[.17, 0], [.13, .05], [.125, .14], [.1, .21], [.05, .25], [0, .26]], BRASS2, 13); g.lathe(0, 1.1, .16, [[.15, 0], [.115, .04], [.115, .13], [.08, .18], [0, .2]], GREEN2, 12); g.ell(0, 1.31, .16, .03, .03, .03, BRASS, 6, 4);
  for (const x of [-.07, .07]) g.box(x, 1.12, .8, .016, .17, .03, IRON); g.lathe(0, 1.15, .8, [[.062, 0], [.05, .03], [.04, .08], [.02, .1], [0, .105]], BRASS2, 9); g.cyl([-.08, 1.27, .8], [.08, 1.27, .8], .012, IRON, 4);
  g.cyl([.09, 1.1, -.22], [.09, 1.27, -.22], .014, BRASS, 5); g.cyl([.09, 1.24, -.22], [.09, 1.3, -.22], .024, BRASS2, 6);
  // head lamp
  g.box(0, 1.12, 1.29, .15, .15, .1, BRASS); g.cyl([0, 1.2, 1.34], [0, 1.2, 1.37], .062, BRASS2, 10); g.cyl([0, 1.2, 1.365], [0, 1.2, 1.38], .05, P.window2, 10); g.cone(0, 1.27, 1.29, .085, .06, BRASS, 6);
  // cowcatcher
  for (const k of range(7)) { const x = (k - 3) * .115; g.cyl([x, .27, 1.36], [x * .72, .07, 1.36 + .12 - Math.abs(k - 3) * .018], .02, RED, 5); } g.cyl([-.25, .075, 1.44], [0, .07, 1.485], .018, RED, 5); g.cyl([.25, .075, 1.44], [0, .07, 1.485], .018, RED, 5);
  // cab: lined panels, glazed fronts, open sides under an arched roof, coal bunker behind
  const z0 = -1.16, z1 = -.44, w = .49;
  g.box(0, .5, (z0 + z1) / 2, .94, .04, z1 - z0, P.woodmid);
  for (const s of [-1, 1]) {
    g.box(s * w, .5, (z0 + z1) / 2, .035, .43, z1 - z0, GREEN); g.box(s * (w + .02), .57, (z0 + z1) / 2, .01, .29, z1 - z0 - .14, CREAM); g.box(s * (w + .024), .59, (z0 + z1) / 2, .01, .25, z1 - z0 - .18, GREEN2);
    for (const k of range(5)) { const a = k / 5 * 6.283; g.ell(s * (w + .034), .715 + Math.sin(a) * .045, (z0 + z1) / 2 + Math.cos(a) * .045, .008, .03, .03, '#f7b7c6', 5, 3); } g.ell(s * (w + .038), .715, (z0 + z1) / 2, .01, .024, .024, BRASS2, 5, 3);
    for (const z of [z0 + .02, z1 - .02]) g.box(s * w, .93, z, .045, .45, .045, GREEN); g.box(s * w, .92, (z0 + z1) / 2, .055, .03, z1 - z0, BRASS);
    g.box(s * w, 1.32, (z0 + z1) / 2, .04, .07, z1 - z0, GREEN);
    // front and back lights either side of the boiler
    for (const z of [z0 + .01, z1 - .01]) { g.box(s * .35, 1.0, z, .2, .26, .02, P.window); for (const x of [.24, .46]) g.box(s * x, .98, z, .03, .32, .036, CREAM); for (const y of [.975, 1.27]) g.box(s * .35, y, z, .25, .03, .036, CREAM); }
  }
  for (const z of [z0 + .01, z1 - .01]) { g.box(0, .5, z, .96, .48, .03, GREEN); g.box(0, 1.29, z, .96, .1, .03, GREEN); g.box(0, .96, z, .42, .36, .028, GREEN); }
  const roof = (k: number, z: number): V3 => { const a = Math.PI * (.14 + .72 * k / 8), h = Math.sin(a); return [Math.cos(a) * .64, 1.18 + h * .36, z]; };
  for (const k of range(8)) { g.quad(roof(k, z0 - .12), roof(k + 1, z0 - .12), roof(k + 1, z1 + .14), roof(k, z1 + .14), k % 2 ? RED : '#c4553a'); for (const z of [z0 - .12, z1 + .14]) { const a = roof(k, z), b = roof(k + 1, z), d = z < -.8 ? -.02 : .02; g.quad([a[0], a[1] + .012, z + d], [b[0], b[1] + .012, z + d], [b[0], b[1] - .05, z + d], [a[0], a[1] - .05, z + d], CREAM); } }
  for (const z of [z0 + .01, z1 - .01]) g.poly([[-.46, 1.36, z], [.46, 1.36, z], roof(2, z), roof(4, z), roof(6, z)], GREEN);
  g.cyl([0, 1.52, -.8], [0, 1.6, -.8], .07, BRASS, 8, .05);
  g.box(0, .5, -1.27, .92, .3, .2, GREEN); g.box(0, .8, -1.27, .95, .025, .23, BRASS);
  const r = new Rand(61); for (const k of range(16)) boulder(g, r, [(k % 8 - 3.5) * .108, .83 + (k > 7 ? .05 : 0), -1.27 + r.uniform(-.055, .055)], [.065, .055, .06], ['#1d1c21', '#2a2930', '#38373f', '#474650', '#5a5964'], 8);
}

/** Frame, springs and axle boxes shared by the wagons. */
function underframe(g: Geo) {
  for (const s of [-1, 1]) {
    g.box(s * .4, .33, 0, .07, .09, 1.94, IRON);
    for (const { z, r } of AXLES.cargo_wagon) { g.box(s * .44, r - .06, z, .06, .14, .13, IRON); g.cyl([s * .47, r, z], [s * .485, r, z], .035, BRASS, 7); for (const k of range(3)) g.box(s * .44, .295 + k * .018, z, .045, .014, .42 - k * .11, P.metal); }
    g.box(s * .44, .3, 0, .03, .03, .5, P.woodmid);
  }
  g.box(0, .4, 0, .98, .045, 1.98, P.wooddark);
}
/** Planked sides held by painted iron straps. */
function sides(g: Geo, r: Rand, boards: number, tone: readonly string[], strap: string) {
  const h = .1, y0 = .445;
  for (const b of range(boards)) {
    for (const s of [-1, 1]) g.box(s * .475, y0 + b * h, 0, .04, h * .92, 1.96, r.choice(tone));
    for (const s of [-1, 1]) g.box(0, y0 + b * h, s * .96, .92, h * .92, .04, r.choice(tone));
  }
  const top = y0 + boards * h;
  for (const s of [-1, 1]) for (const z of [-.93, -.32, .32, .93]) { g.box(s * .5, .36, z, .022, top - .34, .07, strap); for (const y of [.42, top - .08]) g.cyl([s * .51, y, z], [s * .522, y, z], .014, BRASS2, 5); }
  for (const s of [-1, 1]) { for (const x of [-.36, .36]) g.box(x, .4, s * .985, .06, top - .38, .022, strap); g.box(s * .475, top - .008, 0, .06, .025, 2.0, strap); g.box(0, top - .008, s * .96, .96, .025, .06, strap); }
  return top;
}
function goodsWagon(g: Geo, level: number, r: Rand) {
  underframe(g);
  const top = sides(g, r, level >= 2 ? 4 : 2, ['#b9824f', '#a97243', '#c48f5b'], DEEP);
  for (const s of [-1, 1]) { g.box(s * .5, .52, 0, .012, .15, .34, CREAM); g.box(s * .505, .535, 0, .012, .12, .3, RED); for (const k of range(3)) g.ell(s * .513, .595, (k - 1) * .075, .006, .026, .026, k === 1 ? BRASS2 : CREAM, 5, 3); }
  if (level < 2) return;
  // corner posts with lamps, and a rolled tarpaulin on the end board
  for (const x of [-.45, .45]) for (const z of [-.93, .93]) { g.box(x, top, z, .06, .1, .06, DEEP); g.ell(x, top + .13, z, .035, .04, .035, P.window, 6, 4); g.cone(x, top + .155, z, .045, .035, BRASS, 6); }
  g.cyl([-.38, top + .06, -.96], [.38, top + .06, -.96], .06, '#7f9b86', 9); for (const x of [-.25, .25]) g.cyl([x - .015, top + .06, -.96], [x + .015, top + .06, -.96], .065, P.rope, 9);
}
const BLOOMS = { spring: ['#f7a9c0', '#fffaf0', '#ffd257'], summer: ['#f28fae', '#fffaf0', '#b79be8'], autumn: ['#f0a04b', '#d9705a', '#ffd45e'], winter: ['#fffaf0', '#e9f2f4', '#d6485a'] } as const;
function flowerCar(g: Geo, r: Rand) {
  underframe(g);
  const blooms = BLOOMS[plantingSeason()], top = sides(g, r, 2, [CREAM, '#ead7ab', '#f6e9c8'], '#5f9a6c');
  // window boxes along both sides, spilling over the edge
  for (const s of [-1, 1]) for (const z of [-.6, 0, .6]) { g.box(s * .535, .52, z, .085, .1, .48, '#b56a45'); g.box(s * .535, .61, z, .1, .02, .5, '#cc805a'); leafyBush(g, r, [s * .535, .655, z], [.055, .065, .23], undefined, [...blooms], 1.3, true); }
  // an arched arbour: four posts, three hoops and roses along the ridge
  const hoop = (k: number, z: number): V3 => { const a = Math.PI * k / 8; return [Math.cos(a) * .44, 1.02 + Math.sin(a) * .28, z]; };
  for (const z of [-.86, 0, .86]) { for (const s of [-1, 1]) g.box(s * .44, top, z, .05, 1.03 - top, .05, '#f6ecd2'); for (const k of range(8)) g.cyl(hoop(k, z), hoop(k + 1, z), .024, '#f6ecd2', 5); }
  for (const k of [0, 2, 4, 6, 8]) g.cyl(hoop(k, -.94), hoop(k, .94), .016, '#e8d9b4', 4);
  for (const k of [0, 3, 5, 8]) climber(g, r, hoop(k, -.92), hoop(k, .92), .045);
  // a slatted bench down the middle when there is no cargo to carry
  for (const x of [-.09, .09]) g.box(x, .62, 0, .14, .025, 1.2, P.woodlight); for (const z of [-.5, 0, .5]) g.box(0, .445, z, .26, .18, .04, P.woodmid);
}

/** Goods of one kind filling a wagon's floor. */
function load(kind: string, flower: boolean, deep: boolean): Geo {
  const g = new Geo(), r = new Rand(kind.length * 31 + 7), floor = deep ? .56 : .45, turned = (z: number, draw: () => void) => { const m = g.mark(); draw(); g.transformSince(m, ([x, y, q]) => [q, y + floor, z - x]); };
  if (deep) g.box(0, .445, 0, .9, .115, 1.86, P.woodmid);
  if (flower) { for (const z of [-.62, .62]) turned(z, () => goodsPile(g, { [kind]: 2 }, false, 7 + kind.length)); return g; }
  if (kind === 'wood') turned(0, () => logPile(g, r, 0, 0, 3, 1.76, .125));
  else if (kind === 'plank') for (const z of [-.46, .46]) turned(z, () => plankStack(g, r, 0, 0, 0, .86, .76, 5));
  else if (kind === 'stone') for (const k of range(24)) { const s = r.uniform(.11, .17); boulder(g, r, [r.uniform(-.28, .28), floor + s * .7 + (k > 12 ? .17 : 0), (k % 13 / 12 - .5) * (k > 12 ? 1.2 : 1.6)], [s, s * .85, s], FIELD_STONE, 11); }
  else if (kind === 'sand') { for (const z of [-.45, .45]) g.ell(0, floor, z, .43, .3, .56, z < 0 ? '#e6cf9a' : '#dcc288', 12, 6); }
  else for (const z of [-.6, 0, .6]) turned(z, () => goodsPile(g, { [kind]: 8 }, true, 5 + Math.round(z * 10)));
  return g;
}

export interface TrainCar { group: Group; deep: boolean; axles: Group[]; rods: Group | null; loads: Map<string, Group> }
/** Builds one car. Loads are made on first use through `showLoad`. */
export function trainCar(model: RailModel, level: number, glow: Material, seed = 1): TrainCar {
  const g = new Geo(), r = new Rand(401 + seed * 37), group = new Group();
  ends(g, model, model === 'flower_wagon' ? '#5f9a6c' : RED);
  if (model === 'locomotive') engine(g); else if (model === 'cargo_wagon') goodsWagon(g, level, r); else flowerCar(g, r);
  const body = g.toGroup({ glow, receive: true }); body.name = `${model}-body`; group.add(body);
  const axles = AXLES[model].map(({ z, r: radius, driver }) => { const a = axle(radius, !!driver).toGroup({ receive: true }); a.position.set(0, radius, z); group.add(a); return a; });
  let rods: Group | null = null;
  if (model === 'locomotive') {
    // coupling rods between the drivers and connecting rods to the cylinders, moving as one with the crank
    const q = new Geo(), [a, b] = AXLES.locomotive.filter(k => k.driver);
    for (const s of [-1, 1]) { const x = s * (GAUGE / 2 + .1); q.box(x, -.02, (a.z + b.z) / 2, .022, .04, a.z - b.z + .06, P.metal2); for (const z of [a.z, b.z]) q.cyl([x - s * .012, 0, z], [x + s * .02, 0, z], .036, BRASS, 8); q.cyl([x + s * .018, .0, a.z], [x + s * .018, .02, .82], .016, P.metal2, 5); }
    rods = q.toGroup({ receive: true }); group.add(rods);
  }
  return { group, deep: level >= 2 && model === 'cargo_wagon', axles, rods, loads: new Map() };
}
/** Shows goods of one kind in a wagon, or none. */
export function showLoad(car: TrainCar, model: RailModel, kind: string | null) {
  if (model === 'locomotive') return;
  if (kind && !car.loads.has(kind)) { const made = load(kind, model === 'flower_wagon', car.deep).toGroup({ receive: true }); made.name = `load-${kind}`; made.traverse(o => { o.userData.industry = 'railway'; }); car.group.add(made); car.loads.set(kind, made); }
  for (const [id, made] of car.loads) made.visible = id === kind;
}
