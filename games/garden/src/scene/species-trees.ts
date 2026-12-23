// The trees two players plant, and the cherry trees of the scenery. Every kind has its own skeleton, its own way of
// carrying foliage and its own leaf: cherry in soft clumped drifts of blossom on a bent dark trunk, maple in flat tiers of
// five-pointed leaves, orange as one dense glossy crown with fruit.
import { Geo, P, Rand, type V3 } from './artisan';
import { grassTuft, ivyLeaf, mixHex, starFlower } from './island-mesh';
import { blossomPuffs, LEAFY, leafRamp, lobe, type Lobe, type Ramp, type Season } from './scenery';
import { add, cross, limb, spray, unit } from './wood';
import type { TreeKind } from '../sim';

const TAU = Math.PI * 2;
const polar = (a: number, d: number, y: number): V3 => [Math.cos(a) * d, y, Math.sin(a) * d];

/** Bark from shaded to sunlit. */
const BARK: Record<TreeKind, readonly [string, string, string]> = {
  sakura: ['#6a463e', '#7a5449', '#8a6255'], maple: ['#6a452f', '#7f5539', '#946746'], orange: ['#7b5738', '#916a45', '#a67d54'],
};

/** The same wood in its bare months, paler so that the open crown stays light against the garden. */
const REST: typeof BARK = { ...BARK, sakura: ['#806358', '#96786a', '#ab8d7d'], maple: ['#7a6048', '#92765a', '#a98d6e'] };

/** Calls `leaf` for evenly spread points on the outside of a crown; points buried in a neighbouring lobe are skipped. */
function overCrown(r: Rand, lobes: readonly Lobe[], gap: number, leaf: (at: V3, out: V3, lit: number, of: number) => void) {
  lobes.forEach((l, of) => {
    const [a, b, c] = l.rad, p = 1.6, area = 4 * Math.PI * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p), n = Math.round(area / (gap * gap)), turn = r.uniform(0, TAU);
    for (let i = 0; i < n; i++) {
      const y = 1 - 1.86 * (i + .5) / n, t = turn + i * 2.399963 + r.uniform(-.12, .12), q = Math.sqrt(Math.max(0, 1 - y * y)), d: V3 = [q * Math.cos(t), y, q * Math.sin(t)];
      const at: V3 = [l.c[0] + d[0] * a, l.c[1] + d[1] * b * (y < 0 ? .84 : 1), l.c[2] + d[2] * c];
      if (lobes.some(o => o !== l && ((at[0] - o.c[0]) / o.rad[0]) ** 2 + ((at[1] - o.c[1]) / o.rad[1]) ** 2 + ((at[2] - o.c[2]) / o.rad[2]) ** 2 < .86)) continue;
      leaf(at, unit([d[0] / a, d[1] / b, d[2] / c]), Math.max(0, Math.min(4, Math.round(y * 1.5 + 2.3 + r.uniform(-.45, .45)))), of);
    }
  });
}

/** A maple leaf lying on the crown: three long points and two short ones. */
function mapleLeaf(g: Geo, at: V3, dir: V3, out: V3, size: number, color: string, shade: string) {
  const s = unit(cross(dir, out)), p = (deg: number, q: number, lift: number): V3 => {
    const a = deg * Math.PI / 180, u = Math.cos(a) * q * size, v = Math.sin(a) * q * size;
    return add(add(add(at, dir, u), s, v), out, lift * size);
  };
  const base = p(0, 0, 0), heart = p(0, .34, .16), tips: [number, number][] = [[-112, .55], [-54, .92], [0, 1.16], [54, .92], [112, .55]], notch = [-150, -80, -26, 26, 80, 150];
  tips.forEach(([deg, q], k) => {
    const l = k ? p(notch[k], .42, .1) : base, m = k < 4 ? p(notch[k + 1], .42, .1) : base, tip = p(deg, q, -.04);
    const near = mixHex(color, shade, k % 2 ? .45 : 0), far = mixHex(color, shade, k % 2 ? 0 : .45);
    g.soft(l, tip, heart, near, out); g.soft(heart, tip, m, far, out);
  });
}

