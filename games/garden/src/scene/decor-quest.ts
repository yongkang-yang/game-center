// Rewards and in-garden quest objects for the second set of exploration quests: the old post box, the
// little rainbow arch, the golden-fruit tree and the message bottle, plus the things the quests leave lying
// in the garden (the dog's envelope, the heap of earth under the lighthouse, the rainbow after the rain, the
// golden fruit and its sprout, the bottle on the shore and in the pond). Built with the artisan kit, sized
// against the existing decorations (a lamp is ~1.6 tall, the old chest ~0.75 wide).
import { DoubleSide, Group, LatheGeometry, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector2 } from 'three';
import { Geo, Rand, P, linspace, type V3 } from './artisan';
import { leafRamp, lobe } from './scenery';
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
const FRUIT_MAT = new MeshStandardMaterial({ color: '#ffc02e', emissive: '#ff9a1f', emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.3, flatShading: true });
function fruit(at: V3, s = 1) {
  const m = new Mesh(FRUIT_SHAPE, FRUIT_MAT);
  m.position.set(...at); m.scale.setScalar(s); m.castShadow = true; m.userData.shared = true;
  return m;
}
const FRUIT_SHAPE = new LatheGeometry([[0, -0.05], [0.035, -0.045], [0.052, -0.015], [0.05, 0.02], [0.03, 0.045], [0.008, 0.05], [0, 0.048]].map(([x, y]) => new Vector2(x, y)), 8);

/** A small golden-fruit tree in the style of the garden's broadleaf trees: a gently curved, tapering trunk
 *  that forks into a few limbs, a rounded crown of soft shaded lobes in gold and amber with a couple of warm
 *  green ones tucked underneath, shiny golden fruit hanging from short stalks under the crown, and low
 *  moss and grass tufts at the foot that melt into the lawn. About 1.65 tall: well under a grown garden tree. */
export function goldenTree(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 19 + 11);
  const BARK = P.wood, BARK2 = P.wooddark;
  // mossy foot: a few low, half-buried lumps and grass blades, no disc
  const moss = leafRamp(P.grass3);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.26 + r.uniform(-0.2, 0.2), d = r.uniform(0.1, 0.17), s = r.uniform(0.09, 0.13);
    lobe(g, r, [Math.cos(a) * d, -0.025, Math.sin(a) * d], [s, s * 0.45, s * 0.9], moss, false, 0.06, 0.82, true);
  }
  for (let k = 0; k < 12; k++) {
    const a = r.random() * Math.PI * 2, d = r.uniform(0.14, 0.27), x = Math.cos(a) * d, z = Math.sin(a) * d;
    g.leaf([x, 0, z], [x * 1.2, r.uniform(0.07, 0.14), z * 1.2], 0.022, r.choice([P.grass, P.grass2, P.leaf3]));
  }
  // root flares and a curved trunk that thins as it rises
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.45; g.cyl([0, 0.13, 0], [Math.cos(a) * 0.15, 0.0, Math.sin(a) * 0.14], 0.045, BARK2, 5, 0.016); }
  const trunk: V3[] = linspace(0, 1, 6).map((t) => [Math.sin(t * 2.2) * 0.07, t * 0.78, -Math.sin(t * 1.7) * 0.03] as V3);
  const rad = (t: number) => 0.082 - t * 0.042;
  for (let i = 0; i < trunk.length - 1; i++) g.cyl(trunk[i], trunk[i + 1], rad(i / 5), i % 2 ? BARK : BARK2, 8, rad((i + 1) / 5));
  const top = trunk[trunk.length - 1], fork = trunk[3];
  // three limbs reaching into the crown, one low side branch
  const limbs: [V3, V3][] = [[top, [-0.26, 1.06, 0.08]], [top, [0.24, 1.1, -0.06]], [top, [0.04, 1.2, 0.2]], [fork, [-0.22, 0.86, -0.14]]];
  for (const [a, b] of limbs) {
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.03, (a[2] + b[2]) / 2];
    g.cyl(a, mid, 0.036, BARK, 6, 0.028); g.cyl(mid, b, 0.028, BARK, 6, 0.016);
  }
  // the crown: a lower ring of lobes, a smaller upper ring and a top lobe; golds and ambers with warm greens below
  const GOLDS = ['#e3b847', '#ecc65a', '#d6a63c', '#e8bd4c'], GREENS = ['#a2a843', '#8f9f40'];
  type L = [number, number, number, number, string];
  const lobes: L[] = [];
  const ph = r.uniform(0, 1);
  for (let k = 0; k < 6; k++) {
    const a = ((k + ph) / 6) * Math.PI * 2, green = k % 3 === 1;
    const d = r.uniform(0.33, 0.39) * (green ? 0.85 : 1), s = r.uniform(0.22, 0.26) * (green ? 0.88 : 1);
    lobes.push([Math.cos(a) * d, 1.03 + r.uniform(-0.05, 0.05) - (green ? 0.05 : 0), Math.sin(a) * d * 0.9, s, green ? GREENS[k % 2] : GOLDS[k % GOLDS.length]]);
  }
  for (let k = 0; k < 3; k++) {
    const a = ((k + ph + 0.5) / 3) * Math.PI * 2, s = r.uniform(0.23, 0.27);
    lobes.push([Math.cos(a) * 0.17, 1.28 + r.uniform(-0.03, 0.03), Math.sin(a) * 0.15, s, GOLDS[(k + 1) % GOLDS.length]]);
  }
  lobes.push([0.0, 1.44, 0.0, 0.2, '#e8c255']);
  for (const [x, y, z, s, c] of lobes) lobe(g, r, [x, y, z], [s, s * 0.84, s], leafRamp(c), false, 0.05);
  const out = g.toGroup({ glow, cast: true, receive: true });
  // golden fruit: some tucked into the sides of the crown, a few hanging on short stalks below it,
  // and one fallen in the grass
  const stalks = new Geo();
  lobes.slice(0, 9).forEach(([x, y, z, s], i) => {
    const len = Math.hypot(x, z) || 1, base = Math.atan2(z, x);
    const a = base + r.uniform(-0.6, 0.6), el = r.uniform(-0.55, 0.25);
    const fx = x + Math.cos(a) * Math.cos(el) * s * 0.98, fz = z + Math.sin(a) * Math.cos(el) * s * 0.98, fy = y + Math.sin(el) * s * 0.84;
    if (len > 0.05) out.add(fruit([fx, fy, fz], r.uniform(0.85, 1.0)));
    if (i < 6 && i % 2 === 0) {
      const t = r.uniform(-0.5, 0.5), hx = x + Math.cos(base + t) * s * 0.7, hz = z + Math.sin(base + t) * s * 0.7, hy = y - s * 0.5, drop = r.uniform(0.02, 0.06);
      stalks.cyl([hx, hy + 0.04, hz], [hx, hy - 0.03 - drop, hz], 0.006, P.wooddark, 4);
      out.add(fruit([hx, hy - 0.075 - drop, hz], r.uniform(0.95, 1.08)));
    }
  });
  out.add(...stalks.toGroup({ cast: false, receive: false }).children);
  out.add(fruit([0.22, 0.045, 0.2], 0.95));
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
  glass.scale.setScalar(s); glass.renderOrder = 2; glass.userData.shared = true;
  grp.add(glass);
  return grp;
}

