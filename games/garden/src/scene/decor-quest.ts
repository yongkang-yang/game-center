// Rewards and in-garden quest objects for the second set of exploration quests: the old post box, the
// little rainbow arch, the golden-fruit tree and the message bottle, plus the things the quests leave lying
// in the garden (the dog's envelope, the heap of earth under the lighthouse, the rainbow after the rain, the
// golden fruit and its sprout, the bottle on the shore and in the pond). Built with the artisan kit, sized
// against the existing decorations (a lamp is ~1.6 tall, the old chest ~0.75 wide).
import { DoubleSide, Group, LatheGeometry, Material, Mesh, MeshStandardMaterial, Vector2 } from 'three';
import { Geo, Rand, P, foliage, linspace, type V3 } from './artisan';
import type { QuestMarkKind } from '../mysteries';

const POST = '#6f9a7c', POST2 = '#5c8569', POST_DARK = '#3f5c4a', BRASS = '#d1ab5c', RUST = '#a07a52';

/** A weathered green pillar post box on a stone foot: domed cap, a letter still stuck in the slot,
 *  a brass plate, rust freckles and ivy climbing from the grass. About 1 m tall. */
export function oldMailbox(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 13 + 7);
  g.lathe(0, 0, 0, [[0.25, 0], [0.25, 0.05], [0.21, 0.08], [0.2, 0.11], [0, 0.11]], P.stone2, 10);
  g.cyl([0, 0.11, 0], [0, 0.8, 0], 0.17, POST, 12);
  for (const y of [0.16, 0.74]) g.cyl([0, y, 0], [0, y + 0.04, 0], 0.182, POST2, 12);
  g.lathe(0, 0.8, 0, [[0.2, 0], [0.2, 0.035], [0.175, 0.08], [0.12, 0.14], [0.05, 0.17], [0, 0.175]], POST2, 12);
  g.ell(0, 0.99, 0, 0.035, 0.035, 0.035, BRASS, 7, 4);
  // the slot with its hood, and the corner of an unsent letter
  g.box(0, 0.6, 0.15, 0.17, 0.03, 0.05, POST_DARK);
  g.box(0, 0.635, 0.16, 0.21, 0.022, 0.05, POST2);
  g.box(0.025, 0.606, 0.18, 0.09, 0.012, 0.03, P.petalwhite);
  // brass plate and the door seam
  g.box(0, 0.38, 0.163, 0.13, 0.1, 0.018, BRASS);
  g.box(0, 0.42, 0.173, 0.09, 0.012, 0.006, '#8a6a33');
  g.box(0, 0.4, 0.174, 0.07, 0.01, 0.006, '#8a6a33');
  for (const y of [0.24, 0.52]) g.box(0, y, 0.166, 0.22, 0.008, 0.012, POST_DARK);
  // rust freckles
  for (let k = 0; k < 6; k++) {
    const front = k % 2 === 0, y = r.uniform(0.2, 0.75), s = r.uniform(0.018, 0.03);
    if (front) g.ell(r.uniform(-0.1, 0.1), y, 0.168, s, s * 0.8, 0.006, RUST, 6, 3);
    else g.ell(k % 4 === 1 ? 0.168 : -0.168, y, r.uniform(-0.1, 0.1), 0.006, s * 0.8, s, RUST, 6, 3);
  }
  // ivy up the left side, with a few tiny white flowers, and grass tufts at the foot
  const ivy: V3[] = [[-0.2, 0.08, 0.06], [-0.19, 0.25, 0.03], [-0.185, 0.42, -0.02], [-0.18, 0.56, 0.04], [-0.17, 0.66, 0.1]];
  g.tube(ivy, 0.008, P.leaf, 4);
  ivy.forEach(([x, y, z], i) => {
    g.leaf([x, y, z], [x - 0.07, y + 0.03, z + r.uniform(-0.07, 0.07)], 0.032, r.choice([P.leaf2, P.leaf3]));
    if (i % 2) g.ell(x - 0.03, y + 0.05, z + 0.04, 0.018, 0.012, 0.018, P.petalwhite, 6, 3);
  });
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + r.random(), x = Math.cos(a) * 0.27, z = Math.sin(a) * 0.25;
    g.leaf([x, 0, z], [x * 1.15, r.uniform(0.1, 0.18), z * 1.15], 0.03, r.choice([P.grass, P.grass2, P.leaf3]));
  }
  return g.toGroup({ glow, cast: true, receive: true });
}

