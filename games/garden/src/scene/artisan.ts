// "Artisan" low-poly toolkit: hand-placed triangles in a shared palette, folded veined leaves, layered petals,
// lathed pottery and props. Ported from the Duet Garden art study (Three.js) and adapted to the game:
// everything collects into one vertex-coloured geometry (plus optional metal / glow parts) so a whole
// scene piece is a single draw call.
import {
  BufferAttribute,
  BufferGeometry, BoxGeometry, CylinderGeometry, SphereGeometry, Color, Quaternion, Vector3,
  Mesh, MeshStandardMaterial, DoubleSide, Group, Material,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];

/** The shared palette (warm, slightly desaturated). Plants pick their own petal colours. */
export const P = {
  grass: '#86a657', grass2: '#a3b96b', grass3: '#71944e', lip: '#7c9c53',
  leaf: '#427b44', leaf2: '#579853', leaf3: '#78ab54',
  rock: '#9a8279', rock1: '#ad968a', rock2: '#c0a898', rock3: '#867a80', rock4: '#cbb39c',
  soil: '#785338', soil2: '#865d3d', soil3: '#684830', soilrim: '#986f49',
  wood: '#94633e', woodlight: '#bc8653', wooddark: '#593b30', woodmid: '#ad784b',
  walls: '#f1dfbc', walls2: '#f8e9c9', stone: '#b9ab9c', stone2: '#d1c2a7',
  roof: '#b85c3e', roof2: '#c96c43', roof3: '#9c4d3f', roof4: '#d68351',
  window: '#ffdf9d', window2: '#fff4bc', white: '#ffefdf', gold: '#ffd25e', yellow: '#ffc83a',
  pink: '#f49ba0', pink2: '#e86d8f', purple: '#9482cb', blue: '#93b7e1', hydrangea: '#9eafe8', petalwhite: '#fff3d7',
  sunmiddle: '#664b2e', terra: '#bd7353', terralight: '#d99772', metal: '#53656a', metal2: '#91a3a5',
  tin: '#789ea5', tin2: '#a5bcc0', rope: '#dcc399', shutter: '#789ea5', shutter2: '#a5bcc0',
} as const;

const GLOW = new Set<string>([P.window, P.window2]);
const METAL = new Set<string>([P.metal, P.metal2, P.tin, P.tin2]);

export class Rand {
  constructor(public seed = 51409) { this.seed >>>= 0; }
  random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  uniform(a: number, b: number) { return a + (b - a) * this.random(); }
  choice<T>(a: readonly T[]): T { return a[Math.floor(this.random() * a.length)]; }
}

const V = (a: V3) => new Vector3(a[0], a[1], a[2]);
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const linspace = (a: number, b: number, n: number) => range(n).map((i) => a + ((b - a) * i) / (n - 1));

/** One lighting direction for a triangle, or one for each corner. */
export type Soft = V3 | [V3, V3, V3];
const corners = (n: Soft): n is [V3, V3, V3] => Array.isArray(n[0]);
/** Where a direction points after `fn` has moved the place it starts from. */
const heading = (fn: (p: V3) => V3, p: V3, d: V3): V3 => {
  const e = .01 / (Math.hypot(d[0], d[1], d[2]) || 1), a = fn(p), b = fn([p[0] + d[0] * e, p[1] + d[1] * e, p[2] + d[2] * e]);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
};
/** Whether the triangle at `i` has soft normals in `own` (see `Geo.softly`). */
const lit = (own: number[], i: number) => i < own.length && (own[i] !== 0 || own[i + 1] !== 0 || own[i + 2] !== 0);
/** Soft normals are stored this long, which tells the weather shader to keep them the same on both sides of a leaf. */
const SOFT_LENGTH = .6;

/** Triangles bucketed by colour. Build with the helpers, then turn into meshes. */
export class Geo {
  g = new Map<string, number[]>();
  /** Optional per-vertex transform applied as triangles are added (for posing whole sub-parts). */
  xf: ((p: V3) => V3) | null = null;
  /** Colours of dug earth, which get their own material so snow lies thinner on them. */
  earth = new Set<string>();

  /**
   * Lighting normals of the triangles that take their light softly (see `soft`), laid out like the colour's positions:
   * nine numbers a triangle, all zero (or past the end) where the triangle keeps its own flat facet.
   */
  private softly = new Map<string, number[]>();

