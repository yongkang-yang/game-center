// The pond's fish: one low-poly mesh each, lofted from a side profile and painted by position, so every kind has its
// own silhouette and markings. The swimming body wave and the flutter of the fins run in the vertex shader.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial } from 'three';
import type { FishKind } from '../sim';
import { Rand, range, type V3 } from './artisan';

type Paint = (u: number, v: number, side: number) => string;
interface Tail { lobes: number; length: number; spread: number; fork: number; veil: number; paint: [string, string] }
interface Fin { from: number; to: number; height: number; lean: number; tip: string; root: string; ragged?: number }
export interface FishSpec {
  /** Nose to the root of the tail, in metres, for a grown fish. */
  length: number;
  /** Back, belly and half-width along the body as shares of the length; u = 0 at the nose, 1 at the tail root. */
  back: number[]; belly: number[]; width: number[];
  paint: Paint; tail: Tail; dorsal?: Fin; anal?: Fin;
  /** Pectoral and pelvic fins: length, and their colour from root to tip. */
  side: number; sideTone: [string, string]; eye: number;
  whiskers?: boolean; crown?: string; trail?: number;
}

/** Repeatable blotches: 1 inside a patch centred on the back or flank, fading to 0 outside. */
const blot = (u: number, v: number, side: number, at: number, flank: number, ru: number, rv: number) => {
  const d = Math.hypot((u - at) / ru, (v * side - flank) / rv);
  return d + .16 * Math.sin(u * 31 + side * v * 9) < 1;
};
const KOI_BACK = [.048, .098, .122, .13, .128, .108, .078, .05, .042], KOI_BELLY = [.038, .08, .1, .108, .1, .082, .058, .038, .036], KOI_WIDTH = [.05, .09, .103, .104, .098, .08, .054, .03, .018];
const koi = (paint: Paint, tail: [string, string], side: [string, string], dorsal: [string, string]): FishSpec => ({
  length: .3, back: KOI_BACK, belly: KOI_BELLY, width: KOI_WIDTH, paint, eye: .02, whiskers: true, side: .25, sideTone: side,
  tail: { lobes: 1, length: .3, spread: .2, fork: .42, veil: 0, paint: tail },
  dorsal: { from: .36, to: .72, height: .115, lean: .1, root: dorsal[0], tip: dorsal[1] },
  anal: { from: .72, to: .84, height: .07, lean: .07, root: side[0], tip: side[1] },
});

