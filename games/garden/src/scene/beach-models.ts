// The beach island: wooded crags at the back, a sandy bay with a lagoon in front, and its working yards. Yards are drawn
// in their pad's frame (+z toward the sea) and stay inside the pads' reserved boxes, so placed decorations keep their room.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { beachGrassRadius } from '../island-placement';
import { Geo, P, Rand, barrel, lantern, range, type V3 } from './artisan';
import { leafyBush } from './planting';
import * as art from './scenery';
import { CUT_STONE, PLANKS, TILES, crate, cutBlock, gableRoof, jibCrane, log, logPile, mooringPost, openShed, placed, plankDeck, plankStack, sack } from './yard-kit';

const SAND = ['#e9d6a8', '#e3cd9c', '#efdfb8', '#dcc592'] as const, WET = ['#c9b186', '#bda478'] as const, PIT = ['#c4a673', '#b8996a', '#cfb27e'] as const;
const CRAG: art.Ramp = ['#7d8178', '#929789', '#a7ab9b', '#bbbeac', '#cfd0bf'];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The way boats leave the bay; the jetty runs along it beside the berth. */
export const BAY_OUT = { x: .72 / Math.hypot(.72, .7), z: .7 / Math.hypot(.72, .7) } as const;
export const JETTY_TURN = Math.atan2(BAY_OUT.x, BAY_OUT.z);
const LAGOON = { x: -3.05, z: 5.0, rx: 2.0, rz: 1.35 } as const;
const lagoon = (x: number, z: number) => Math.hypot((x - LAGOON.x) / LAGOON.rx, (z - LAGOON.z) / LAGOON.rz) + .07 * Math.sin(Math.atan2(z - LAGOON.z, x - LAGOON.x) * 5 + 1);
/** The bay is swept by rays from a point behind the crags; `u` runs 0..1 from its eastern to its western end. */
const POLE = -4.6, SWEEP = [.86, 2.29] as const;
function sandRay(u: number) {
  const a = SWEEP[0] + (SWEEP[1] - SWEEP[0]) * u, c = Math.cos(a), s = Math.sin(a), at = (q: number) => [c * q, POLE + s * q] as const;
  let lo = 0, hi = 16;
  for (let k = 0; k < 30; k++) { const q = (lo + hi) / 2, [x, z] = at(q); if (Math.hypot(x, z) < beachGrassRadius(Math.atan2(z, x))) lo = q; else hi = q; }
  // the near edge of the reserved sandbank, an ellipse at (-.2, 3.1)
  const A = (c / 5.2) ** 2 + (s / 2.5) ** 2, zc = POLE - 3.1, B = 2 * (.2 * c / 27.04 + zc * s / 6.25), C = .04 / 27.04 + zc * zc / 6.25 - 1, d = B * B - 4 * A * C;
  const wave = .09 * Math.sin(a * 17) + .05 * Math.sin(a * 37), from = d < 0 ? lo - .1 : Math.min(lo - .1, (-B - Math.sqrt(d)) / (2 * A) + wave);
  return { at, from, rim: lo };
}
const sandHeight = (x: number, z: number) => {
  const wet = 1 - smooth(.72, 1.12, lagoon(x, z)), berm = smooth(1, 1.25, lagoon(x, z)) * (1 - smooth(1.3, 1.9, lagoon(x, z)));
  return .062 + .012 * Math.sin(x * 2.1 + z * 3.3) + .07 * berm - .05 * wet;
};
/** The sandy bay: faceted, darker where the lagoon wets it, spilling a little over the rim. */
export function beachSand(g: Geo, coarse = false) {
  const r = new Rand(61), n = coarse ? 20 : 54, m = coarse ? 4 : 11;
  const rows = range(n + 1).map(i => {
    const { at, from, rim } = sandRay(i / n);
    const ring = range(m + 1).map(j => {
      const [x, z] = at(from + (rim + .05 - from) * j / m + (j && j < m && !coarse ? r.uniform(-.05, .05) : 0));
      return [x, j ? sandHeight(x, z) : .004, z] as V3;
    });
    const drape = .16 + .1 * Math.sin(i * .48) + .05 * Math.sin(i * 1.13), out = (d: number, y: number): V3 => { const [x, z] = at(rim), q = Math.hypot(x, z); return [x * (1 + d / q), y, z * (1 + d / q)]; };
    ring.push(out(.17, -.05), out(.2, -.05 - drape));
    return ring;
  });
  for (const i of range(n)) for (const j of range(m + 2)) {
    const [a, b, c, d] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]];
    for (const t of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3;
      g.tri(t[0], t[2], t[1], r.choice(lagoon(x, z) < 1.12 && j < m ? WET : SAND));
    }
  }
}
export const WATER_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .22, transparent: true, depthWrite: false });
/** A see-through sheet with its own colour and opacity at every corner. */
function sheet(quads: { p: V3[]; c: [number, number, number, number][] }[]) {
  const pos: number[] = [], col: number[] = [];
  for (const { p, c } of quads) for (const k of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { pos.push(...p[k]); col.push(...c[k]); }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, WATER_MAT); mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.userData.clear = true;
  return mesh;
}
const FALL = [1.98, 2.24] as const;
/** The lagoon's water, foam along its edge, and the thin fall where it runs off the rim. */
export function beachWater() {
  const root = new Group(), N = 40, y = .055, quads: Parameters<typeof sheet>[0] = [];
  const edge = (k: number, q: number): V3 => {
    const a = k / N * Math.PI * 2, base = q - .07 * Math.sin(a * 5 + 1); let x = LAGOON.x + Math.cos(a) * LAGOON.rx * base, z = LAGOON.z + Math.sin(a) * LAGOON.rz * base;
    const angle = Math.atan2(z, x), rim = beachGrassRadius(angle) + .02, d = Math.hypot(x, z); if (d > rim) { x *= rim / d; z *= rim / d; }
    return [x, y, z];
  };
  const deep: [number, number, number, number] = [.17, .5, .53, .9], shoal: [number, number, number, number] = [.42, .75, .7, .66], foam: [number, number, number, number] = [1, .98, .92, .85], none: [number, number, number, number] = [1, .98, .92, 0];
  for (const k of range(N)) {
    quads.push({ p: [[LAGOON.x, y, LAGOON.z], edge(k + 1, .55), edge(k, .55)], c: [deep, deep, deep] }, { p: [edge(k, .55), edge(k + 1, .55), edge(k + 1, 1), edge(k, 1)], c: [deep, deep, shoal, shoal] });
    const up = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
    quads.push({ p: [up(edge(k, .93), .006), up(edge(k + 1, .93), .006), up(edge(k + 1, 1), .008), up(edge(k, 1), .008)], c: [none, none, foam, foam] });
  }
  const water = sheet(quads); water.name = 'coastal-water-plane'; root.add(water);
  const fall: Parameters<typeof sheet>[0] = [], M = 7, drop = (j: number): [number, number, number] => j === 0 ? [-.14, y + .004, 0] : j === 1 ? [.12, y - .02, .1] : [.26 + .1 * (j / 9), y - .12 - (j - 2) * .42, .12];
  for (const i of range(M)) for (const j of range(10)) {
    const p = (u: number, v: number): V3 => { const a = FALL[0] + (FALL[1] - FALL[0]) * u / M, [out, h] = drop(v), q = beachGrassRadius(a) + out + .03 * Math.sin(u * 2.4 + v); return [Math.cos(a) * q, h, Math.sin(a) * q]; };
    const tone = (v: number): [number, number, number, number] => { const w = i % 2 ? .12 : 0; return [.55 + w + v * .03, .82 + v * .012, .82 + v * .012, (.82 - w) * (1 - smooth(4, 10, v))]; };
    fall.push({ p: [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], c: [tone(j), tone(j), tone(j + 1), tone(j + 1)] });
  }
  const f = sheet(fall); f.name = 'lagoon-fall'; f.receiveShadow = false; root.add(f);
  return root;
}