/** The two of you's message bottle, kept upright on a slice of driftwood with a few shells and pebbles.
 *  About 0.36 tall and 0.38 across: smaller than the watering can. */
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
  const inner = g.toGroup({ glow, cast: true, receive: true });
  const b = bottle(seed, 1.15); b.position.y = 0.085; b.rotation.z = 0.08;
  inner.add(b);
  // modelled at the old size, shown as a small tabletop-scale ornament beside the watering can
  inner.scale.setScalar(0.62);
  const out = new Group(); out.add(inner);
  return out;
}

/** Draws nothing but still catches taps (picking skips only invisible objects). */
const HIT_MAT = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
const RAINBOW_MAT = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.12, transparent: true, opacity: 0.93, depthWrite: false });
function hitSphere(r: number, x = 0, y = 0.08, z = 0) {
  const hit = new Mesh(new SphereGeometry(r, 8, 6), HIT_MAT);
  hit.position.set(x, y, z);
  return hit;
}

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
      const grp = g.toGroup({ cast: true, receive: true });
      grp.add(hitSphere(0.24, 0, 0.08, 0));
      return grp;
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
      grp.add(...g.toGroup({ cast: true, receive: true }).children, fruit([0, 0.055, 0], 1.6), hitSphere(0.22, 0, 0.1, 0));
      return grp;
    }
    case 'golden_sprout': {
      // a soft mound of fresh earth with a tuft of moss, and a little curved stem with the golden tree's
      // gold and warm-green leaves and its first tiny fruit
      lobe(g, r, [0, -0.03, 0], [0.17, 0.07, 0.15], leafRamp(P.soil), false, 0.08, 0.82, true);
      for (const [x, z] of [[0.13, 0.06], [-0.1, 0.1]] as const) lobe(g, r, [x, -0.01, z], [0.06, 0.03, 0.05], leafRamp(P.grass3), false, 0.06, 0.82, true);
      const stem: V3[] = [[0, 0.02, 0], [0.012, 0.1, 0], [0.004, 0.17, 0.006], [0.014, 0.22, 0]];
      g.tube(stem, 0.011, P.wood, 5);
      const SPROUT_LEAVES = [GOLD_LEAVES[0], '#a2a843', GOLD_LEAVES[1], GOLD_LEAVES[3]];
      ([[0.1, 0.21, 0.02], [-0.09, 0.19, 0.03], [0.02, 0.27, -0.08], [-0.03, 0.25, 0.09]] as V3[]).forEach((tip, i) =>
        g.leaf(i < 2 ? stem[2] : stem[3], tip, 0.045, SPROUT_LEAVES[i]));
      const grp = g.toGroup({ cast: true, receive: true });
      grp.add(fruit([0.014, 0.245, 0], 0.55), hitSphere(0.24, 0, 0.14, 0));
      return grp;
    }
    case 'bottle': case 'drift_bottle': {
      // lying on its side (on the sand, or afloat with its neck up out of the water), a little smaller than
      // a pond fish; the shore bottle is still empty, the drifting one carries a note
      const drift = kind === 'drift_bottle', s = drift ? 0.72 : 0.6;
      const b = bottle(seed, s, drift);
      b.rotation.z = Math.PI / 2 - (drift ? 0.35 : 0.08);
      // the drifting bottle keeps its underside where the larger one floated, so it still sits in the water
      b.position.set(0.2 * s / 1.25, drift ? -0.05 : 0.11 * s, 0);
      const grp = new Group(); grp.add(b);
      if (!drift) { g.ell(0, 0.005, 0, 0.2, 0.015, 0.13, '#e9dcb6', 8, 3); grp.add(...g.toGroup({ cast: false, receive: true }).children); }
      // an unseen, generous tap target around the small bottle
      grp.add(hitSphere(drift ? 0.24 : 0.2, drift ? -0.03 : -0.05, drift ? 0.0 : 0.06, 0));
      return grp;
    }
  }
}