  /**
   * A triangle lit as part of a rounded mass rather than as its own flat facet: leaves and grass share the light of
   * the bush or lawn they belong to, so foliage reads as one soft volume. `n` is one direction, or one per corner.
   */
  soft(a: V3, b: V3, c: V3, color: string, n: Soft) {
    const at = this.g.get(color)?.length ?? 0, f = this.xf;
    if (f) { const turn = (p: V3, d: V3) => heading(f, p, d); n = corners(n) ? [turn(a, n[0]), turn(b, n[1]), turn(c, n[2])] : turn(a, n); }
    this.tri(a, b, c, color);
    let own = this.softly.get(color);
    if (!own) { own = []; this.softly.set(color, own); }
    while (own.length < at) own.push(0);
    const [p, q, r] = corners(n) ? n : [n, n, n];
    own.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
  }
  /** A fan of `soft` triangles; `n` gives one direction, or one per point. */
  softPoly(points: V3[], color: string, n: V3 | V3[]) {
    const each = Array.isArray(n[0]) ? n as V3[] : null;
    for (let i = 1; i < points.length - 1; i++) this.soft(points[0], points[i], points[i + 1], color, each ? [each[0], each[i], each[i + 1]] : n as V3);
  }
  tri(a: V3, b: V3, c: V3, color: string) {
    let arr = this.g.get(color);
    if (!arr) { arr = []; this.g.set(color, arr); }
    const f = this.xf;
    if (f) { a = f(a); b = f(b); c = f(c); }
    arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  }
  /** Adds everything another Geo holds. */
  merge(other: Geo) {
    for (const [color, a] of other.g) {
      const own = other.softly.get(color);
      for (let i = 0; i < a.length; i += 9) {
        const p: V3 = [a[i], a[i + 1], a[i + 2]], q: V3 = [a[i + 3], a[i + 4], a[i + 5]], s: V3 = [a[i + 6], a[i + 7], a[i + 8]];
        if (own && lit(own, i)) this.soft(p, q, s, color, [[own[i], own[i + 1], own[i + 2]], [own[i + 3], own[i + 4], own[i + 5]], [own[i + 6], own[i + 7], own[i + 8]]]);
        else this.tri(p, q, s, color);
      }
    }
  }
  poly(points: V3[], color: string) { for (let i = 1; i < points.length - 1; i++) this.tri(points[0], points[i], points[i + 1], color); }
  quad(a: V3, b: V3, c: V3, d: V3, color: string) { this.poly([a, b, c, d], color); }
  append(geo: BufferGeometry, color: string) {
    const p = geo.getAttribute('position'), idx = geo.index;
    const n = idx ? idx.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const t: V3[] = [];
      for (let j = 0; j < 3; j++) { const k = idx ? idx.getX(i + j) : i + j; t.push([p.getX(k), p.getY(k), p.getZ(k)]); }
      this.tri(t[0], t[1], t[2], color);
    }
    geo.dispose();
  }
  /** Box standing on (x, y, z): bottom at y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, rotY = 0) {
    const m = new BoxGeometry(w, h, d);
    m.translate(0, h / 2, 0);
    if (rotY) m.rotateY(rotY);
    m.translate(x, y, z);
    this.append(m, color);
  }
  /** A low foundation centred on the local origin, with its seating surface at y = 0. */
  plinth(w: number, d: number, depth: number, color: string) {
    const bevel = .04;
    const ring = (x: number, y: number, z: number): V3[] => [
      [-x + bevel, y, -z], [-x, y, -z + bevel], [-x, y, z - bevel], [-x + bevel, y, z],
      [x - bevel, y, z], [x, y, z - bevel], [x, y, -z + bevel], [x - bevel, y, -z],
    ];
    const base = ring(w / 2, -depth, d / 2), rim = ring(w / 2, -bevel, d / 2);
    const top = ring(w / 2 - bevel, 0, d / 2 - bevel);
    this.poly(top, color);
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      this.quad(base[i], base[j], rim[j], rim[i], color);
      this.quad(rim[i], rim[j], top[j], top[i], color);
    }
  }
  /** Tapered cylinder from a to b (radius r at a, r2 at b). */
  cyl(a: V3, b: V3, r: number, color: string, n = 7, r2: number | null = null) {
    const av = V(a), bv = V(b), delta = bv.clone().sub(av), len = delta.length();
    if (len < 1e-7) return;
    const geo = new CylinderGeometry(r2 ?? r, r, len, n, 1, false);
    geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
    const mid = av.add(bv).multiplyScalar(0.5);
    geo.translate(mid.x, mid.y, mid.z);
    this.append(geo, color);
  }
  cone(x: number, y: number, z: number, r: number, h: number, color: string, n = 8, r0 = 0) { this.cyl([x, y, z], [x, y + h, z], r, color, n, r0); }
  ell(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, n = 8, rings = 5) {
    const geo = new SphereGeometry(1, n, rings);
    geo.scale(sx, sy, sz); geo.translate(x, y, z);
    this.append(geo, color);
  }
  /** A folded leaf from a to b with a raised mid-rib and veins; underside in dark green. */
  leaf(a: V3, b: V3, width: number, color: string, under: string = P.leaf, vein: string = P.leaf3) {
    const av = V(a), bv = V(b), d = bv.clone().sub(av);
    const side = d.clone().cross(new Vector3(0, 1, 0));
    if (side.length() < 0.02) side.set(1, 0, 0);
    side.normalize();
    const ridge = av.clone().addScaledVector(d, 0.48).add(new Vector3(0, width * 0.34, 0)), up = side.clone().cross(d).normalize();
    if (up.y < 0) up.negate();
    // an oval with a blunt tip: two shoulders a side, folded along the rib
    const rib = [av, av.clone().addScaledVector(d, 0.28), av.clone().addScaledVector(d, 0.74), bv];
    rib[1].y += width * 0.3; rib[2].y += width * 0.26;
    for (const s of [-1, 1]) {
      const edge = [av, av.clone().addScaledVector(d, 0.28).addScaledVector(side, s * width * 0.86), av.clone().addScaledVector(d, 0.74).addScaledVector(side, s * width * 0.82), bv];
      const A = (p: Vector3) => p.toArray() as V3, mid = A(up), out = A(up.clone().addScaledVector(side, s * 0.55)), low = new Vector3(0, -0.012, 0);
      this.soft(A(av), A(edge[1]), A(rib[1]), color, [mid, out, mid]);
      this.soft(A(rib[1]), A(edge[1]), A(edge[2]), color, [mid, out, out]);
      this.soft(A(rib[1]), A(edge[2]), A(rib[2]), color, [mid, out, mid]);
      this.soft(A(rib[2]), A(edge[2]), A(bv), color, [mid, out, mid]);
      this.poly([A(av), A(edge[1].clone().add(low)), A(edge[2].clone().add(low)), A(bv)], under);
    }
    if (width > 0.05) {
      this.cyl(av.clone().addScaledVector(d, 0.12).toArray() as V3, ridge.toArray() as V3, 0.006, vein, 3);
      this.cyl(ridge.toArray() as V3, av.clone().addScaledVector(d, 0.91).toArray() as V3, 0.004, vein, 3);
    }
  }
  /** A cupped petal radiating from c at `angle` (radians, in the XZ plane). `lift` arches it up. */
  petal(c: V3, angle: number, length: number, width: number, color: string, lift = 0.045, droop = 0.018) {
    const u = new Vector3(Math.cos(angle), 0, Math.sin(angle)), v = new Vector3(-u.z, 0, u.x), rows: Vector3[][] = [];
    for (const [t, w] of [[0, 0.16], [0.28, 0.75], [0.64, 1], [0.9, 0.62], [1, 0.03]]) {
      const mid = V(c).addScaledVector(u, length * t).add(new Vector3(0, lift * Math.sin(t * Math.PI) - droop * t, 0));
      rows.push([mid.clone().addScaledVector(v, -width * w), mid.clone().add(new Vector3(0, 0.017 * Math.sin(t * Math.PI), 0)), mid.clone().addScaledVector(v, width * w)]);
    }
    const A = (p: Vector3) => p.toArray() as V3, dn = new Vector3(0, -0.014, 0);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) this.quad(A(rows[i][j]), A(rows[i + 1][j]), A(rows[i + 1][j + 1]), A(rows[i][j + 1]), color);
      this.quad(A(rows[i][0].clone().add(dn)), A(rows[i][2].clone().add(dn)), A(rows[i + 1][2].clone().add(dn)), A(rows[i + 1][0].clone().add(dn)), color);
    }
  }
  /** Surface of revolution around (x, z) from a [radius, height] profile. */
  lathe(x: number, y: number, z: number, profile: [number, number][], color: string, n = 16) {
    const rows = profile.map(([r, h]) => linspace(0, Math.PI * 2, n).map((a) => [x + r * Math.cos(a), y + h, z + r * Math.sin(a)] as V3));
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      this.quad(rows[i][k], rows[i + 1][k], rows[i + 1][j], rows[i][j], color);
    }
  }
  tube(points: V3[], r: number, color: string, n = 7) { for (let i = 0; i < points.length - 1; i++) this.cyl(points[i], points[i + 1], r, color, n); }

  /** Moves every vertex added after `mark()` through `fn` (e.g. to tilt a flower head). */
  mark() { return new Map([...this.g].map(([c, a]) => [c, a.length])); }
  transformSince(m: Map<string, number>, fn: (p: V3) => V3) {
    for (const [c, arr] of this.g) {
      const own = this.softly.get(c), from = m.get(c) ?? 0;
      if (own) for (let i = from; i < own.length; i += 9) {
        if (!lit(own, i)) continue;
        // a leaf lit from one direction keeps one direction
        const x = own[i], y = own[i + 1], z = own[i + 2], one = x === own[i + 3] && y === own[i + 4] && z === own[i + 5] && x === own[i + 6] && y === own[i + 7] && z === own[i + 8];
        for (let k = 0; k < 9; k += 3) {
          if (one && k) { own[i + k] = own[i]; own[i + k + 1] = own[i + 1]; own[i + k + 2] = own[i + 2]; continue; }
          const d = heading(fn, [arr[i + k], arr[i + k + 1], arr[i + k + 2]], [own[i + k], own[i + k + 1], own[i + k + 2]]);
          own[i + k] = d[0]; own[i + k + 1] = d[1]; own[i + k + 2] = d[2];
        }
      }
      for (let i = from; i < arr.length; i += 3) {
        const q = fn([arr[i], arr[i + 1], arr[i + 2]]);
        arr[i] = q[0]; arr[i + 1] = q[1]; arr[i + 2] = q[2];
      }
    }
  }

  /** All triangles as one flat-shaded, vertex-coloured geometry. `kind` filters glow/metal/base parts. */
  geometry(kind: 'all' | 'base' | 'glow' | 'metal' | 'earth' = 'all', tint?: (c: Color) => Color): BufferGeometry | null {
    const kindOf = (hex: string) => GLOW.has(hex) ? 'glow' : METAL.has(hex) ? 'metal' : this.earth.has(hex) ? 'earth' : 'base';
    const parts = [...this.g].filter(([hex]) => kind === 'all' || kindOf(hex) === kind);
    const size = parts.reduce((sum, [, arr]) => sum + arr.length, 0);
    if (!size) return null;
    // written straight into typed arrays: whole gardens are rebuilt with this while someone is playing
    const pos = new Float32Array(size), col = new Float32Array(size), nor = new Float32Array(size), c = new Color();
    let o = 0;
    for (const [hex, arr] of parts) {
      c.set(hex);
      if (tint) tint(c);
      pos.set(arr, o);
      const own = this.softly.get(hex);
      for (let i = 0; i < arr.length; i += 9, o += 9) {
        // tiny per-face shade jitter keeps the faceted look lively
        const j = 1 + (((i * 2654435761) >>> 0) % 1000 / 1000 - 0.5) * 0.035;
        const ax = arr[i + 3] - arr[i], ay = arr[i + 4] - arr[i + 1], az = arr[i + 5] - arr[i + 2];
        const bx = arr[i + 6] - arr[i], by = arr[i + 7] - arr[i + 1], bz = arr[i + 8] - arr[i + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const soft = own && lit(own, i) ? own : null;
        for (let v = o; v < o + 9; v += 3) {
          col[v] = c.r * j; col[v + 1] = c.g * j; col[v + 2] = c.b * j;
          if (soft) {
            const w = i + v - o, x = soft[w], y = soft[w + 1], z = soft[w + 2], k = SOFT_LENGTH / (Math.hypot(x, y, z) || 1);
            nor[v] = x * k; nor[v + 1] = y * k; nor[v + 2] = z * k;
          } else { nor[v] = nx / len; nor[v + 1] = ny / len; nor[v + 2] = nz / len; }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    return g;
  }

  /** Base + metal + glow meshes in a group (glow uses the given material so it can light up at night). */
  toGroup(opts: { glow?: Material; cast?: boolean; receive?: boolean } = {}): Group {
    const grp = new Group();
    const add = (geo: BufferGeometry | null, mat: Material) => {
      if (!geo) return;
      const m = new Mesh(geo, mat);
      m.castShadow = opts.cast ?? true; m.receiveShadow = opts.receive ?? true;
      grp.add(m);
    };
    add(this.geometry('base'), BASE_MAT);
    add(this.geometry('earth'), EARTH_MAT);
    add(this.geometry('metal'), METAL_MAT);
    add(this.geometry('glow'), opts.glow ?? GLOW_MAT);
    return grp;
  }
}

// Not `flatShading`: Geo already gives every facet its own normal, and foliage the softer light of its whole mass.
export const BASE_MAT = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.9, metalness: 0 });
export const EARTH_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: 0.95, metalness: 0 });
export const METAL_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: 0.48, metalness: 0.28 });
export const GLOW_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, roughness: 0.9, emissive: '#ffc477', emissiveIntensity: 0.35 });