interface Shape { trunk: V3[]; r0: number; r1: number; limbs: { pts: V3[]; r: number }[]; crown: Lobe[] }
const flat = (at: V3, w: number, h: number, d = w): Lobe => ({ c: at, rad: [w, h, d] });

/** Skeletons in metres for a grown tree (2.6 tall) or a young one (about 1.55 tall). */
function shape(kind: TreeKind, r: Rand, young: boolean): Shape {
  const u = (a: number, b: number) => r.uniform(a, b), turn = u(0, TAU), limbs: Shape['limbs'] = [], crown: Lobe[] = [];
  if (kind === 'sakura') {
    const k = young ? .6 : 1, bend = u(.8, 1.15) * (young ? .55 : 1);
    const lean = (y: number, q: number): V3 => polar(turn, q * bend, y);
    const trunk = [lean(0, 0), lean(.36 * k, -.13), lean(.74 * k, .09), lean(1.06 * k, .0)], fork = trunk[2], top = trunk[3], n = young ? 3 : 5;
    for (let i = 0; i < n; i++) {
      // long arms that rise and then level out, carrying small clouds of blossom and one drooping past the tip
      const a = turn + .5 + i / n * TAU + u(-.18, .18), high = i % 2, d = (high ? u(.7, .8) : u(.8, .9)) * k, y = (high ? u(1.72, 1.84) : u(1.38, 1.5)) * k;
      const from = high ? top : fork, tip = polar(a, d, y);
      limbs.push({ pts: [from, polar(a, d * .45, y - .22 * k), tip], r: (young ? .032 : .075) });
      // several small clouds along each arm, so gaps and branches show between them
      const w = u(.33, .38) * (young ? .68 : 1), side = i % 2 ? 1 : -1;
      crown.push(flat(add(tip, [0, .05 * k, 0]), w, w * .68));
      const twin = polar(a + side * (young ? .62 : .42), d * .74, y + u(.12, .2) * k), tw = u(.27, .32) * (young ? .68 : 1);
      limbs.push({ pts: [polar(a, d * .45, y - .22 * k), polar(a + side * .25, d * .62, y - .06 * k), twin], r: young ? .018 : .034 });
      crown.push(flat(twin, tw, tw * .7));
      if (!young) {
        const b = a - side * u(.2, .4), low = polar(b, d + u(.24, .32), y - u(.16, .24)), lw = u(.23, .28);
        limbs.push({ pts: [polar(a, d * .7, y - .08), polar(b, d + .1, y - .03), low], r: .028 }); crown.push(flat(low, lw, lw * .68));
        const up = polar(a + .6, .5, y + (high ? .26 : .46)), uw = u(.31, .36); crown.push(flat(up, uw, uw * .68));
      }
    }
    const head: V3 = [0, (young ? 1.36 : 2.27), 0];
    limbs.push({ pts: [top, add(top, [.05 * k, .5 * k, -.04 * k]), head], r: young ? .035 : .07 });
    crown.push(flat(head, young ? .25 : .34, young ? .17 : .24));
    for (let i = 0; i < (young ? 1 : 3); i++) { const w = u(.28, .33) * (young ? .68 : 1); crown.push(flat(polar(turn + i * TAU / 3 + u(-.2, .2), .32 * k, u(2.02, 2.12) * k), w, w * .7)); }
    return { trunk, r0: young ? .06 : .15, r1: young ? .04 : .1, limbs, crown };
  }
  if (kind === 'maple') {
    const k = young ? .6 : 1, trunk: V3[] = [[0, 0, 0], polar(turn, .05 * k, .3 * k), polar(turn + 2, .04 * k, .64 * k)], fork = trunk[2], tiers: [number, number, number, number, number][] = young
      ? [[3, .42, .86, .31, .12], [3, .36, 1.14, .32, .13], [2, .12, 1.36, .3, .14]]
      : [[4, .84, 1.2, .46, .17], [6, .86, 1.62, .48, .19], [4, .62, 2.0, .52, .21], [2, .22, 2.32, .48, .22]];
    tiers.forEach(([n, d, y, w, h], t) => {
      for (let i = 0; i < n; i++) {
        const a = turn + t * .7 + i / n * TAU + u(-.2, .2), at = polar(a, d * u(.86, 1.1), y + u(-.12, .12) * k), q = u(.92, 1.1);
        const from: V3 = [fork[0] + Math.cos(a) * .03, fork[1] + Math.max(0, t - 1) * .28 * k, fork[2] + Math.sin(a) * .03];
        limbs.push({ pts: [from, polar(a, d * .42, fork[1] + (y - fork[1]) * .62), add(at, [0, -h * .5, 0])], r: (young ? .026 : .066) * (t === 0 ? .85 : 1) });
        crown.push(flat(at, w * q, h, w * q * .92));
      }
    });
    if (!young) limbs.push({ pts: [fork, [.04, 1.3, .02], [0, 2.2, 0]], r: .09 });
    return { trunk, r0: young ? .055 : .17, r1: young ? .042 : .125, limbs, crown };
  }
  const k = young ? .6 : 1, trunk: V3[] = [[0, 0, 0], polar(turn, .03 * k, .45 * k), [0, 1 * k, 0]];
  const rings: [number, number, number, number][] = young ? [[4, .25, .86, .28], [2, .1, 1.18, .32]] : [[6, .62, 1.2, .46], [5, .6, 1.72, .48], [2, .2, 2.06, .5]];
  rings.forEach(([n, d, y, w], t) => {
    for (let i = 0; i < n; i++) {
      const a = turn + t * .5 + i / n * TAU, q = u(.92, 1.08), at = polar(a, d * u(.94, 1.06), y + u(-.05, .05) * k);
      crown.push(flat(at, w * q, w * q * .88));
      if (!t) limbs.push({ pts: [[0, .78 * k, 0], polar(a, d * .5, y - .28 * k), at], r: young ? .024 : .055 });
    }
  });
  return { trunk, r0: young ? .05 : .13, r1: young ? .036 : .09, limbs, crown };
}