const BANDS = ['#ef8a84', '#f4b36d', '#f8dc7c', '#a3d38c', '#8cc4ec', '#b5a1de'];
/** Rainbow bands as a half circle around (0, y0, 0) with outer radius `R`. */
function arc(g: Geo, R: number, y0: number, band: number, thick: number) {
  BANDS.forEach((c, i) => {
    const rad = R - i * band;
    g.tube(linspace(0, Math.PI, 17).map((a) => [Math.cos(a) * rad, y0 + Math.sin(a) * rad, 0] as V3), thick, c, 5);
  });
}
function cloud(g: Geo, r: Rand, x: number, y: number, s: number) {
  for (const [dx, dy, dz, k] of [[0, 0, 0, 1], [-0.55, -0.15, 0.1, 0.75], [0.55, -0.12, -0.05, 0.8], [0.15, 0.32, 0.05, 0.72], [-0.2, 0.05, -0.45, 0.7], [0.1, -0.1, 0.45, 0.72]] as const)
    g.ell(x + dx * s, y + dy * s, dz * s, s * k, s * k * 0.85, s * k, r.choice(['#fbf8f3', '#f1f4fa', '#fffdf8']), 7, 4);
}

/** One solid rainbow band: the ring sector between radii rIn and rOut around (0, y0), `d` deep, from angle 0 to PI. */
function bandArc(g: Geo, rIn: number, rOut: number, y0: number, d: number, color: string, n = 20) {
  const at = (r: number, a: number, z: number): V3 => [Math.cos(a) * r, y0 + Math.sin(a) * r, z];
  const as = linspace(0, Math.PI, n + 1), f = d / 2, b = -d / 2;
  for (let i = 0; i < n; i++) {
    const a0 = as[i], a1 = as[i + 1];
    g.quad(at(rIn, a0, f), at(rOut, a0, f), at(rOut, a1, f), at(rIn, a1, f), color);
    g.quad(at(rIn, a0, b), at(rIn, a1, b), at(rOut, a1, b), at(rOut, a0, b), color);
    g.quad(at(rOut, a0, f), at(rOut, a0, b), at(rOut, a1, b), at(rOut, a1, f), color);
    g.quad(at(rIn, a0, b), at(rIn, a0, f), at(rIn, a1, f), at(rIn, a1, b), color);
  }
  for (const a of [0, Math.PI]) g.quad(at(rIn, a, f), at(rIn, a, b), at(rOut, a, b), at(rOut, a, f), color);
}

/** A walk-through garden arch: two pairs of slim cream-painted posts on pale stone feet carrying a deep,
 *  rounded arch of soft pastel rainbow bands with a cream rim, a flowering vine climbing the posts and a little
 *  cloud tuft at each foot. About 1.95 tall and 1.4 wide, like the rose arch. */