/** Welds identical vertices (for smaller geometry when shading is flat anyway). */
export const weld = (g: BufferGeometry) => mergeVertices(g, 1e-5);

// ---------- props ----------
export function pottery(g: Geo, x: number, y: number, z: number, s = 1) {
  const p: [number, number][] = [[0, 0], [0.16, 0], [0.17, 0.04], [0.245, 0.34], [0.266, 0.35], [0.266, 0.41], [0.227, 0.41], [0.223, 0.35], [0.145, 0.065], [0, 0.065]];
  g.lathe(x, y, z, p.map(([r, h]) => [r * s, h * s]), P.terra, 16);
  g.lathe(x, y, z, [[0.266 * s, 0.35 * s], [0.275 * s, 0.36 * s], [0.275 * s, 0.39 * s], [0.266 * s, 0.41 * s]], P.terralight, 16);
  g.cyl([x, y + 0.325 * s, z], [x, y + 0.333 * s, z], 0.215 * s, P.soil3, 16);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI * 2) / 8;
    g.ell(x + 0.205 * s * Math.cos(a), y + 0.24 * s, z + 0.205 * s * Math.sin(a), 0.022 * s, 0.018 * s, 0.022 * s, P.terralight, 6, 3);
  }
}

export function barrel(g: Geo, x: number, y: number, z: number, s = 1) {
  const n = 14;
  const profile: [number, number][] = [[0.235, 0], [0.27, 0.08], [0.3, 0.29], [0.285, 0.47], [0.255, 0.55]].map(([r, h]) => [r * s, h * s]);
  for (let k = 0; k < n; k++) {
    const a = (k * Math.PI * 2) / n + 0.013, b = ((k + 1) * Math.PI * 2) / n - 0.013;
    const color = [P.wood, P.woodlight, P.woodmid][k % 3];
    for (let i = 0; i < profile.length - 1; i++) {
      const [r, h] = profile[i], [r2, h2] = profile[i + 1];
      g.quad([x + r * Math.cos(a), y + h, z + r * Math.sin(a)], [x + r2 * Math.cos(a), y + h2, z + r2 * Math.sin(a)], [x + r2 * Math.cos(b), y + h2, z + r2 * Math.sin(b)], [x + r * Math.cos(b), y + h, z + r * Math.sin(b)], color);
    }
    g.cyl([x + 0.254 * s * Math.cos(a), y + 0.54 * s, z + 0.254 * s * Math.sin(a)], [x + 0.254 * s * Math.cos(b), y + 0.54 * s, z + 0.254 * s * Math.sin(b)], 0.027 * s, P.woodlight, 5);
  }
  for (const [h, r] of [[0.1, 0.282], [0.42, 0.301]]) {
    g.lathe(x, y, z, [[(r - 0.015) * s, h * s], [(r + 0.008) * s, h * s], [(r + 0.008) * s, (h + 0.038) * s], [(r - 0.015) * s, (h + 0.038) * s]], P.metal, n);
    for (let k = 0; k < 7; k++) {
      const a = (k * Math.PI * 2) / 7;
      g.ell(x + (r + 0.01) * s * Math.cos(a), y + (h + 0.02) * s, z + (r + 0.01) * s * Math.sin(a), 0.015 * s, 0.015 * s, 0.015 * s, P.metal2, 5, 3);
    }
  }
  g.cyl([x, y + 0.48 * s, z], [x, y + 0.49 * s, z], 0.23 * s, P.soil3, 14);
}