/** Shades of blossom around `base`: soft rose underneath, pale pink in the sun. */
const blossomRamp = (base: string): Ramp => [mixHex(base, '#cc5c8a', .52), mixHex(base, '#dd789f', .36), mixHex(base, '#ea94b4', .15), mixHex(base, '#fff3f6', .22), mixHex(base, '#fff8fa', .46)];

/**
 * A cherry crown at rest: fine twigs ending in clusters of pointed buds, no blossom. The buds are tight and russet in
 * December and swell to rose by the end of February; a few copper leaves hold on until then.
 */
function budding(g: Geo, r: Rand, crown: readonly Lobe[], leaf: number, progress: number) {
  const swell = .7 * progress ** 1.6, bud = mixHex('#b0685f', '#ea86a8', swell), w = (.014 + .009 * swell) * leaf, long = (.03 + .012 * swell) * leaf;
  for (const l of crown) {
    const from = add(l.c, [-l.c[0] * .12, -l.rad[1] * .8, -l.c[2] * .12]), way: V3 = unit(add(l.c, [0, -.15, 0], 1));
    spray(g, r, from, unit([way[0] * .8, .75, way[2] * .8]), (l.rad[0] + l.rad[1]) * .56, .024 * leaf, REST.sakura, r.random() < .55 ? 1 : 2, (at, out) => {
      for (let k = 0; k < (crown.length > 12 ? 2 : 1); k++) {
        const d = unit(add(out, [r.uniform(-.7, .7), .35, r.uniform(-.7, .7)])), mid = add(at, d, long * .4), tip = add(at, d, long * 1.5), u = unit([d[2] + .01, 0, -d[0]]), v = cross(d, u), tone = k ? bud : mixHex(bud, '#ffd9e4', .3);
        const ring = [0, 1, 2].map(i => add(add(mid, u, Math.cos(i * TAU / 3) * w), v, Math.sin(i * TAU / 3) * w));
        ring.forEach((p, i) => { const q = ring[(i + 1) % 3]; g.tri(p, q, tip, tone); g.tri(q, p, at, mixHex(tone, '#6a3a34', .4)); });
      }
      if (r.random() < .16 * (1 - progress)) { const a = r.uniform(0, TAU), c = r.choice(CHERRY_LEAVES.winter); ivyLeaf(g, at, unit([Math.cos(a), -.9, Math.sin(a)]), unit(add(out, [0, .4, 0])), .11 * leaf, c, mixHex(c, '#7a5232', .3)); }
    }, 4);
  }
}
/** The pale bands that ring a cherry's bark, its mark when nothing is in leaf; `line` is the trunk, `rad` its radius along it. */
function barkBands(g: Geo, r: Rand, line: readonly V3[], rad: (t: number) => number) {
  for (let i = 4; i < line.length - 1; i++) {
    const t = i / (line.length - 1), dir = unit(add(line[i + 1], line[i], -1)), at = add(line[i], dir, r.uniform(0, .03));
    limb(g, r, [at, add(at, dir, .008), add(at, dir, .016)], rad(t) * 1.045, rad(t) * 1.045, ['#a57a68', '#b38a76', '#c09a86'], 12, 0, 1);
  }
}
/** A winter coat for a cared-for tree: straw matting round the trunk, bound with rope and one rose cord. */
function strawCoat(g: Geo, r: Rand, line: readonly V3[], rad: (t: number) => number) {
  const n = line.length - 1, from = Math.round(n * .26), to = Math.round(n * .72), wrap = line.slice(from, to + 1), at = (i: number) => rad((from + i) / n);
  limb(g, r, wrap, at(0) * 1.32, at(wrap.length - 1) * 1.26, ['#b8975a', '#cdac6a', '#dcc080'], 11, 0, 1);
  // loose straw ends at the hem and the collar
  for (const [i, down] of [[0, -1], [wrap.length - 1, 1]] as const) for (let k = 0; k < 14; k++) { const a = k / 14 * TAU + r.uniform(-.1, .1), q = at(i) * 1.2, p = add(wrap[i], [Math.cos(a) * q, 0, Math.sin(a) * q]); g.cyl(p, add(p, [Math.cos(a) * .03, down * r.uniform(.03, .07), Math.sin(a) * .03]), .012, k % 2 ? '#dcc080' : '#c7a663', 3, .004); }
  [.12, .5, .88].forEach((t, k) => {
    const i = t * (wrap.length - 1), a = wrap[Math.floor(i)], b = wrap[Math.ceil(i)], p = add(a, add(b, a, -1), i % 1), dir = unit(add(b, a, -1)), q = at(i) * 1.33;
    limb(g, r, [p, add(p, dir, .014), add(p, dir, .028)], q, q, k === 1 ? ['#c05a72', '#d9708a', '#e58aa0'] : ['#7d5c3a', '#8f6c46', '#a07c54'], 11, 0, 1);
    if (k !== 1) return;
    const face = add(p, [0, .014, q]); g.ell(face[0], face[1], face[2] + .01, .022, .02, .016, '#e58aa0', 6, 4);
    for (const side of [-1, 1]) { g.ell(face[0] + side * .042, face[1] + .012, face[2] + .006, .034, .02, .01, '#d9708a', 7, 4); g.cyl(face, add(face, [side * .03, -.1, .012]), .008, '#d9708a', 4, .011); }
  });
}
/** The last russet leaves of a maple, hanging from their twigs. */
const lastLeaves = (g: Geo, r: Rand, leaves: readonly string[], leaf: number, share: number) => (at: V3, out: V3) => {
  if (r.random() > share) return;
  const a = r.uniform(0, TAU), c = r.choice(leaves);
  mapleLeaf(g, at, unit([Math.cos(a), -.8, Math.sin(a)]), unit(add(out, [0, .5, 0])), .14 * leaf, c, mixHex(c, '#7a5232', .3));
};
/** A maple without its foliage shows its wood: a bending trunk with boughs that part from it one above the other. */
function bareMaple(g: Geo, r: Rand, leaves: readonly string[], young: boolean, leaf: number) {
  const k = young ? .6 : 1, turn = r.uniform(0, TAU), bark = REST.maple, trunk: V3[] = [[0, 0, 0], polar(turn, .06 * k, .36 * k), polar(turn + 2, .05 * k, .74 * k), polar(turn + 3.4, .1 * k, 1.1 * k), polar(turn + 5, .07 * k, 1.46 * k)];
  const tip = lastLeaves(g, r, leaves, leaf * (young ? .8 : 1), young ? .5 : .32);
  limb(g, r, trunk, .16 * k, .06 * k, bark, young ? 7 : 11, 1, 4);
  for (const [a, from, up, len, thick] of [[.3, 2, .5, .92, .068], [2.5, 2, .62, .86, .062], [4.5, 3, .55, .84, .058], [1.4, 3, .72, .78, .052], [3.5, 4, .7, .7, .046], [5.6, 4, .75, .68, .044]]) {
    const b = turn + a + r.uniform(-.2, .2), h = Math.cos(up);
    spray(g, r, trunk[from], [Math.cos(b) * h, Math.sin(up), Math.sin(b) * h], len * k, thick * k, bark, young ? 1 : 2, tip, 5);
  }
  spray(g, r, trunk[4], unit([.15, 1, -.1]), .56 * k, .055 * k, bark, young ? 1 : 2, tip, 5);
}

