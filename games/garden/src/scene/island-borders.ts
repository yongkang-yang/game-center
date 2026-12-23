// What makes a working island read as a garden: planted borders in single-colour runs along its rim, split-rail
// fences, clipped hedges between yards and sunflowers. Shared by the farm and the workshop island.
import { Geo, P, Rand, range, type V3 } from './artisan';
import { plant, type BorderGroup } from './garden-islet';
import { ivyLeaf, mixHex } from './island-mesh';
import { flowerClump, FOLIAGE, leafyBush, plantingSeason } from './planting';
import { stoneGroup } from './pond-parts';

type Kind = BorderGroup['kind'];
const RUNS: { back: [Kind, string]; mid: [Kind, string]; front: string }[] = [
  { back: ['spires', '#8fa4f0'], mid: ['roses', '#fff6ec'], front: '#ffcf4d' },
  { back: ['spires', '#a886e6'], mid: ['hydrangea', '#ee93b8'], front: '#fff6ec' },
  { back: ['hydrangea', '#b592e0'], mid: ['roses', '#f4869f'], front: '#ffcf4d' },
  { back: ['spires', '#8fa4f0'], mid: ['hydrangea', '#b592e0'], front: '#fff6ec' },
];
/**
 * Borders along the rim. Each run keeps to one planting of tall spires, a shrub and low daisies, then the lawn comes
 * through to the edge again with a stone or two. `free(x, z, radius)` says where there is room.
 */
export function rimBorder(g: Geo, outline: (a: number) => number, free: (x: number, z: number, radius: number) => boolean, seed: number, o: { inset?: number; scale?: number; from?: number; to?: number } = {}) {
  const r = new Rand(seed), { inset = .5, scale: s = .82, from = 0, to = Math.PI * 2 } = o;
  const step = .56 * s / .82, at = (a: number, q: number) => { const d = outline(a) - q; return { x: Math.cos(a) * d, z: Math.sin(a) * d }; };
  let run = seed % RUNS.length, k = 0, length = 4;
  for (let a = from; a < to; a += step / (outline(a) - inset)) {
    const { back, mid, front } = RUNS[run % RUNS.length], i = k++ % (length + 2), p = at(a, inset);
    if (i >= length) {
      if (i === length && free(p.x, p.z, .2)) stoneGroup(g, r, p.x, .07, p.z, r.uniform(.12, .2));
      if (i === length + 1) { run++; length = 3 + Math.floor(r.random() * 3); k = 0; }
      continue;
    }
    if (!free(p.x, p.z, .3 * s)) continue;
    const [kind, color] = i % 3 === 1 ? mid : back;
    plant(g, r, { ...p, s: s * r.uniform(.9, 1.06), kind, color });
    const f = at(a + .3 * step / outline(a), inset + .42 * s);
    if (i % 2 === 0 && free(f.x, f.z, .2)) plant(g, r, { ...f, s: s * .72, kind: 'daisies', color: front });
  }
}

/** A split-rail fence through the points. */
export function railFence(g: Geo, r: Rand, points: readonly (readonly [number, number])[], h = .42) {
  const post = (x: number, z: number) => { const lean = r.uniform(-.015, .015); g.cyl([x, 0, z], [x + lean, h, z], .038, P.wood, 6, .032); g.cone(x + lean, h, z, .034, .035, P.woodlight, 6); };
  points.forEach(([x, z], i) => {
    post(x, z); if (!i) return;
    const [px, pz] = points[i - 1];
    for (const y of [.42, .8]) g.cyl([px, h * y + r.uniform(-.015, .015), pz], [x, h * y + r.uniform(-.015, .015), z], .022, r.choice([P.woodmid, P.woodlight, '#b98a58']), 5);
  });
}
/** Points along the rim for a fence, from angle to angle. */
export const rimLine = (outline: (a: number) => number, inset: number, from: number, to: number, step = .72) =>
  range(Math.max(2, Math.round(Math.abs(to - from) * (outline((from + to) / 2) - inset) / step) + 1)).map((k, _, all): [number, number] => { const a = from + (to - from) * k / (all.length - 1), d = outline(a) - inset; return [Math.cos(a) * d, Math.sin(a) * d]; });