export function mushroom(g: Geo, x: number, y: number, z: number, s = 0.13) {
  const cream = '#fbf0dc', cap = '#d8503a', shade = '#b93d30';
  g.lathe(x, y, z, [[s * 0.27, 0], [s * 0.2, s * 0.25], [s * 0.16, s * 0.95]], cream, 9);
  g.lathe(x, y, z, [[s * 0.17, s * 0.74], [s * 0.34, s * 0.6]], '#f1dfc2', 9); // the skirt left on the stem
  g.lathe(x, y + s, z, [[0, s * 0.62], [s * 0.34, s * 0.56], [s * 0.66, s * 0.38]], cap, 11);
  g.lathe(x, y + s, z, [[s * 0.66, s * 0.38], [s * 0.88, s * 0.14], [s * 0.92, -s * 0.05]], shade, 11);
  g.lathe(x, y + s, z, [[s * 0.92, -s * 0.05], [s * 0.5, -s * 0.03], [s * 0.15, -s * 0.1]], '#ead3b2', 11); // gills
  g.ell(x + s * 0.06, y + s * 1.61, z + s * 0.05, s * 0.13, s * 0.05, s * 0.13, cream, 6, 3);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.047 + 0.3, q = k % 2 ? 0.74 : 0.47, up = k % 2 ? 1.31 : 1.51, d = k % 2 ? 0.085 : 0.11;
    g.ell(x + Math.cos(a) * s * q, y + s * up, z + Math.sin(a) * s * q, s * d, s * d * 0.6, s * d, cream, 5, 3);
  }
}