/** Foliage of one kind over a set of lobes. `leaf` scales the leaves, so a young tree does not carry tiny ones. */
function foliage(g: Geo, r: Rand, kind: TreeKind, crown: readonly Lobe[], leaves: readonly string[], season: Season, leaf: number, progress = .5) {
  if (season === 'winter' && kind === 'sakura') { budding(g, r, crown, leaf, progress); return; }
  if (season === 'winter' && kind === 'maple') { for (const l of crown) spray(g, r, add(l.c, [0, -l.rad[1], 0]), unit([l.c[0], l.rad[1] * 2, l.c[2]]), (l.rad[0] + l.rad[1]) * .5, .024 * leaf, REST.maple, 1, lastLeaves(g, r, leaves, leaf, .5), 4); return; }
  const start = Math.floor(r.random() * leaves.length), inFlower = kind === 'sakura' && season === 'spring';
  // each drift keeps one colour; neighbours differ, so an autumn maple turns branch by branch
  const ramps = crown.map((_, i) => { const base = leaves[(start + i * (kind === 'maple' ? 1 : 2) + (i >> 2)) % leaves.length]; return inFlower ? blossomRamp(base) : leafRamp(base); });
  crown.forEach((l, i) => {
    if (inFlower) return;
    const c = ramps[i], core: Ramp = [mixHex(c[0], '#2a2a18', .25), c[0], c[0], c[1], c[1]];
    lobe(g, r, l.c, [l.rad[0] * .92, l.rad[1] * .88, l.rad[2] * .92], core, .07, .84, true, LEAFY);
  });
  if (inFlower) {
    const puffs = crown.flatMap((l, of) => blossomPuffs(r, l).map(p => ({ ...p, of })));
    for (const p of puffs) lobe(g, r, p.c, p.rad, ramps[p.of], .05, .84, true, LEAFY);
    // a few open flowers and young leaves lie on the clumps, close to their colour; the clumps carry the tree
    overCrown(r, puffs, .46 * leaf, (at, out, lit, k) => {
      if (lit < 1 || out[1] > .8 || r.random() < .3) return;
      const p = add(at, out, .004);
      if (r.random() < .14) ivyLeaf(g, p, unit([out[0], -.2, out[2]]), out, .1 * leaf, '#b98a62', '#93a55c');
      else starFlower(g, r, p, out, r.uniform(.07, .09) * leaf, mixHex(ramps[puffs[k].of][Math.max(2, lit)], '#fffafb', .45), '#ee8fae');
    });
  } else if (kind === 'maple') {
    overCrown(r, crown, .142 * leaf, (at, out, lit, of) => {
      const a = Math.atan2(out[2], out[0]) + r.uniform(-.8, .8), dir = unit([Math.cos(a), -.5 + r.uniform(-.35, .25), Math.sin(a)]), c = ramps[of];
      const lay = unit(add(out, [0, .7, 0])), t = Math.max(1, lit);
      mapleLeaf(g, add(at, out, .01), dir, lay, r.uniform(.145, .19) * leaf, c[t], c[t - 1]);
    });
  } else {
    overCrown(r, crown, .118 * leaf, (at, out, lit, of) => {
      const a = Math.atan2(out[2], out[0]) + r.uniform(-1, 1), dir = unit([Math.cos(a), -.35 + r.uniform(-.5, .5), Math.sin(a)]), c = ramps[of], t = Math.max(1, lit);
      ivyLeaf(g, at, dir, unit(add(out, [0, .25, 0])), r.uniform(.165, .22) * leaf, c[t], c[t - 1]);
    });
  }
}