export function rainbowArch(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 17 + 3);
  const PAINT = '#f6ecda', PAINT2 = '#e4d6bf', HW = 0.56, TOP = 1.2, PZ = 0.08, SPRING = TOP + 0.06;
  for (const sx of [-1, 1]) {
    const x = sx * HW;
    // a pale stone foot, the two posts with rungs and criss-cross lattice, and a capital the arch springs from
    g.box(x, 0, 0, 0.28, 0.05, 0.32, P.stone2);
    g.box(x, 0.05, 0, 0.22, 0.035, 0.26, P.stone);
    for (const z of [-PZ, PZ]) g.box(x, 0.08, z, 0.085, TOP - 0.08, 0.085, PAINT);
    for (const y of [0.16, 0.5, 0.84]) g.box(x, y, 0, 0.05, 0.035, PZ * 2 + 0.04, PAINT2);
    for (const y0 of [0.195, 0.535, 0.875]) {
      g.cyl([x, y0, -PZ], [x, y0 + 0.3, PZ], 0.012, PAINT2, 4);
      g.cyl([x, y0, PZ], [x, y0 + 0.3, -PZ], 0.012, PAINT2, 4);
    }
    g.box(x, TOP, 0, 0.15, 0.035, 0.26, PAINT2);
    g.box(x, TOP + 0.035, 0, 0.3, 0.025, 0.28, PAINT);
    // a soft cloud tuft wrapped round the foot
    for (const [dx, dy, dz, k] of [[0.15, 0.08, 0.11, 1], [0.2, 0.07, -0.1, 0.9], [0.0, 0.06, 0.2, 0.8], [0.1, 0.2, 0.04, 0.75], [-0.13, 0.05, 0.16, 0.6]] as const)
      g.ell(x + sx * dx, dy, dz, 0.15 * k, 0.11 * k, 0.14 * k, r.choice(['#fbf8f3', '#f3f5fb', '#fffdf8']), 10, 6);
  }
  // the arch: six deep pastel bands under a cream rim
  const rIn = HW - 0.13, band = 0.26 / BANDS.length, D = 0.2;
  BANDS.forEach((c, i) => bandArc(g, HW + 0.13 - (i + 1) * band, HW + 0.13 - i * band, SPRING, D - (i % 2) * 0.016, c));
  bandArc(g, HW + 0.13, HW + 0.155, SPRING, D + 0.03, PAINT);
  bandArc(g, rIn - 0.018, rIn, SPRING, D + 0.02, PAINT2);
  // a flowering vine climbing the left posts and over the shoulder, and a shorter one on the right
  const flower = (x: number, y: number, z: number, s: number, col: string) => {
    for (let k = 0; k < 5; k++) g.petal([x, y, z], k * 1.256 + r.random(), 0.04 * s, 0.026 * s, col, 0.02 * s, 0.008);
    g.ell(x, y + 0.012, z, 0.014 * s, 0.012 * s, 0.014 * s, '#f6c95a', 6, 3);
  };
  const cols = ['#f4a7b0', P.petalwhite, '#c9b3f2', '#f8dc7c'];
  const vine = (sx: number, top: number, over: boolean) => {
    const path: V3[] = linspace(0.1, top, 11).map((y, i) => [sx * (HW + Math.sin(i * 1.9) * 0.06), y, Math.cos(i * 1.9) * (PZ + 0.04)] as V3);
    if (over) path.push(...linspace(0.1, 0.75, 5).map((t, i) => { const a = sx < 0 ? Math.PI - t : t, rr = HW + 0.17; return [Math.cos(a) * rr, SPRING + Math.sin(a) * rr, (i % 2 ? 1 : -1) * 0.07] as V3; }));
    g.tube(path, 0.012, '#5f7f3e', 4);
    path.forEach(([x, y, z], i) => {
      for (let k = 0; k < 3; k++) { const a = r.random() * Math.PI * 2; g.leaf([x, y, z], [x + Math.cos(a) * 0.11, y + r.uniform(-0.03, 0.06), z + Math.sin(a) * 0.11], 0.045, r.choice([P.leaf, P.leaf2, P.leaf3])); }
      if (i % 2 === 1) flower(x + sx * 0.04, y + 0.02, z + (z > 0 ? 0.04 : -0.04), r.uniform(1.5, 1.8), cols[(i >> 1) % cols.length]);
    });
  };
  vine(-1, TOP, true);
  vine(1, 0.95, false);
  // grass tufts round the feet
  for (let k = 0; k < 10; k++) {
    const sx = k % 2 ? 1 : -1, a = r.random() * Math.PI * 2, x = sx * HW + Math.cos(a) * 0.2, z = Math.sin(a) * 0.2;
    g.leaf([x, 0, z], [x + Math.cos(a) * 0.05, r.uniform(0.08, 0.15), z + Math.sin(a) * 0.05], 0.025, r.choice([P.grass, P.grass2, P.leaf3]));
  }
  return g.toGroup({ glow, cast: true, receive: true });
}