export const FISH_SPECS: Record<FishKind, FishSpec> = {
  kohaku: koi((u, v, s) => v < -.25 ? '#fffaf2'
    : blot(u, v, s, .17, 0, .12, .75) || blot(u, v, s, .47, .18, .15, .8) || blot(u, v, s, .82, -.15, .1, .9) ? '#e8452b' : '#fff6ea',
  ['#fff1e4', '#fffaf4'], ['#fff1e4', '#fffdf8'], ['#ffdccd', '#fffaf4']),
  sanke: koi((u, v, s) => blot(u, v, s, .36, .55, .045, .24) || blot(u, v, s, .6, -.45, .055, .28) || blot(u, v, s, .74, .3, .04, .25) || blot(u, v, s, .28, -.5, .035, .22) ? '#2c2b33'
    : v < -.25 ? '#fffaf2' : blot(u, v, s, .2, 0, .14, .8) || blot(u, v, s, .56, .1, .17, .75) ? '#dd3f28' : '#fff6ea',
  ['#4a4850', '#fffaf4'], ['#4a4850', '#fffdf8'], ['#fff1e4', '#fffaf4']),
  ogon: koi((u, v) => v < -.3 ? '#ffe9ac' : u < .2 ? '#ffd978' : v > .7 ? '#f0a92c' : (Math.floor(u * 17) + Math.floor((v + 1) * 5)) % 2 ? '#ffc94d' : '#f8b838',
    ['#f8b838', '#ffe7a6'], ['#ffc94d', '#fff0c2'], ['#f0a92c', '#ffe08e']),
  ryukin: {
    length: .17, back: [.075, .185, .28, .34, .35, .3, .21, .12, .09], belly: [.065, .17, .26, .31, .32, .26, .17, .1, .08], width: [.08, .165, .205, .225, .22, .185, .125, .07, .04],
    paint: (u, v, s) => v < -.45 ? '#fff3e4' : u < .13 ? '#ff7a45' : blot(u, v, s, .56, .5, .13, .42) || blot(u, v, s, .83, -.1, .09, .9) ? '#fff6ea' : v > .5 ? '#e8482a' : '#f45c36',
    tail: { lobes: 2, length: .74, spread: .4, fork: .42, veil: .22, paint: ['#f45c36', '#fff1e2'] },
    dorsal: { from: .32, to: .72, height: .3, lean: .16, root: '#ee4f2e', tip: '#ffc9ae' }, anal: { from: .74, to: .88, height: .2, lean: .16, root: '#f45c36', tip: '#ffe0cf' },
    side: .3, sideTone: ['#ff7a45', '#ffe6d6'], eye: .042,
  },
  ranchu: {
    length: .18, back: [.08, .2, .25, .26, .27, .26, .2, .12, .08], belly: [.07, .19, .24, .26, .26, .23, .17, .1, .07], width: [.09, .19, .215, .22, .22, .195, .14, .075, .045],
    paint: (u, v) => v < -.4 ? '#ffd9a0' : u > .3 && (Math.floor(u * 13) + Math.floor((v + 1) * 4)) % 2 ? '#ff9a45' : '#fb8230',
    tail: { lobes: 2, length: .4, spread: .3, fork: .35, veil: .12, paint: ['#fb8230', '#ffe0b4'] },
    side: .24, sideTone: ['#ff9a45', '#ffe6c4'], eye: .036, crown: '#f2562c',
  },
  guppy: {
    length: .105, back: [.035, .09, .125, .135, .125, .105, .085, .07, .065], belly: [.03, .09, .14, .15, .12, .09, .075, .065, .06], width: [.035, .085, .1, .1, .085, .068, .052, .036, .022],
    paint: (u, v, s) => u > .5 ? blot(u, v, s, .68, .2, .07, .5) ? '#ff9b3f' : '#4aa3e8' : v < -.2 ? '#eef3f0' : '#9db8bd',
    tail: { lobes: 1, length: .78, spread: .56, fork: -.12, veil: .04, paint: ['#3f8fe6', '#ff9f43'] },
    dorsal: { from: .5, to: .68, height: .22, lean: .26, root: '#4aa3e8', tip: '#ffc56b' }, side: .17, sideTone: ['#b8d2d6', '#edf7f5'], eye: .042,
  },
  betta: {
    length: .14, back: [.04, .095, .13, .145, .14, .125, .11, .095, .085], belly: [.035, .1, .14, .15, .14, .125, .11, .095, .085], width: [.04, .085, .1, .1, .09, .074, .056, .038, .024],
    paint: (u, v) => u < .2 ? '#473a9c' : (Math.floor(u * 15) + Math.floor((v + 1) * 4)) % 2 ? '#4a54d6' : '#3b43bd',
    tail: { lobes: 1, length: .82, spread: .6, fork: -.18, veil: .2, paint: ['#4450d2', '#c46ae0'] },
    dorsal: { from: .42, to: .84, height: .36, lean: .34, root: '#4450d2', tip: '#b766e2', ragged: .25 }, anal: { from: .34, to: .92, height: .36, lean: .34, root: '#4450d2', tip: '#d072d8', ragged: .25 },
    side: .24, sideTone: ['#5a62e0', '#d59af0'], eye: .034, trail: .34,
  },
  angel: {
    length: .15, back: [.05, .2, .36, .46, .47, .38, .24, .13, .1], belly: [.045, .18, .33, .43, .45, .37, .23, .12, .1], width: [.04, .085, .1, .1, .092, .075, .055, .036, .022],
    paint: u => (u > .13 && u < .22) || (u > .42 && u < .55) || (u > .82 && u < .92) ? '#34333d' : u < .3 ? '#f6e9c4' : '#f2f3ee',
    tail: { lobes: 1, length: .46, spread: .34, fork: .1, veil: .06, paint: ['#e6e8e6', '#fbfbf6'] },
    dorsal: { from: .38, to: .8, height: .56, lean: .46, root: '#4a4955', tip: '#eef0ec' }, anal: { from: .4, to: .82, height: .56, lean: .46, root: '#4a4955', tip: '#eef0ec' },
    side: .2, sideTone: ['#e6e8e6', '#ffffff'], eye: .036, trail: .62,
  },
};

const at = (list: readonly number[], u: number) => { const k = Math.max(0, Math.min(1, u)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(k)); return list[i] + (list[i + 1] - list[i]) * (k - i); };

