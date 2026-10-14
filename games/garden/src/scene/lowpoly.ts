// Low-poly building blocks: every part is flat-shaded geometry with per-face vertex colours (a touch of
// random shade per face gives the faceted, hand-made look), merged into a few meshes for speed.
import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Euler, Vector3, Quaternion } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tmp = new Color();
/** Non-indexed copy of `g` painted `color`, each face shaded by up to ±`vary`. */
export function paint(g: BufferGeometry, color: Color | string | number, vary = 0.06, r: Rng = Math.random): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g.clone();
  if (g !== geo) g.dispose();
  geo.deleteAttribute('uv');
  const n = geo.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  const base = color instanceof Color ? color : new Color(color);
  for (let f = 0; f < n; f += 3) {
    const k = 1 + (r() * 2 - 1) * vary;
    tmp.copy(base).multiplyScalar(k);
    for (let v = 0; v < 3; v++) { cols[(f + v) * 3] = tmp.r; cols[(f + v) * 3 + 1] = tmp.g; cols[(f + v) * 3 + 2] = tmp.b; }
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  return geo;
}

/** Moves each vertex by up to `amt` in random directions (shared positions move together). */
export function jitter(g: BufferGeometry, amt: number, r: Rng, keepY = false): BufferGeometry {
  const pos = g.getAttribute('position');
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) { d = [(r() - 0.5) * 2 * amt, keepY ? 0 : (r() - 0.5) * 2 * amt, (r() - 0.5) * 2 * amt]; seen.set(key, d); }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  pos.needsUpdate = true;
  return g;
}

const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), p = new Vector3();
/** Positions, rotates (XYZ euler) and scales a geometry in place. */
export function place(g: BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: number | [number, number, number] = 1): BufferGeometry {
  e.set(rot[0], rot[1], rot[2], 'YXZ');
  q.setFromEuler(e);
  if (typeof scale === 'number') s.set(scale, scale, scale); else s.set(...scale);
  p.set(...pos);
  m4.compose(p, q, s);
  g.applyMatrix4(m4);
  return g;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const ok = parts.filter((g) => g.getAttribute('position').count > 0);
  for (const g of ok) {
    if (g.index) { const n = g.toNonIndexed(); g.copy(n); n.dispose(); }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
  }
  const out = mergeGeometries(ok, false)!;
  for (const g of parts) g.dispose();
  out.computeVertexNormals();
  return out;
}

/** A leaf/petal shape: a folded diamond from the origin along +Y, `w` wide, curling by `curl` toward +Z at the tip. */
export function blade(len: number, w: number, curl = 0, fold = 0.25, widest = 0.4): BufferGeometry {
  const g = new BufferGeometry();
  const z = (y: number) => curl * (y / len) * (y / len) * len;
  const mid = len * widest, ridge = w * fold;
  const P = {
    base: [0, 0, 0], l: [-w / 2, mid, z(mid) + ridge * 0.2], r: [w / 2, mid, z(mid) + ridge * 0.2],
    c: [0, mid, z(mid) - ridge], l2: [-w * 0.28, len * 0.78, z(len * 0.78)], r2: [w * 0.28, len * 0.78, z(len * 0.78)],
    c2: [0, len * 0.78, z(len * 0.78) - ridge * 0.6], tip: [0, len, z(len)],
  } as Record<string, number[]>;
  const tris = [
    ['base', 'c', 'l'], ['base', 'r', 'c'], ['l', 'c', 'c2'], ['l', 'c2', 'l2'], ['c', 'r', 'r2'], ['c', 'r2', 'c2'],
    ['l2', 'c2', 'tip'], ['c2', 'r2', 'tip'],
  ];
  const arr: number[] = [];
  for (const t of tris) for (const k of t) arr.push(...P[k]);
  g.setAttribute('position', new Float32BufferAttribute(arr, 3));
  g.computeVertexNormals();
  return g;
}

/** Bends a vertical (along +Y, base at 0) geometry sideways: x += amt * (y/h)^2. */
export function bend(g: BufferGeometry, h: number, ax: number, az = 0): BufferGeometry {
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, pos.getY(i)) / h;
    pos.setX(i, pos.getX(i) + ax * t * t);
    pos.setZ(i, pos.getZ(i) + az * t * t);
  }
  pos.needsUpdate = true;
  return g;
}