const GOLD_LEAVES = ['#f2c14e', '#e8ad3a', '#f7d774', '#dca13a'];
const FRUIT_MAT = new MeshStandardMaterial({ color: '#ffcf3f', emissive: '#ffae2a', emissiveIntensity: 0.3, roughness: 0.45, metalness: 0.15, flatShading: true });
function fruit(at: V3, s = 1) {
  const m = new Mesh(FRUIT_SHAPE, FRUIT_MAT);
  m.position.set(...at); m.scale.setScalar(s); m.castShadow = true;
  return m;
}
const FRUIT_SHAPE = new LatheGeometry([[0, -0.05], [0.035, -0.045], [0.052, -0.015], [0.05, 0.02], [0.03, 0.045], [0.008, 0.05], [0, 0.048]].map(([x, y]) => new Vector2(x, y)), 8);

/** A small tree with a crown of golden leaves in a few rounded masses and little golden fruit hanging
 *  from it, on a mossy root mound. About 1.4 tall: smaller than the shop trees. */
export function goldenTree(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 19 + 11);
  const BARK = '#94643f', BARK2 = '#a8754a';
  // a low mossy root mound, a few soft lumps rather than one flat disc
  g.ell(0, 0.0, 0, 0.27, 0.07, 0.25, P.grass3, 8, 3);
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.8; g.ell(Math.cos(a) * 0.18, 0.0, Math.sin(a) * 0.17, 0.1, 0.045, 0.09, r.choice([P.grass, P.grass3, P.lip]), 6, 3); }
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.3; g.cyl([0, 0.1, 0], [Math.cos(a) * 0.22, 0.01, Math.sin(a) * 0.2], 0.035, BARK, 5, 0.012); }
  const trunk: V3[] = linspace(0, 1, 6).map((t) => [Math.sin(t * 2.6) * 0.04, t * 0.72, Math.cos(t * 2.2) * 0.03 - 0.03] as V3);
  for (let i = 0; i < trunk.length - 1; i++) g.cyl(trunk[i], trunk[i + 1], 0.075 * (1 - i / 7), i % 2 ? BARK : BARK2, 7, 0.075 * (1 - (i + 1) / 7));
  const top = trunk[trunk.length - 1];
  for (const [dx, dz] of [[-0.22, 0.05], [0.22, -0.04], [0.02, 0.2]] as const) g.cyl([top[0], top[1] - 0.12, top[2]], [top[0] + dx, top[1] + 0.12, top[2] + dz], 0.03, BARK, 5, 0.018);
  // the crown: one big rounded mass and four smaller ones, each faceted and gently shaded
  const masses: [number, number, number, number][] = [[0, 1.0, 0, 0.36], [-0.27, 0.9, 0.06, 0.24], [0.28, 0.92, -0.05, 0.25], [0.04, 0.88, 0.26, 0.22], [-0.04, 1.2, -0.1, 0.22]];
  masses.forEach(([x, y, z, s], i) => g.ell(x, y, z, s, s * 0.82, s, GOLD_LEAVES[i % GOLD_LEAVES.length], 8, 5));
  for (let k = 0; k < 7; k++) { const [x, y, z, s] = r.choice(masses), a = r.random() * Math.PI * 2; foliage(g, r, x + Math.cos(a) * s * 0.8, y + r.uniform(-0.05, 0.12), z + Math.sin(a) * s * 0.8, 0.12, GOLD_LEAVES); }
  const out = g.toGroup({ glow, cast: true, receive: true });
  for (const [x, y, z] of [[-0.3, 0.72, 0.18], [0.3, 0.74, 0.16], [0.08, 0.7, 0.32], [-0.12, 0.76, -0.28], [0.34, 0.8, -0.2]] as V3[]) out.add(fruit([x, y, z]));
  for (const [x, z] of [[0.26, 0.24], [-0.2, 0.28]] as const) out.add(fruit([x, 0.05, z], 0.9));
  return out;
}