/** One crag: weathered tiers that step in at mossy ledges. */
function crag(g: Geo, r: Rand, x: number, z: number, rx: number, rz: number, h: number, coarse = false) {
  const n = coarse ? 7 : 11, tiers = [[1.02, -.05], [.98, .2], [.88, .34], [.78, .36], [.74, .56], [.62, .69], [.5, .71], [.44, .88], [.2, 1]] as const;
  const wide = range(n).map(() => r.uniform(.84, 1.14)), phase = r.uniform(0, 6.28);
  const rings = tiers.map(([q, y], k) => range(n).map(i => {
    const a = (i + (coarse ? 0 : r.uniform(-.12, .12))) / n * Math.PI * 2 + phase, w = q * wide[i] * (coarse ? 1 : r.uniform(.95, 1.05));
    return [x + Math.cos(a) * rx * w, y * h * (k > 1 ? 1 + .1 * Math.sin(a * 2 + phase) : 1), z + Math.sin(a) * rz * w] as V3;
  }));
  const top = rings.at(-1)!.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n] as V3, [0, .03 * h, 0] as V3);
  for (const k of range(tiers.length - 1)) for (const i of range(n)) {
    const j = (i + 1) % n, ledge = tiers[k + 1][1] - tiers[k][1] < .05, tone = () => ledge ? r.choice(['#8aa65c', '#9ab268', '#7c9851']) : CRAG[Math.max(0, Math.min(4, Math.floor(1 + tiers[k][1] * 2.4 + r.uniform(-.8, 1.2))))];
    g.tri(rings[k][i], rings[k + 1][i], rings[k + 1][j], tone()); g.tri(rings[k][i], rings[k + 1][j], rings[k][j], tone());
  }
  for (const i of range(n)) g.tri(rings.at(-1)![i], top, rings.at(-1)![(i + 1) % n], r.choice(['#94ad63', '#a5bb72']));
}
export function beachMountain(coarse = false) {
  const g = new Geo(), r = new Rand(419);
  crag(g, r, -1.2, -3.15, 2.1, 1.75, 4.1, coarse); crag(g, r, 1.6, -3.1, 1.95, 1.65, 3.4, coarse); crag(g, r, .15, -2, 1.3, .95, 1.9, coarse);
  if (!coarse) {
    crag(g, r, -3.05, -3.4, .8, .7, 1.35); crag(g, r, 3.45, -3.1, .75, .7, 1.2);
    // pines and bushes hold on to the ledges
    for (const [x, y, z, s] of [[-2.35, 1.5, -2.3, .3], [2.55, 1.24, -2.25, .27], [-.2, .72, -1.4, .24], [.8, 2.35, -3.3, .24], [-1.2, 4.05, -3.15, .3]] as const) art.cypress(g, r, x, z, s, y);
    for (const [x, y, z] of [[-.6, 1.5, -1.95], [1.35, 1.25, -1.85], [-2.1, 2.9, -2.6], [2.1, 2.45, -2.5]] as const) leafyBush(g, r, [x, y, z], [.24, .17, .2], undefined, [], .5, true);
  }
  return g;
}
/** Coconut palm: a ringed, leaning trunk and a crown of folded, notched fronds. */
export function palm(g: Geo, r: Rand, x: number, z: number, h: number, lean: number, dir: number, y = .04) {
  const at = (t: number): V3 => [x + Math.cos(dir) * lean * t * t, y + h * t, z + Math.sin(dir) * lean * t * t], n = 7;
  for (const i of range(n)) { g.cyl(at(i / n), at((i + 1) / n), .1 - .045 * i / n, i % 2 ? '#a98260' : '#997150', 7, .088 - .045 * i / n); }
  const c = at(1), fronds = 9;
  for (const k of range(fronds)) {
    const a = k / fronds * Math.PI * 2 + r.uniform(-.2, .2), len = r.uniform(.82, 1.05) * (.55 + h * .2), rise = r.uniform(.14, .34), color = r.choice(['#5f9a4c', '#74ad55', '#4f8a47', '#86ba5f']), M = 6;
    const spine = (t: number): V3 => [c[0] + Math.cos(a) * len * t, c[1] + rise * Math.sin(t * 2.4) - .62 * len * t ** 2.6, c[2] + Math.sin(a) * len * t];
    for (const i of range(M)) for (const s of [-1, 1]) {
      const p = spine(i / M), q = spine((i + 1) / M), w = .21 * Math.sin(Math.PI * (.14 + .8 * (i + .5) / M)) * len * 1.1;
      const tip: V3 = [(p[0] + q[0] * 2) / 3 - Math.sin(a) * s * w, (p[1] + q[1] * 2) / 3 - w * .42, (p[2] + q[2] * 2) / 3 + Math.cos(a) * s * w];
      g.tri(p, tip, q, s > 0 ? color : '#4c8443');
    }
  }
  for (const k of range(3)) g.ell(c[0] + Math.cos(k * 2.1) * .09, c[1] - .07, c[2] + Math.sin(k * 2.1) * .09, .065, .075, .065, '#8a5b3a', 7, 5);
}
/** Woods round the crags, palms and shore finds round the bay. */
export function* beachGreenery(g: Geo, low: boolean): Generator<void> {
  const r = new Rand(733), leaves = ['#6f9d48', '#7fae50', '#5f8f42'];
  for (const [i, [x, z, s]] of ([[-4.55, -1.75, .52], [-3.95, -2.75, .46], [-5.2, -2.45, .38], [4.35, -1.85, .5], [4.9, -2.65, .4], [-2.7, -1.55, .34], [3.55, -1.65, .36]] as const).entries()) {
    if (low && i > 3) break;
    art.tree(g, r, x, z, s, leaves, false); if (i % 2) yield;
  }
  yield;
  for (const [x, z, h, lean, dir] of [[-4.45, 3.35, 1.75, .5, 2.2], [-4.95, 3.75, 1.35, .42, 3], [-1.25, 5.65, 1.65, .55, 1.9], [4.95, 2.95, 1.6, .45, -.3], [1.15, 5.6, 1.3, .4, .9]] as const) palm(g, r, x, z, h, lean, dir);
  yield;
  if (low) return;
  for (const [x, z] of [[-4.75, -1.35], [-3.4, -2.2], [4.75, -1.4], [-5.4, -1.7]] as const) leafyBush(g, r, [x, .14, z], [.3, .22, .26], undefined, [], 1, true);
  // dune grass along the edge of the sand
  for (const i of range(18)) { const ray = sandRay(.05 + i * .053), edge = ray.at(ray.from + .05); for (const k of range(5)) { const x = edge[0] + r.uniform(-.09, .09), z = edge[1] + r.uniform(-.09, .09), d = r.uniform(0, 6.28); g.tri([x - .012, .03, z], [x + .012, .03, z], [x + Math.cos(d) * .07, r.uniform(.16, .27), z + Math.sin(d) * .07], r.choice(['#b9b46c', '#9aa85a', '#cdbf7f'])); if (k > 2 && i % 2) break; } }
  // shore finds: boulders, shells, a starfish, driftwood, a skiff drawn up on the sand
  for (const [x, z, s] of [[-4.85, 4.35, .2], [-1.35, 4.35, .13], [-4.3, 5.05, .15], [.9, 5.95, .17], [-3.4, 3.35, .12]] as const) { art.lobe(g, r, [x, .09, z], [s * 1.2, s * .8, s], CRAG, .16); art.lobe(g, r, [x + s, .06, z + s * .6], [s * .6, s * .45, s * .5], CRAG, .16); }
  for (const [x, z, a] of [[-1.7, 3.95, .4], [.3, 5.2, 2], [-.4, 4.75, 1.1]] as const) for (const k of range(5)) { const b = a + k * 1.2566; g.poly([[x, .1, z], [x + Math.cos(b - .35) * .05, .085, z + Math.sin(b - .35) * .05], [x + Math.cos(b) * .12, .08, z + Math.sin(b) * .12], [x + Math.cos(b + .35) * .05, .085, z + Math.sin(b + .35) * .05]], k % 2 ? '#e98c6a' : '#f0a27f'); }
  for (const [x, z] of [[-2, 3.6], [.75, 4.75], [-.95, 5.05], [1.65, 5.4], [-1.05, 4.4]] as const) { g.cone(x, .07, z, .045, .05, P.white, 6); g.ell(x + .08, .08, z + .05, .03, .018, .024, P.pink, 6, 3); }
  log(g, [-.75, .13, 5.3], [.05, .14, 5.65], .055, '#b9a58c'); g.cyl([-.4, .15, 5.45], [-.3, .34, 5.3], .022, '#b9a58c', 5);
  placed(g, .55, .12, 5.05, -.5, () => {
    for (const s of [-1, 1]) for (const [i, [z0, w0, z1, w1]] of ([[-.5, .13, -.2, .24], [-.2, .24, .2, .23], [.2, .23, .58, .02]] as const).entries()) { g.quad([0, 0, z0], [0, 0, z1], [s * w1, .2, z1], [s * w0, .2, z0], i % 2 ? '#7ba7a4' : '#6b9996'); g.cyl([s * w0, .2, z0], [s * w1, .2, z1], .016, P.woodlight, 4); }
    g.poly([[-.13, .2, -.5], [.13, .2, -.5], [0, 0, -.5]], '#5f8c8a'); for (const z of [-.25, .1]) g.box(0, .15, z, .42, .02, .09, P.woodlight);
    g.cyl([-.3, .06, -.35], [.24, .24, .4], .012, P.woodmid, 5); g.ell(.27, .25, .44, .035, .02, .07, P.woodmid, 6, 3);
  });
}
/** What stands in for all this from the manor and the next islands: same outline, few faces. */
export function farBeach() {
  const g = new Geo(), r = new Rand(226);
  art.island(g, beachGrassRadius, 0, 0, 0, 4.8, 226, 'summer', { vines: 0, pillars: 0, stones: 0, rim: false, coarseCap: true, coast: 0 });
  beachSand(g, true);
  g.ell(LAGOON.x, .03, LAGOON.z - .15, LAGOON.rx * .86, .05, LAGOON.rz * .8, '#6fbab6', 12, 3);
  g.merge(beachMountain(true));
  for (const [x, z, q] of [[-4.5, -1.8, .72], [-3.9, -2.7, .66], [4.4, -1.9, .7], [4.9, -2.6, .55], [-2.7, -1.5, .5], [3.5, -1.6, .5]] as const) {
    g.cyl([x, 0, z], [x, q, z], .08, P.wood, 5, .06);
    art.lobe(g, r, [x, q * 1.5, z], [q, q * .85, q], art.leafRamp(r.choice(['#6f9d48', '#7fae50', '#5f8f42'])), .08, .7, true);
  }
  return g;
}