/** A fish facing +x around its own middle, at its grown size. `flex` is how freely a vertex flutters (0 on the body). */
export function fishGeometry(kind: FishKind): BufferGeometry {
  const spec = FISH_SPECS[kind], L = spec.length, r = new Rand(kind.length * 97 + kind.charCodeAt(0));
  const pos: number[] = [], col: number[] = [], flex: number[] = [], c = new Color();
  const vertex = (p: V3, tone: string, f: number, shade = 1) => { pos.push(p[0] * L, p[1] * L, p[2] * L); c.set(tone).multiplyScalar(shade); col.push(c.r, c.g, c.b); flex.push(f); };
  const face = (a: V3, b: V3, d: V3, tone: string, f = 0) => { const shade = r.uniform(.95, 1.05); for (const p of [a, b, d]) vertex(p, tone, f, shade); };
  /** A fin panel: root and tip corners with their own tones, so colour runs softly along the rays. */
  const panel = (a0: V3, b0: V3, b1: V3, a1: V3, root: string, tip: string, f0: number, f1: number) => {
    const shade = r.uniform(.93, 1.05);
    for (const [p, t, f] of [[a0, root, f0], [b0, root, f0], [b1, tip, f1], [a0, root, f0], [b1, tip, f1], [a1, tip, f1]] as const) vertex(p, t, f, shade);
  };
  const X = (u: number) => .5 - u;

  // body: rings of ten from nose to tail root
  const rings = kind === 'guppy' ? 9 : 13, around = 10;
  const ring = (u: number, k: number): V3 => {
    const a = k / around * Math.PI * 2, s = Math.sin(a), q = Math.cos(a);
    return [X(u), (s > 0 ? at(spec.back, u) : at(spec.belly, u)) * Math.sign(s) * Math.abs(s) ** .9, at(spec.width, u) * Math.sign(q) * Math.abs(q) ** .85];
  };
  for (const i of range(rings)) for (const k of range(around)) {
    const u0 = i / rings, u1 = (i + 1) / rings, p = [ring(u0, k), ring(u1, k), ring(u1, k + 1), ring(u0, k + 1)];
    const tone = (q: V3[]) => {
      const y = q.reduce((s, v) => s + v[1], 0) / 3, z = q.reduce((s, v) => s + v[2], 0) / 3, u = .5 - q.reduce((s, v) => s + v[0], 0) / 3;
      const v = y > 0 ? y / at(spec.back, u) : y / at(spec.belly, u);
      return spec.paint(u, v, Math.sign(z) || 1);
    };
    for (const q of [[p[0], p[1], p[2]], [p[0], p[2], p[3]]]) face(q[0], q[1], q[2], tone(q));
  }
  const nose: V3 = [X(-.022), 0, 0];
  for (const k of range(around)) face(nose, ring(0, k), ring(0, k + 1), spec.paint(.02, Math.sin((k + .5) / around * 6.283), 1));

  // tail: one fan, or two veils spread to either side
  const t = spec.tail, rays = 7;
  for (const lobe of range(t.lobes)) {
    const tilt = t.lobes === 1 ? 0 : lobe ? .55 : -.55;
    const ray = (k: number, along: number): V3 => {
      const v = k / (rays - 1) * 2 - 1, reach = t.length * (1 - t.fork * (1 - Math.abs(v) ** 1.3)) * along, high = v * (.055 + t.spread * along ** .8);
      const fold = (k % 2 ? 1 : -1) * .018 * along;
      return [X(1) - reach + .02, high * Math.cos(tilt) - t.veil * along * along * .6, high * Math.sin(tilt) * (t.lobes > 1 ? 1 : 0) + tilt * .42 * along * t.spread + fold];
    };
    for (const k of range(rays - 1)) {
      const mid = mix(t.paint[0], t.paint[1], .45);
      panel(ray(k, 0), ray(k + 1, 0), ray(k + 1, .55), ray(k, .55), t.paint[0], mid, 0, .5);
      panel(ray(k, .55), ray(k + 1, .55), ray(k + 1, 1), ray(k, 1), mid, t.paint[1], .5, 1);
    }
  }

  // fins along the back and the belly
  const ridge = (fin: Fin, up: 1 | -1) => {
    const n = 5, edge = up > 0 ? spec.back : spec.belly;
    const top = (k: number): V3 => {
      const w = k / n, u = fin.from + (fin.to - fin.from) * w, arc = Math.sin(Math.PI * (.22 + .74 * w)) ** .7;
      const tall = fin.height * (spec.trail ? .35 + .65 * w : arc) * (1 - (fin.ragged ?? 0) * (k % 2));
      return [X(u) - fin.lean * (spec.trail ? w : .45 + w * .55), up * (at(edge, u) + tall), (k % 2 ? 1 : -1) * .008];
    };
    const root = (k: number): V3 => { const u = fin.from + (fin.to - fin.from) * k / n; return [X(u), up * at(edge, u) * .9, 0]; };
    for (const k of range(n)) panel(root(k), root(k + 1), top(k + 1), top(k), fin.root, fin.tip, 0, .55);
  };
  if (spec.dorsal) ridge(spec.dorsal, 1);
  if (spec.anal) ridge(spec.anal, -1);

  // paired fins: broad pectorals held out like little oars, smaller pelvics behind them
  for (const s of [-1, 1]) for (const [u, size, drop] of [[.29, spec.side, .28], [.55, spec.side * .62, .7]] as const) {
    const w = at(spec.width, u), y = -at(spec.belly, u) * drop, base: V3 = [X(u), y, s * w * (drop > .5 ? .55 : .92)], fan = 4;
    const tip = (k: number): V3 => {
      const a = .35 + k / fan * 1.15, q = size * (1 - .2 * Math.abs(k / fan - .45));
      return [base[0] - Math.cos(a) * q * .5 - Math.sin(a - .35) * q * .55, base[1] - size * (drop > .5 ? .5 : .16), base[2] + s * Math.sin(.5 + (1 - k / fan) * 1.05) * q * .85];
    };
    const [root, end] = spec.sideTone;
    for (const k of range(fan)) panel(base, [base[0] - .03 * (k + 1), base[1], base[2]], tip(k + 1), tip(k), root, end, 0, .8);
  }
  if (kind === 'angel') for (const s of [-1, 1]) panel([X(.4), -at(spec.belly, .4) * .9, s * .02], [X(.44), -at(spec.belly, .44) * .9, s * .02], [X(.86), -.98, s * .07], [X(.8), -.92, s * .07], '#e6e8e6', '#ffffff', 0, .9);

  // raspberry crown of the lionhead: rounded bumps over the head and cheeks
  if (spec.crown) for (const i of range(17)) {
    const y = 1 - i / 17 * 1.25, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y)), u = .13;
    lump([X(u) + Math.cos(a) * q * .105, .02 + y * .2, Math.sin(a) * q * .185], .062, i % 3 ? spec.crown : '#ff7440');
  }
  // eyes: a pale ring, a dark pupil and one bright glint on each side
  const eu = spec.crown ? .1 : .13, ey = at(spec.back, eu) * .22, ez = at(spec.width, eu) * (spec.crown ? 1.16 : .93), e = spec.eye;
  for (const s of [-1, 1]) {
    lump([X(eu), ey, s * ez], e * 1.18, '#fff4d8', .55);
    lump([X(eu) + e * .12, ey, s * (ez + e * .5)], e * .86, '#1d1c26', .6);
    lump([X(eu) + e * .5, ey + e * .42, s * (ez + e * .98)], e * .26, '#ffffff');
  }
  if (spec.whiskers) for (const s of [-1, 1]) face([X(.0), -.012, s * .022], [X(.015), -.02, s * .026], [X(-.02), -.06, s * .075], '#ffd9b8', .2);

  function lump(p: V3, size: number, tone: string, flat = 1) {
    const q = (x: number, y: number, z: number): V3 => [p[0] + x * size, p[1] + y * size, p[2] + z * size * flat], n = 6;
    for (const k of range(n)) {
      const a = k / n * 6.283, b = (k + 1) / n * 6.283, A = q(Math.cos(a), Math.sin(a), 0), B = q(Math.cos(b), Math.sin(b), 0);
      const C = (d: number, h: number) => q(Math.cos(d) * .62, Math.sin(d) * .62, h);
      for (const h of [-.78, .78]) { face(A, B, C(b, h), tone); face(A, C(b, h), C(a, h), tone); face(C(a, h), C(b, h), q(0, 0, h * 1.28), tone); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.setAttribute('flex', new Float32BufferAttribute(flex, 1));
  g.computeVertexNormals();
  return g;
}
function mix(a: string, b: string, t: number) { return `#${new Color(a).lerp(new Color(b), t).getHexString()}`; }

/** What the shader needs each frame: where the tail beat is, how hard it beats, and how far the body is curled into a turn. */
export interface SwimUniforms { uBeat: { value: number }; uSwing: { value: number }; uTurn: { value: number }; uSpan: { value: number } }
/** A fish's own material; every fish shares one compiled program. */
export function fishMaterial(kind: FishKind): { material: MeshStandardMaterial; swim: SwimUniforms } {
  const shine = kind === 'ogon';
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: shine ? .34 : .5, metalness: shine ? .25 : 0 });
  const swim: SwimUniforms = { uBeat: { value: 0 }, uSwing: { value: 1 }, uTurn: { value: 0 }, uSpan: { value: FISH_SPECS[kind].length } };
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, swim);
    sh.vertexShader = 'attribute float flex; uniform float uBeat; uniform float uSwing; uniform float uTurn; uniform float uSpan;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      // the wave grows from a steady head to a sweeping tail; loose fins trail a little behind it
      float back = clamp(.5 - transformed.x / uSpan, 0.0, 2.2), sweep = .015 + .11 * back * back;
      transformed.z += uSpan * (sin(uBeat - back * 3.4) * sweep * uSwing + uTurn * (back - .35) * abs(back - .35) * .55);
      transformed.z += uSpan * flex * sin(uBeat * .55 - back * 5.0 + transformed.y * 26.0) * .045;
      transformed.y += uSpan * flex * sin(uBeat * .5 + back * 4.0) * .02;`);
  };
  material.customProgramCacheKey = () => 'garden-fish';
  return { material, swim };
}