export const GLASS = new MeshStandardMaterial({ color: '#cdeee6', roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.5, flatShading: true, side: DoubleSide, depthWrite: false });
// Bottle profile standing on y = 0: body, shoulder and neck (height 0.4, body radius 0.11).
const BOTTLE_SHAPE = new LatheGeometry([[0, 0], [0.095, 0], [0.11, 0.02], [0.11, 0.22], [0.095, 0.27], [0.05, 0.31], [0.04, 0.34], [0.045, 0.37], [0.04, 0.38]].map(([x, y]) => new Vector2(x, y)), 10);
/** A glass bottle with a cork and, unless it is still empty, a rolled note tied with red string:
 *  standing, as a group around y = 0. */
function bottle(seed: number, s = 1, note = true): Group {
  const g = new Geo(), r = new Rand(seed);
  g.cyl([0, 0.37 * s, 0], [0, 0.43 * s, 0], 0.036 * s, P.woodlight, 7, 0.042 * s);
  if (note) {
    g.cyl([0.0, 0.05 * s, 0], [0.0, 0.26 * s, 0], 0.035 * s, P.petalwhite, 8);
    g.cyl([0, 0.14 * s, 0], [0, 0.165 * s, 0], 0.038 * s, '#c8463c', 8);
    g.ell(0.02 * s, 0.2 * s, 0.03 * s, 0.012 * s, 0.03 * s, 0.003 * s, r.choice(['#e8d8b6', '#f1e4c8']), 5, 3);
  }
  const grp = g.toGroup({ cast: true, receive: false });
  const glass = new Mesh(BOTTLE_SHAPE, GLASS);
  glass.scale.setScalar(s); glass.renderOrder = 2;
  grp.add(glass);
  return grp;
}

/** The two of you's message bottle, kept upright on a slice of driftwood with a few shells and pebbles. ~0.55 tall. */
export function glassBottle(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 23 + 5);
  const DRIFT = '#c2b29a', DRIFT2 = '#a9987f';
  g.lathe(0, 0, 0, [[0.3, 0], [0.31, 0.04], [0.29, 0.08], [0, 0.085]], DRIFT, 9);
  g.lathe(0, 0.085, 0, [[0.27, 0], [0.18, 0.004], [0.09, 0.006], [0, 0.006]], DRIFT2, 9);
  // a sprig of driftwood curling round the back
  g.tube([[-0.28, 0.05, -0.1], [-0.18, 0.12, -0.24], [0.02, 0.16, -0.28], [0.2, 0.12, -0.2]], 0.025, DRIFT2, 5);
  for (const [x, z, c] of [[0.2, 0.14, '#f6d7c8'], [-0.17, 0.17, '#f3ece0'], [0.05, 0.24, '#e9c5b5']] as const) {
    for (let k = 0; k < 4; k++) g.petal([x, 0.09, z], k * 0.5 - 0.75, 0.05, 0.03, c, 0.02, 0.004);
  }
  for (let k = 0; k < 4; k++) { const a = k * 1.4 + 0.6; g.ell(Math.cos(a) * 0.22, 0.1, Math.sin(a) * 0.2, 0.03, 0.022, 0.028, r.choice([P.stone, P.rock2, P.stone2]), 6, 3); }
  const out = g.toGroup({ glow, cast: true, receive: true });
  const b = bottle(seed, 1.15); b.position.y = 0.085; b.rotation.z = 0.08;
  out.add(b);
  return out;
}

const RAINBOW_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.12, transparent: true, opacity: 0.93, depthWrite: false });