/** Points on the outside of a crown that face away from the trunk, for fruit. */
function outside(r: Rand, crown: readonly Lobe[], n: number): { at: V3; out: V3 }[] {
  const found: { at: V3; out: V3 }[] = [];
  for (let i = 0; i < n * 12 && found.length < n; i++) {
    const l = crown[i % crown.length], a = Math.atan2(l.c[2], l.c[0]) + r.uniform(-1.3, 1.3), y = r.uniform(-.7, .62), q = Math.sqrt(1 - y * y), out: V3 = [Math.cos(a) * q, y, Math.sin(a) * q];
    const at: V3 = [l.c[0] + out[0] * l.rad[0] * 1.02, l.c[1] + out[1] * l.rad[1], l.c[2] + out[2] * l.rad[2] * 1.02];
    if (crown.some(o => o !== l && ((at[0] - o.c[0]) / o.rad[0]) ** 2 + ((at[1] - o.c[1]) / o.rad[1]) ** 2 + ((at[2] - o.c[2]) / o.rad[2]) ** 2 < 1.15)) continue;
    if (found.some(f => Math.hypot(f.at[0] - at[0], f.at[1] - at[1], f.at[2] - at[2]) < .17)) continue;
    found.push({ at, out });
  }
  return found;
}
function orangeFruit(g: Geo, r: Rand, at: V3, size: number, color: string, leaf = true) {
  g.ell(at[0], at[1], at[2], size, size * .94, size, color, 9, 6);
  g.ell(at[0], at[1] + size * .93, at[2], size * .2, size * .09, size * .2, '#5d7a35', 5, 2);
  if (leaf) for (const side of [0, 2.4]) { const a = side + r.uniform(0, 1.2); ivyLeaf(g, [at[0], at[1] + size * .95, at[2]], unit([Math.cos(a), .15, Math.sin(a)]), [0, 1, 0], size * 1.5, '#7db24c', '#5d9440'); }
}