/** A low clipped hedge between two points, with a coat of leaves. */
export function hedge(g: Geo, r: Rand, a: readonly [number, number], b: readonly [number, number], h = .3, w = .24) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx), tones = FOLIAGE[plantingSeason()], ux = dx / len, uz = dz / len;
  g.box((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, len, h, w, mixHex(tones[2], '#1f3a22', .15), yaw);
  for (const _ of range(Math.round(len * 95))) {
    const t = r.uniform(-.02, 1.02) * len, face = r.random(), top = face < .45, side = face < .725 ? 1 : -1, q = top ? r.uniform(-.5, .5) * w : side * w * .5;
    const out: V3 = top ? [0, 1, 0] : [-uz * side, .25, ux * side], turn = r.uniform(0, 6.283);
    ivyLeaf(g, [a[0] + ux * t - uz * q, top ? h : r.uniform(.03, h), a[1] + uz * t + ux * q], top ? [Math.cos(turn), .15, Math.sin(turn)] : [ux * Math.cos(turn), -.6, uz * Math.cos(turn)], out, r.uniform(.07, .11), r.choice(tones), r.choice(tones));
  }
}

/** A sunflower with broad leaves, facing `yaw`. */
export function sunflower(g: Geo, r: Rand, x: number, z: number, h: number, yaw: number) {
  // knee-high seedlings in spring, in flower in summer, bowed and heavy with seed in autumn, dry stalks in winter
  const season = plantingSeason(), dry = season === 'winter', bow = season === 'autumn' || dry; if (season === 'spring') h *= .45; if (dry) h *= .8;
  const tones = FOLIAGE[season], stem = dry ? '#a5854f' : season === 'autumn' ? '#8f9142' : '#6f9a46', lean = bow ? .12 : .05, top: V3 = [x + Math.sin(yaw) * lean, h, z + Math.cos(yaw) * lean];
  g.cyl([x, 0, z], top, .017, stem, 5, .013);
  for (const k of range(dry ? 3 : 5)) { const a = k * 2.4 + yaw, y = h * (.2 + k * .14); ivyLeaf(g, [x, y, z], [Math.cos(a), dry ? -.9 : .12, Math.sin(a)], [0, 1, 0], (dry ? .14 : .2) - k * .018, dry ? '#9c7646' : tones[k % 3], dry ? '#86643c' : tones[1]); }
  if (season === 'spring') { g.ell(top[0], top[1] + .01, top[2], .035, .04, .035, '#8dbb4e', 6, 4); return; }
  // the head, tipped a little to the ground
  const up = bow ? -.62 : .3, flat = Math.sqrt(1 - up * up), n: V3 = [Math.sin(yaw) * flat, up, Math.cos(yaw) * flat], u: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], v: V3 = [-Math.sin(yaw) * up, flat, -Math.cos(yaw) * up];
  const p = (a: number, q: number, d: number): V3 => [0, 1, 2].map(i => top[i] + (u[i] * Math.cos(a) + v[i] * Math.sin(a)) * q + n[i] * d) as V3;
  if (!dry) for (const ring of range(bow ? 1 : 2)) for (const k of range(11)) { const a = (k + ring * .5) / 11 * 6.283, w = .24; g.quad(p(a, .055, .02), p(a - w, .11, .035 - ring * .01), p(a, .165 - ring * .015, .015 + ring * .02), p(a + w, .11, .035 - ring * .01), ring ? '#ffd23f' : '#f2ae2c'); g.tri(p(a + w, .11, .02), p(a, .165, .005), p(a - w, .11, .02), '#d9962a'); }
  for (const k of range(9)) { const a = k / 9 * 6.283, b = (k + 1) / 9 * 6.283; g.quad(p(a, .072, .03), p(b, .072, .03), p(b, .035, .055), p(a, .035, .055), '#7a4a26'); g.tri(p(a, .035, .055), p(b, .035, .055), p(0, 0, .05), '#5a3620'); }
}

/** Shrubs and flowers at the foot of a wall. */
export function footing(g: Geo, r: Rand, x: number, z: number, s = 1, color = '#fff6ec') {
  leafyBush(g, r, [x, .13 * s, z], [.2 * s, .17 * s, .18 * s], undefined, [color], .9);
  for (const k of range(3)) { const a = r.uniform(0, 6.283) + k * 2.1; flowerClump(g, r, x + Math.cos(a) * .25 * s, z + Math.sin(a) * .23 * s, 0, .75 * s, color, 'daisy'); }
}