/** Bare trodden earth under a yard, with a ragged edge. */
function yardFloor(g: Geo, r: Rand, rx: number, rz: number, z: number, tones: readonly string[]) {
  const n = 14, edge = range(n).map(i => { const a = i / n * Math.PI * 2, q = r.uniform(.86, 1.08); return [Math.cos(a) * rx * q, -.045, z + Math.sin(a) * rz * q] as V3; });
  for (const i of range(n)) { const a = edge[i], b = edge[(i + 1) % n], m = (p: V3): V3 => [p[0] * .55, -.035, z + (p[2] - z) * .55]; g.quad(a, m(a), m(b), b, r.choice(tones)); g.tri(m(a), [0, -.033, z], m(b), r.choice(tones)); }
}
function loggingYard(g: Geo, level: number) {
  const r = new Rand(301);
  yardFloor(g, r, 1.12, 1.3, -.1, ['#c7a878', '#bd9b6b', '#d1b487']);
  openShed(g, r, -.05, -1.05, 1.75, 1.05, 1.02, .5, TILES.moss);
  // stump and axe
  g.cyl([.62, -.04, .82], [.62, .2, .82], .2, P.wood, 9, .17); g.cyl([.62, .2, .82], [.62, .212, .82], .16, '#e3bd86', 9); g.cyl([.62, .212, .82], [.62, .22, .82], .085, '#c99a62', 7);
  g.cyl([.6, .24, .8], [.86, .56, .92], .018, P.woodlight, 5); g.box(.6, .19, .8, .05, .1, .15, P.metal2, .5);
  for (const [x, z, a] of [[.3, .98, .3], [.38, .74, 1.4], [.84, 1.08, 2.2]] as const) g.box(x, -.03, z, .15, .05, .07, '#d9aa70', a);
  logPile(g, r, -.5, .62, level >= 2 ? 3 : 2, .82, .125, -.03);
  if (level < 3) {
    // sawbuck with a half-cut log and a bow saw
    for (const x of [-.34, .2]) for (const s of [-1, 1]) g.cyl([x, -.03, -.98 + s * .2], [x, .5, -.98 - s * .16], .026, P.woodmid, 5);
    log(g, [-.62, .42, -.98], [.5, .42, -.98], .1); g.box(-.07, .34, -.98, .012, .22, .26, P.metal2);
    g.cyl([-.07, .56, -1.12], [-.07, .6, -.84], .014, P.roof2, 5);
  } else {
    // the saw bench: a toothed blade, a carriage on rails and a log on its way through
    g.box(-.05, .02, -.98, 1.3, .3, .07, P.wood); g.box(-.05, .02, -1.24, 1.3, .3, .07, P.wood); g.box(-.05, .32, -.98, 1.42, .05, .1, P.woodlight); g.box(-.05, .32, -1.24, 1.42, .05, .1, P.woodlight);
    for (const k of range(14)) { const a = k / 14 * Math.PI * 2, b = a + .28; g.tri([.12, .42, -1.11], [.12 + Math.cos(a) * .3, .42 + Math.sin(a) * .3, -1.11], [.12 + Math.cos(b) * .245, .42 + Math.sin(b) * .245, -1.11], P.tin2); g.tri([.12, .42, -1.11], [.12 + Math.cos(b) * .245, .42 + Math.sin(b) * .245, -1.11], [.12 + Math.cos(a + .449) * .3, .42 + Math.sin(a + .449) * .3, -1.11], P.metal2); }
    g.cyl([.12, .42, -1.2], [.12, .42, -1.02], .035, P.metal, 6); log(g, [-.72, .47, -1.06], [.02, .47, -1.06], .095); log(g, [.24, .47, -1.06], [.58, .47, -1.06], .09);
  }
  if (level >= 2) {
    const hook = jibCrane(g, .82, -.05, 1.15, -.72, .42);
    log(g, [hook[0] - .36, hook[1] - .2, hook[2]], [hook[0] + .36, hook[1] - .2, hook[2]], .085);
    for (const s of [-1, 1]) g.cyl(hook, [hook[0] + s * .2, hook[1] - .12, hook[2]], .01, P.rope, 3);
  }
  if (level >= 3) { plankStack(g, r, .0, 0, 1.02, .72, .3, 5); lantern(g, -.98, -.35, -.03, .68); }
  g.cone(.02, -.04, -.55, .15, .09, '#e0bd8a', 8);
}
function quarryYard(g: Geo, level: number) {
  const r = new Rand(302);
  yardFloor(g, r, 1.12, 1.35, -.15, ['#b9b0a0', '#c6bcab', '#ada492']);
  // the face: benches cut back into the crag, higher with each level
  const benches = level >= 3 ? 4 : level + 1;
  for (const b of range(benches)) for (const i of range(5 - (b > 2 ? 2 : 0))) {
    if (b === benches - 1 && (i === 1 || i === 4)) continue; // blocks already taken
    const w = .44, x = -.88 + i * .445 + (b > 2 ? .2 : 0), h = .42;
    g.box(x, -.05 + b * h, -1.35 - b * .3 + r.uniform(-.03, .03), w * .97, h * .97, .62, r.choice(CUT_STONE));
    if (r.random() < .5) for (const k of range(3)) g.box(x - .12 + k * .12, .1 + b * h, -1.035 - b * .3, .016, .2, .02, '#a59b8a');
  }
  for (const [x, z, s] of [[-1, -1.75, .34], [1.05, -1.8, .38], [.98, -1.2, .22]] as const) art.lobe(g, r, [x, s * .5, z], [s, s * .9, s * .8], CRAG, .16);
  // ladder up to the first bench, picks and wedges
  if (benches > 1) { for (const s of [-1, 1]) g.cyl([.28 + s * .1, -.04, -.72], [.28 + s * .1, .92, -1.06], .016, P.woodlight, 5); for (const k of range(5)) g.cyl([.18, .12 + k * .16, -.78 - k * .057], [.38, .12 + k * .16, -.78 - k * .057], .012, P.woodmid, 4); }
  g.cyl([-.78, -.03, -.62], [-.62, .5, -.98], .018, P.woodlight, 5); g.cyl([-.82, .47, -.86], [-.44, .5, -1.02], .02, P.metal, 5, .008);
  cutBlock(g, r, -.62, -.04, .5, .36, .27, .3, .1); cutBlock(g, r, -.2, -.04, .62, .34, .27, .28, -.12); if (level >= 2) cutBlock(g, r, -.42, .23, .56, .34, .25, .28, .3);
  for (const k of range(9)) g.box(r.uniform(-.9, .9), -.045, r.uniform(-.6, .95), .07, .05, .06, r.choice(CUT_STONE), r.uniform(0, 3));
  if (level >= 2) {
    const hook = jibCrane(g, .82, -.3, 1.45, -.74, .62);
    cutBlock(g, r, hook[0], hook[1] - .42, hook[2], .32, .26, .28, .2); for (const s of [-1, 1]) g.cyl(hook, [hook[0] + s * .15, hook[1] - .17, hook[2]], .01, P.rope, 3);
  }
  if (level >= 3) {
    // a short tipping-cart track to the front of the yard
    for (const k of range(6)) g.box(.42, -.045, -.3 + k * .25, .46, .03, .08, P.wooddark);
    for (const s of [-1, 1]) g.box(.42 + s * .15, -.02, .32, .03, .035, 1.5, P.metal2);
    placed(g, .42, .02, .55, 0, () => {
      for (const x of [-.15, .15]) for (const z of [-.16, .16]) g.cyl([x - .02, .07, z], [x + .02, .07, z], .07, P.metal, 9);
      g.quad([-.17, .12, -.2], [.17, .12, -.2], [.25, .4, -.29], [-.25, .4, -.29], '#6d8f92'); g.quad([-.17, .12, .2], [.17, .12, .2], [.25, .4, .29], [-.25, .4, .29], '#7ba0a2');
      for (const s of [-1, 1]) g.quad([s * .17, .12, -.2], [s * .17, .12, .2], [s * .25, .4, .29], [s * .25, .4, -.29], s > 0 ? '#648588' : '#86a9aa');
      g.box(0, .11, 0, .34, .02, .4, P.metal); for (const [x, z] of [[-.09, -.1], [.1, .02], [-.04, .14]] as const) cutBlock(g, r, x, .3, z, .17, .16, .16, r.uniform(0, 1));
    });
    lantern(g, -.98, .1, -.03, .68);
  }
}
function sandYard(g: Geo, level: number) {
  const r = new Rand(303);
  // the pit: damp sand behind a shoring of boards and stakes
  const n = 14, ring = (q: number, y: number) => range(n).map(i => [-.2 + Math.cos(i / n * 6.283) * q * .82, y, -.12 + Math.sin(i / n * 6.283) * q * .62] as V3);
  const rows = [ring(1.2, -.02), ring(1.06, .11), ring(.93, .1), ring(.6, .02), ring(.28, .005)];
  for (const k of range(4)) for (const i of range(n)) { const j = (i + 1) % n; g.quad(rows[k][i], rows[k + 1][i], rows[k + 1][j], rows[k][j], r.choice(k < 2 ? SAND : PIT)); }
  g.poly([...rows[4]].reverse(), PIT[1]);
  for (const i of range(n)) if (i > 6 || i < 1) { const p = ring(.98, .02)[i]; g.box(p[0], 0, p[2], .05, .3, .05, P.wood); const q = ring(.98, .02)[(i + 1) % n]; if (i !== 0) for (const y of [.12, .2]) g.cyl([p[0], y, p[2]], [q[0], y, q[2]], .022, r.choice(PLANKS), 4); }
  const mound = (x: number, z: number, s: number) => { const m = 9, base = range(m).map(i => [x + Math.cos(i / m * 6.283) * s * r.uniform(.9, 1.1), -.02, z + Math.sin(i / m * 6.283) * s * r.uniform(.9, 1.1)] as V3), mid = base.map(p => [x + (p[0] - x) * .5, s * .52, z + (p[2] - z) * .5] as V3); for (const i of range(m)) { const j = (i + 1) % m; g.quad(base[i], mid[i], mid[j], base[j], r.choice(SAND)); g.tri(mid[i], [x, s * .84, z], mid[j], r.choice(SAND)); } };
  mound(.82, .52, .3 + level * .035); if (level >= 2) mound(-.85, .78, .3);
  // sieve leaning on its prop, shovel, bucket
  placed(g, .28, 0, .72, .25, () => {
    const lo = .06, hi = .6; for (const x of [-.24, .24]) g.cyl([x, lo, .16], [x, hi, -.14], .022, P.woodmid, 5);
    for (const t of [0, 1]) g.cyl([-.24, lo + (hi - lo) * t, .16 - .3 * t], [.24, lo + (hi - lo) * t, .16 - .3 * t], .02, P.woodmid, 5);
    for (const i of range(6)) { const x = -.2 + i * .08; g.cyl([x, lo, .16], [x, hi, -.14], .005, P.metal2, 3); } for (const i of range(7)) { const t = (i + .5) / 7; g.cyl([-.24, lo + (hi - lo) * t, .16 - .3 * t], [.24, lo + (hi - lo) * t, .16 - .3 * t], .005, P.metal2, 3); }
    for (const x of [-.18, .18]) g.cyl([x, .5, -.08], [x, 0, -.36], .015, P.wood, 4);
  });
  g.cyl([.95, .3, .5], [1.06, .82, .44], .017, P.woodlight, 5); g.box(.93, .2, .51, .13, .17, .02, P.metal2, .3); g.cyl([1.0, .82, .44], [1.12, .82, .44], .014, P.woodlight, 4);
  g.lathe(-.35, .0, .84, [[.07, 0], [.095, .15], [.085, .15], [.06, .03], [0, .03]], P.tin2, 9);
  if (level >= 2) {
    // a treadwheel lifts buckets out of the pit onto a chute
    const wx = -.35, wz = -.62; for (const s of [-1, 1]) { for (const e of [-1, 1]) g.cyl([wx + e * .36, -.02, wz + s * .17], [wx, .74, wz + s * .17], .028, P.wood, 5); for (const k of range(10)) { const a = k * .6283, b = a + .6283, q = .42; g.cyl([wx + Math.cos(a) * q, .72 + Math.sin(a) * q, wz + s * .11], [wx + Math.cos(b) * q, .72 + Math.sin(b) * q, wz + s * .11], .022, P.woodmid, 5); if (k % 2) g.cyl([wx, .72, wz + s * .11], [wx + Math.cos(a) * q, .72 + Math.sin(a) * q, wz + s * .11], .014, P.woodlight, 4); } }
    g.cyl([wx, .72, wz - .24], [wx, .72, wz + .24], .035, P.metal, 7);
    for (const k of range(10)) { const a = (k + .5) * .6283; placed(g, wx + Math.cos(a) * .41, .72 + Math.sin(a) * .41, wz, 0, () => g.box(0, -.05, 0, .1, .1, .2, k % 2 ? P.tin2 : P.tin)); }
    g.quad([wx + .3, .98, wz - .1], [wx + .3, .98, wz + .1], [.62, .5, .1], [.62, .5, -.1], P.woodlight); for (const s of [-1, 1]) g.quad([wx + .3, .98, wz + s * .1], [.62, .5, s * .1], [.62, .58, s * .1], [wx + .3, 1.06, wz + s * .1], P.woodmid);
    g.cyl([.5, 0, 0], [.5, .54, 0], .025, P.wood, 5); mound(.74, .02, .22);
  }
  if (level >= 3) {
    // the drying shed, its sand on trays and in tied sacks
    placed(g, 1.72, 0, .06, -.12, () => { openShed(g, r, 0, -.2, 1.05, .85, .78, .36, TILES.clay); for (const k of range(2)) { g.box(0, .2 + k * .24, -.24, .78, .03, .46, P.woodlight); g.box(0, .23 + k * .24, -.24, .7, .035, .4, SAND[k]); } for (const [x, z] of [[-.3, .34], [-.06, .42], [.2, .36]] as const) sack(g, r, x, 0, z, .8); sack(g, r, -.16, .22, .38, .75); });
    lantern(g, -1.02, .3, 0, .68);
  }
}
/** The jetty runs out along +z beside the boat's berth; every level of the port has it. */
export function beachJetty(g: Geo, level: number) {
  const r = new Rand(311), y = .42;
  placed(g, 0, 0, 0, JETTY_TURN, () => {
    plankDeck(g, r, -.46, .46, 1.0, 4.25, y);
    for (const z of [1.5, 2.5, 3.4, 4.1]) for (const s of [-1, 1]) g.cyl([s * .36, z > 2.6 ? -.85 : -.1, z > 2.6 ? z - .9 : z], [s * .36, y - .1, z], .05, P.wooddark, 6);
    for (const [i, t] of [.1, .24].entries()) g.box(0, t - .06, .72 + i * .17, .84, .06, .19, PLANKS[i]);
    for (const [x, z] of [[-.4, 1.9], [-.4, 3.95], [.4, 4.15]] as const) mooringPost(g, x, z, y, .3);
    for (const z of [2.35, 3.2]) g.cyl([-.49, .2, z], [-.49, .34, z], .055, P.rope, 7);
    lantern(g, .34, 3.0, y, .68);
    crate(g, .22, y, 2.0, .26, .3); if (level >= 2) { crate(g, .26, y, 1.62, .3, -.1); crate(g, .24, y + .3, 1.68, .22, .4); }
  });
}
function portYard(g: Geo, level: number) {
  const r = new Rand(304);
  placed(g, 0, 0, 0, JETTY_TURN, () => {
    plankDeck(g, r, -1.05, 1.05, -.95, .95, .14);
    for (const x of [-.98, .98]) for (const z of [-.88, .88]) g.cyl([x, -.12, z], [x, .3, z], .06, P.wooddark, 6);
    if (level < 2) {
      // a harbour hut under striped canvas
      for (const x of [-.72, .72]) for (const z of [-.8, -.02]) g.cyl([x, .12, z], [x, z < -.5 ? 1.1 : .92, z], .035, P.wood, 6);
      for (const i of range(8)) { const x0 = -.86 + i * .215, c = i % 2 ? P.walls2 : '#7ba7a4'; g.quad([x0, 1.13, -.9], [x0 + .215, 1.13, -.9], [x0 + .215, .9, .12], [x0, .9, .12], c); g.tri([x0, .9, .12], [x0 + .215, .9, .12], [x0 + .107, .78, .14], c); }
      g.box(-.1, .14, -.5, 1.0, .36, .34, P.woodmid); g.box(-.1, .5, -.5, 1.1, .045, .44, P.woodlight); g.lathe(.1, .55, -.5, [[.05, 0], [.06, .1], [.05, .11], [0, .02]], P.tin2, 8);
    } else {
      // the harbour office: board walls, a lit window, a tiled roof, and a crane on the quay
      g.box(-.38, .14, -.42, 1.12, .82, .86, P.walls); for (const x of [-.94, .18]) for (const z of [-.85, .01]) g.box(x, .12, z, .09, .9, .09, P.wood); for (const y of [.14, .92]) g.box(-.38, y, .015, 1.2, .07, .06, P.wood);
      g.box(-.62, .16, .02, .28, .56, .04, P.wooddark); g.ell(-.53, .43, .05, .018, .018, .018, P.gold, 5, 3); g.box(-.1, .42, .02, .32, .28, .03, P.window); g.box(-.1, .54, .035, .34, .025, .03, P.wood); g.box(-.1, .42, .035, .025, .28, .03, P.wood); g.box(-.1, .37, .05, .4, .035, .08, P.woodlight);
      gableRoof(g, r, -.38, .98, -.42, 1.42, 1.2, .44, TILES.teal); g.box(-.75, 1.1, -.62, .17, .5, .17, P.roof3); g.box(-.75, 1.58, -.62, .23, .06, .23, P.stone);
      placed(g, .74, .1, -.3, -Math.PI / 2 + .35, () => jibCrane(g, 0, 0, 1.3, .8, .52));
      crate(g, .64, .14, .5, .32, .15); crate(g, .3, .14, .6, .26, -.2); crate(g, .62, .46, .5, .24, .5);
    }
    barrel(g, -.72, .14, .62, .52); if (level >= 2) barrel(g, -.36, .14, .66, .45);
    lantern(g, .9, .78, .14, .68);
    // nets drying on a rail
    g.cyl([-1.0, .1, .1], [-1.0, .72, .1], .025, P.wood, 5); g.cyl([-1.0, .1, .74], [-1.0, .72, .74], .025, P.wood, 5); g.cyl([-1.0, .7, .06], [-1.0, .7, .78], .018, P.woodlight, 4);
    for (const i of range(7)) g.cyl([-1.0, .7, .12 + i * .1], [-1.02, .3 + .05 * Math.sin(i), .16 + i * .09], .006, P.rope, 3); for (const k of range(3)) g.cyl([-1.01, .6 - k * .12, .12], [-1.01, .58 - k * .12, .74], .006, P.rope, 3);
  });
  beachJetty(g, level);
}
export type BeachYard = 'logging' | 'quarry' | 'sand' | 'port';
export function beachYard(id: BeachYard, level: number) {
  const g = new Geo();
  if (id === 'logging') loggingYard(g, level); else if (id === 'quarry') quarryYard(g, level); else if (id === 'sand') sandYard(g, level);
  else if (level >= 3) beachJetty(g, 3); else portYard(g, level);
  return g;
}