/** An orange tree's year: white blossom and fruitlets in spring, green fruit swelling through summer, colouring in autumn, falling in winter. */
export function orangeYear(season: Season, progress: number) {
  const p = Math.min(1, Math.max(0, progress));
  return {
    /** Share of the crop still on the tree, and share of it lying on the grass. */
    hanging: { spring: .25 + p * .75, summer: 1, autumn: 1, winter: .95 - p * .8 }[season],
    fallen: { spring: 0, summer: 0, autumn: p > .7 ? .04 : 0, winter: .08 + p * .37 }[season],
    size: { spring: .3 + p * .22, summer: .68 + p * .24, autumn: .92 + p * .08, winter: 1 }[season],
    /** 0 green, 1 ripe. */
    ripe: { spring: 0, summer: p * .06, autumn: .15 + p * .85, winter: 1 }[season],
    blossom: season === 'spring' ? 1 - p * .75 : 0,
  };
}
function orangeCrop(g: Geo, r: Rand, crown: readonly Lobe[], season: Season, progress: number, young: boolean, leaf: number) {
  const year = orangeYear(season, progress), full = young ? 12 : 40, spots = outside(r, crown, full), big = .096 * leaf * (young ? .85 : 1);
  const tone = (own: number) => { const k = Math.min(1, Math.max(0, year.ripe * 1.5 - own * .5)); return k < .5 ? mixHex('#a6c650', '#e0b83c', k * 2) : mixHex('#e0b83c', ['#f39a2c', '#f7a838', '#ec8722'][Math.floor(own * 2.99)], k * 2 - 1); };
  spots.forEach((f, i) => {
    const own = r.random(), size = big * year.size * (.92 + own * .16);
    if (i < Math.round(spots.length * year.hanging)) orangeFruit(g, r, add(f.at, f.out, size * .4), size, tone(own), year.size > .55);
  });
  if (year.blossom) overCrown(r, crown, .27, (p, out, lit) => { if (lit > 0 && r.random() < year.blossom) starFlower(g, r, add(p, out, .03), out, .066 * leaf, '#fffaf0'); });
  // windfalls keep their places as the winter goes on; the first to drop have gone dull
  const down = Math.round(full * year.fallen), far = young ? .5 : 1.12;
  for (let i = 0; i < down; i++) { const own = new Rand(900 + i), a = i * 2.4 + own.uniform(-.5, .5), size = big * own.uniform(.86, 1); orangeFruit(g, own, polar(a, own.uniform(young ? .22 : .34, far), size * .8), size, i < down * .35 && progress > .4 ? '#c9803a' : own.choice(['#f39a2c', '#ec8722', '#f7a838']), own.random() < .4); }
}