export function wateringCan(g: Geo, x: number, y: number, z: number) {
  g.lathe(x, y, z, [[0, 0], [0.17, 0], [0.19, 0.05], [0.19, 0.33], [0.16, 0.39], [0.12, 0.4], [0.105, 0.4], [0.105, 0.35]], P.tin, 16);
  g.lathe(x, y, z, [[0.182, 0.025], [0.196, 0.035], [0.196, 0.058], [0.185, 0.065]], P.tin2, 16);
  g.cyl([x, y + 0.345, z], [x, y + 0.35, z], 0.104, P.metal, 14);
  g.tube(linspace(0, Math.PI, 13).map((a) => [x, y + 0.37 + 0.22 * Math.sin(a), z + 0.15 * Math.cos(a)] as V3), 0.022, P.tin2);
  g.tube(linspace(0, Math.PI, 13).map((a) => [x - 0.155 - 0.14 * Math.sin(a), y + 0.2 + 0.145 * Math.cos(a), z] as V3), 0.023, P.tin2);
  const a: V3 = [x + 0.12, y + 0.18, z], b: V3 = [x + 0.49, y + 0.46, z];
  g.cyl(a, b, 0.052, P.tin, 10, 0.036);
  const c = V(b), axis = new Vector3(0.37, 0.28, 0).normalize(), end = c.clone().addScaledVector(axis, 0.065);
  g.cyl(c.toArray() as V3, end.toArray() as V3, 0.052, P.tin2, 12, 0.094);
}