/** The things a quest leaves lying in the garden. Ground objects stand on y = 0, facing +z. */
export function questObjectModel(kind: QuestMarkKind, seed = 1): Group {
  const g = new Geo(), r = new Rand(seed * 29 + 1);
  switch (kind) {
    case 'envelope': {
      // an old envelope, a little crumpled, with a cracked red wax seal
      g.box(0, 0, 0, 0.32, 0.018, 0.22, '#f1e3c0', 0.25);
      const c = Math.cos(0.25), s = Math.sin(0.25), rot = (x: number, z: number): V3 => [x * c + z * s, 0.02, -x * s + z * c];
      g.tri(rot(-0.16, -0.11), rot(0.16, -0.11), rot(0, 0.02), '#e3cf9f');
      g.ell(...rot(0, 0.0), 0.035, 0.012, 0.035, '#b8433a', 7, 3);
      g.ell(0.18, 0.006, 0.1, 0.05, 0.01, 0.03, P.grass2, 6, 3);
      return g.toGroup({ cast: true, receive: true });
    }
    case 'letter_mound': {
      // a heap of loose earth with the green top of something old showing
      g.ell(0, 0.01, 0, 0.42, 0.16, 0.34, P.soil2, 9, 4);
      for (let k = 0; k < 8; k++) g.ell(r.uniform(-0.3, 0.3), 0.08, r.uniform(-0.24, 0.24), r.uniform(0.04, 0.08), 0.035, r.uniform(0.04, 0.07), r.choice([P.soil, P.soil2, '#8a6a45']), 6, 3);
      g.lathe(0.12, 0.11, -0.02, [[0.1, 0], [0.085, 0.04], [0.05, 0.07], [0, 0.08]], POST2, 9);
      return g.toGroup({ cast: true, receive: true });
    }
    case 'rainbow': {
      // the rainbow after the rain: bigger, softly lit bands rising out of two clouds on the island's edge
      const a = new Geo();
      arc(a, 1.25, 0.25, 0.11, 0.065);
      const bands = a.geometry('all')!;
      const grp = new Group();
      const m = new Mesh(bands, RAINBOW_MAT); m.renderOrder = 3;
      grp.add(m);
      for (const s of [-1, 1]) cloud(g, r, s * 0.98, 0.22, 0.3);
      grp.add(...g.toGroup({ cast: false, receive: true }).children);
      return grp;
    }
    case 'golden_fruit': {
      const grp = new Group();
      g.ell(0, 0.005, 0, 0.16, 0.01, 0.14, P.leaf3, 7, 3);
      g.cyl([0, 0.1, 0], [0.01, 0.15, 0], 0.008, P.wooddark, 4);
      g.leaf([0.01, 0.14, 0], [0.09, 0.17, 0.03], 0.035, P.leaf2);
      grp.add(...g.toGroup({ cast: true, receive: true }).children, fruit([0, 0.055, 0], 1.6));
      return grp;
    }
    case 'golden_sprout': {
      g.ell(0, 0.01, 0, 0.17, 0.05, 0.15, P.soil2, 8, 3);
      g.cyl([0, 0.03, 0], [0.01, 0.2, 0], 0.012, '#9a7a3a', 5);
      for (const [x, y, z] of [[0.09, 0.22, 0.02], [-0.08, 0.2, 0.03], [0.01, 0.27, -0.07]] as V3[]) g.leaf([0.01, 0.17, 0], [x, y, z], 0.045, r.choice(GOLD_LEAVES));
      const grp = g.toGroup({ cast: true, receive: true });
      grp.add(fruit([0.01, 0.23, 0], 0.55));
      return grp;
    }
    case 'bottle': case 'drift_bottle': {
      // lying on its side (on the sand, or afloat with its neck up out of the water)
      // the shore bottle is still empty; the drifting one carries a note
      const b = bottle(seed, kind === 'drift_bottle' ? 1.25 : 1, kind === 'drift_bottle');
      b.rotation.z = Math.PI / 2 - (kind === 'drift_bottle' ? 0.35 : 0.08);
      b.position.set(0.2, kind === 'drift_bottle' ? 0.0 : 0.11, 0);
      const grp = new Group(); grp.add(b);
      if (kind === 'bottle') { g.ell(0, 0.005, 0, 0.3, 0.02, 0.2, '#e9dcb6', 8, 3); grp.add(...g.toGroup({ cast: false, receive: true }).children); }
      return grp;
    }
  }
}