/** The pinks a scenery cherry takes. */
export const CHERRY = ['#f4b4c6', '#f8cad6', '#f0a6bb', '#fbd9e3'];
/** A cherry is in flower in spring only: green through the summer, copper and red in autumn, bare with buds in winter. */
export const CHERRY_LEAVES: Record<Exclude<Season, 'spring'>, string[]> = {
  summer: ['#6f9a48', '#7ca850', '#61903f'], autumn: ['#c9683c', '#dc9148', '#b9502f', '#e3aa50'], winter: ['#bf8f64', '#b07c56'],
};

export interface TreeLook { kind: TreeKind; season: Season; leaves: readonly string[]; /** 0 sapling, 1 young, 2 grown. */ stage: 0 | 1 | 2; /** Scales the whole tree; leaves keep their real size. */ size?: number; at?: V3; /** Without grass and fallen petals at its foot. */ bare?: boolean; /** How far through the season it is, 0..1. */ progress?: number }

/** Builds one tree into `g`. It takes a single draw from the caller's `outer`, so later layout stays put. */
export function speciesTree(g: Geo, outer: Rand, { kind, season, leaves, stage, size = 1, at = [0, 0, 0], bare = false, progress = .5 }: TreeLook) {
  const r = new Rand(Math.floor(outer.random() * 4294967296)), own = new Geo(), leaf = 1 / Math.sqrt(size), bark = (season === 'winter' ? REST : BARK)[kind];
  if (kind === 'sakura' && season !== 'spring') leaves = CHERRY_LEAVES[season];
  if (stage === 0) sapling(own, r, kind, leaves, season, progress);
  else if (kind === 'maple' && season === 'winter') {
    bareMaple(own, r, leaves, stage === 1, leaf);
    if (!bare) litter(own, r, kind, season, leaves, stage === 1, .15);
  } else {
    const young = stage === 1, tree = shape(kind, r, young);
    const trunk = limb(own, r, tree.trunk, tree.r0, tree.r1, bark, young ? 8 : 15, young ? .8 : 1.1, 5);
    for (const l of tree.limbs) limb(own, r, l.pts, l.r, l.r * .4, bark, l.r > .05 ? 6 : 5);
    foliage(own, r, kind, tree.crown, leaves, season, leaf * (young ? .82 : 1), progress);
    if (kind === 'orange') orangeCrop(own, r, tree.crown, season, progress, young, leaf);
    if (kind === 'sakura') {
      const rad = (t: number) => tree.r0 + (tree.r1 - tree.r0) * t ** .8;
      if (!young) barkBands(own, r, trunk, rad);
      if (season === 'winter') strawCoat(own, r, trunk, rad);
    }
    if (!bare) litter(own, r, kind, season, leaves, young, tree.r0);
  }
  own.transformSince(new Map(), p => [at[0] + p[0] * size, at[1] + p[1] * size, at[2] + p[2] * size]);
  g.merge(own);
}