export function wheelbarrow(g: Geo, x: number, y: number, z: number) {
  // wheel: a lathed tyre turned on its side
  const m = g.mark();
  g.lathe(x, y + 0.22, z + 0.5, [[0.12, -0.045], [0.19, -0.045], [0.22, -0.02], [0.22, 0.02], [0.19, 0.045], [0.12, 0.045]], P.metal, 14);
  g.transformSince(m, ([vx, vy, vz]) => [x + vy - (y + 0.22), y + 0.22 + vx - x, vz]);
  g.cyl([x - 0.28, y + 0.22, z + 0.5], [x + 0.28, y + 0.22, z + 0.5], 0.035, P.metal, 8);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI * 2) / 8;
    g.cyl([x, y + 0.22, z + 0.5], [x, y + 0.22 + 0.16 * Math.cos(a), z + 0.5 + 0.16 * Math.sin(a)], 0.012, P.woodlight, 5);
  }
  for (const dx of [-0.24, 0.24]) {
    g.cyl([x + dx, y + 0.09, z - 0.18], [x + dx, y + 0.4, z - 0.05], 0.028, P.wood, 6);
    g.cyl([x + dx, y + 0.35, z + 0.44], [x + dx, y + 0.53, z - 0.78], 0.035, P.woodlight, 7);
  }
  g.box(x, y + 0.36, z, 0.62, 0.05, 0.72, P.wood);
  for (const side of [-1, 1]) for (let j = 0; j < 3; j++) g.box(x + side * 0.32, y + 0.41 + j * 0.075, z, 0.035, 0.063, 0.75, j % 2 ? P.woodlight : P.woodmid);
  for (const zz of [-0.38, 0.38]) g.box(x, y + 0.41, z + zz, 0.66, 0.22, 0.034, P.woodmid);
}