/** Grass round the foot, and what the tree has let fall. */
function litter(own: Geo, r: Rand, kind: TreeKind, season: Season, leaves: readonly string[], young: boolean, foot: number) {
  const winter = season === 'winter', reach = young ? .75 : 1.25, bits = young ? 10 : 26;
  if (kind === 'sakura' && season === 'spring') for (let k = 0; k < bits; k++) { const a = r.uniform(0, TAU), d = r.uniform(.25, reach); own.ell(Math.cos(a) * d, .012, Math.sin(a) * d, .042, .007, .03, r.choice(['#f9c5d5', '#fde0ea', '#f3a9c4']), 5, 2); }
  if (kind === 'sakura' && (season === 'autumn' || winter)) for (let k = 0; k < bits * .6; k++) { const a = r.uniform(0, TAU), c = r.choice(leaves); ivyLeaf(own, polar(r.uniform(0, TAU), r.uniform(.25, reach), .02), [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], .1, c, mixHex(c, '#7a3018', .2)); }
  if (kind === 'maple' && (season === 'autumn' || winter)) for (let k = 0; k < bits * .7; k++) { const p = polar(r.uniform(0, TAU), r.uniform(.25, reach), .02), a = r.uniform(0, TAU), c = r.choice(leaves); mapleLeaf(own, p, [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], .1, c, mixHex(c, '#7a3018', .2)); }
  if (kind === 'orange' && season === 'spring') for (let k = 0; k < bits * .6; k++) { const a = r.uniform(0, TAU), d = r.uniform(.25, reach); own.ell(Math.cos(a) * d, .012, Math.sin(a) * d, .032, .006, .022, '#fffaf0', 5, 2); }
  if (!winter) for (let k = 0; k < (young ? 5 : 8); k++) { const a = k * TAU / (young ? 5 : 8) + r.uniform(-.3, .3), d = foot * r.uniform(1.9, 2.6); grassTuft(own, r, polar(a, d, 0), r.uniform(.07, .12), [P.grass, P.grass2, P.leaf3]); }
}

/** A slender stem tied to its stake in a ring of turned soil, with the first leaves (or blossom) of its kind. */
function sapling(g: Geo, r: Rand, kind: TreeKind, leaves: readonly string[], season: Season, progress: number) {
  for (const [rad, h, c] of [[.27, .032, P.soil], [.18, .055, P.soil2]] as const) lobe(g, r, [0, 0, 0], [rad, h, rad], [c, c, c, P.soil2, P.soilrim], .09, .2, true);
  for (let k = 0; k < 6; k++) grassTuft(g, r, polar(k * 1.05 + r.uniform(-.3, .3), .27, 0), r.uniform(.06, .1), [P.grass, P.grass2, P.leaf3]);
  const bark = (season === 'winter' ? REST : BARK)[kind], stem: V3[] = [[0, 0, 0], [.03, .22, .01], [.01, .46, .015], [-.01, .72, .01]];
  limb(g, r, stem, .024, .011, bark, 6, .4);
  g.cyl([.1, 0, .05], [.085, .56, .045], .014, P.woodlight, 5, .012);
  for (const y of [.31, .34]) g.cyl([.1, y, .05], [.012, y + .01, .008], .008, P.rope, 4);
  const h = kind === 'maple' ? .055 : kind === 'sakura' ? .11 : .1, w = kind === 'maple' ? .15 : kind === 'sakura' ? .145 : .125;
  const crown = [flat([-.01, .79, .01], w, h), flat([.13, .64, -.03], w * .78, h * .8), flat([-.13, .58, .05], w * .76, h * .8), flat([.02, .5, -.12], w * .6, h * .7)];
  for (const l of crown.slice(1)) limb(g, r, [[.01, l.c[1] - .12, .01], [l.c[0] * .5, l.c[1] - .05, l.c[2] * .5], l.c], .01, .006, bark, 4, 0, 2);
  foliage(g, r, kind, crown, leaves, season, .56, progress);
}