/** A cluster of four leaves around (x, y, z). */
export function foliage(g: Geo, r: Rand, x: number, y: number, z: number, w = 0.18, colors: readonly string[] = [P.leaf, P.leaf2, P.leaf3]) {
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI * 2) / 4 + r.random() * 0.3, rr = w * (0.9 + r.random() * 0.4);
    g.leaf([x, y - 0.16, z], [x + rr * Math.cos(a), y - 0.08 + r.random() * 0.16, z + rr * Math.sin(a)], w * 0.36, r.choice(colors));
  }
}

/** Height of the light in a garden lantern of size `h`. */
export const lanternGlowY = (h: number) => h * 1.35 - 0.15 * lampHead(h);
/** Small lamps have small heads: a slim post carrying its light, never a hut on a stump. */
const lampHead = (h: number) => Math.min(1.25, 0.42 + h * 0.5);

/** The glass box and cap alone, glass ending at `top`, for a lamp on a post of its own. */
export function lanternBox(g: Geo, x: number, top: number, z: number, k: number) {
  const box = 0.3 * k, dark = '#4a3128';
  g.box(x, top - box - 0.015 * k, z, 0.27 * k, 0.03 * k, 0.27 * k, dark);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cyl([x + sx * 0.1 * k, top - box, z + sz * 0.1 * k], [x + sx * 0.12 * k, top, z + sz * 0.12 * k], 0.013 * k, dark, 4);
  g.cyl([x, top - box + 0.012, z], [x, top - 0.005, z], 0.118 * k, P.window, 4, 0.142 * k);
  g.ell(x, top - box * 0.55, z, 0.055 * k, 0.085 * k, 0.055 * k, P.window2, 6, 4);
  g.box(x, top - 0.01, z, 0.31 * k, 0.03 * k, 0.31 * k, dark);
  g.lathe(x, top + 0.02 * k, z, [[0.245 * k, 0], [0.13 * k, 0.1 * k], [0.05 * k, 0.21 * k], [0, 0.24 * k]], P.roof2, 9);
  g.ell(x, top + 0.27 * k, z, 0.024 * k, 0.04 * k, 0.024 * k, P.gold, 5, 3);
}

/**
 * A garden lamp post: stepped foot, slim dark timber post with a collar and little brackets, a four-paned glass box
 * with a warm core and a red tiled cap with a brass finial. Glass parts glow. It stands about 1.6 × h tall.
 */
export function lantern(g: Geo, x: number, z: number, y = 0, h = 1.75) {
  const k = lampHead(h), top = y + h * 1.35, dark = '#4a3128', w = 0.105 * k, box = 0.3 * k;
  g.box(x, y, z, 0.24 * k, 0.05 * k, 0.24 * k, P.stone);
  g.box(x, y + 0.05 * k, z, 0.17 * k, 0.1 * k, 0.17 * k, dark);
  g.box(x, y, z, w, top - box - y, w, dark);
  g.box(x, top - box - 0.12 * k, z, 0.15 * k, 0.03 * k, 0.15 * k, P.wood);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.cyl([x + dx * w * 0.4, top - box - 0.13 * k, z + dz * w * 0.4], [x + dx * 0.11 * k, top - box - 0.01 * k, z + dz * 0.11 * k], 0.013 * k, dark, 4);
  lanternBox(g, x, top, z, k);
}
