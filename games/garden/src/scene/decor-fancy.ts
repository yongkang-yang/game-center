// The showpiece decorations: mystery rewards (the old chest, the twin-star lamp, the crystal tree) and the
// rose arch. Built with the artisan kit so they sit naturally next to the cottage and props; glowing parts
// use the lantern colours (and a couple of own emissive materials) so they come alive at dusk.
import {
  ExtrudeGeometry, Group, Material, Mesh, MeshStandardMaterial, OctahedronGeometry, CylinderGeometry, ConeGeometry, Shape,
} from 'three';
import { Geo, Rand, P, foliage, linspace, type V3 } from './artisan';

const BRONZE = '#b8904a', BRONZE2 = '#d9b45a', BRONZE_DARK = '#7d5f32';

/** A rounded old sea chest: banded planks, a domed lid, bronze corners and a leaf-shaped lock,
 *  ivy creeping up one side, and a warm light leaking from under the lid. */
export function ancientChest(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 7 + 3);
  const W = 0.74, D = 0.48, H = 0.38, cx = 0, cz = 0;
  // feet and planked body
  for (const x of [-W / 2 + 0.06, W / 2 - 0.06]) for (const z of [-D / 2 + 0.06, D / 2 - 0.06]) g.ell(x, 0.03, z, 0.06, 0.045, 0.06, BRONZE_DARK, 7, 3);
  const planks = ['#6e4630', '#7d5137', '#6a432e'];
  for (let i = 0; i < 3; i++) g.box(cx, 0.04 + i * (H / 3), cz, W, H / 3 - 0.008, D, planks[i]);
  // a seam of warm light under the lid (glows at night)
  g.box(cx, 0.04 + H - 0.012, cz, W - 0.03, 0.02, D - 0.03, P.window);
  // domed lid along x, with plank lines
  const lidY = 0.04 + H;
  g.cyl([-W / 2, lidY, 0], [W / 2, lidY, 0], D / 2, '#8a5a3a', 12);
  for (const a of linspace(0.35, Math.PI - 0.35, 4)) g.cyl([-W / 2 - 0.002, lidY + Math.sin(a) * (D / 2 + 0.002), Math.cos(a) * (D / 2 + 0.002)], [W / 2 + 0.002, lidY + Math.sin(a) * (D / 2 + 0.002), Math.cos(a) * (D / 2 + 0.002)], 0.006, '#5b3a28', 3);
  // bronze bands over the lid and down the body, corner caps, rivets
  for (const x of [-0.23, 0.23]) {
    g.cyl([x - 0.03, lidY, 0], [x + 0.03, lidY, 0], D / 2 + 0.014, BRONZE, 14);
    for (const z of [-D / 2 - 0.006, D / 2 + 0.006 - 0.012]) g.box(x, 0.04, z + 0.006, 0.06, H, 0.012, BRONZE);
    for (const y of [0.12, 0.3]) for (const z of [-D / 2 - 0.012, D / 2 + 0.012]) g.ell(x, y, z, 0.012, 0.012, 0.008, BRONZE2, 5, 3);
  }
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) { g.box(x, 0.03, z, 0.07, 0.09, 0.07, BRONZE); g.box(x, H - 0.05, z, 0.07, 0.09, 0.07, BRONZE); }
  // leaf-shaped lock plate with a keyhole on the front
  const fz = D / 2 + 0.016, ly = lidY - 0.03;
  const leafPts: V3[] = linspace(0, Math.PI * 2, 13).map((a) => [Math.sin(a) * 0.065 * (1 - 0.35 * Math.cos(a)), ly + Math.cos(a) * 0.1, fz] as V3);
  for (let i = 0; i < leafPts.length - 1; i++) g.tri([0, ly, fz + 0.004], leafPts[i], leafPts[i + 1], i % 2 ? BRONZE2 : BRONZE);
  g.cyl([0, ly - 0.07, fz + 0.002], [0, ly + 0.07, fz + 0.002], 0.006, BRONZE_DARK, 3);
  g.ell(0, ly + 0.01, fz + 0.008, 0.016, 0.02, 0.006, '#2b1d14', 6, 3);
  g.box(0, ly - 0.045, fz + 0.002, 0.012, 0.035, 0.008, '#2b1d14');
  // ivy climbing the left end, with a few tiny white flowers
  const ivy: V3[] = [[-W / 2 - 0.02, 0.02, 0.1], [-W / 2 - 0.03, 0.18, 0.04], [-W / 2 - 0.02, 0.32, -0.06], [-W / 2 + 0.05, lidY + 0.15, -0.05], [-W / 2 + 0.16, lidY + 0.22, 0.02]];
  g.tube(ivy, 0.008, P.leaf, 4);
  for (let i = 0; i < ivy.length - 1; i++) {
    const [x, y, z] = ivy[i];
    g.leaf([x, y, z], [x - 0.06, y + 0.03, z + r.uniform(-0.08, 0.08)], 0.03, r.choice([P.leaf2, P.leaf3]));
    g.leaf([x, y + 0.04, z], [x + 0.04, y + 0.08, z + r.uniform(-0.08, 0.08)], 0.028, r.choice([P.leaf2, P.leaf3]));
    if (i % 2) g.ell(x - 0.02, y + 0.06, z + 0.04, 0.018, 0.012, 0.018, P.petalwhite, 6, 3);
  }
  // a couple of gold coins dropped by the foot
  for (const [x, z] of [[0.3, 0.33], [0.36, 0.29], [0.24, 0.36]] as const) g.cyl([x, 0, z], [x, 0.012, z], 0.035, P.gold, 9);
  return g.toGroup({ glow, cast: true, receive: true });
}

function starShape(R: number, r: number) {
  const s = new Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2, rad = i % 2 ? r : R;
    if (i === 0) s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  return s;
}
const STAR_GEO = new ExtrudeGeometry(starShape(0.13, 0.058), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 2 }).translate(0, 0, -0.025);
const STAR_WARM = new MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffbf55', emissiveIntensity: 0.55, roughness: 0.5, flatShading: true });
const STAR_COOL = new MeshStandardMaterial({ color: '#d7ecff', emissive: '#8fc4ff', emissiveIntensity: 0.55, roughness: 0.5, flatShading: true });

/** A wrought-iron garden lamp on a stone plinth: two scrolled arms, each holding a little star lantern
 *  (one warm gold, one moon blue), morning glories twining up the post. */
export function twinStarLamp(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 5 + 1);
  const IRON = '#3d4446', IRON2 = '#566064';
  g.lathe(0, 0, 0, [[0.27, 0], [0.27, 0.06], [0.22, 0.09], [0.2, 0.16], [0.24, 0.19], [0.24, 0.22], [0, 0.22]], P.stone2, 10);
  g.lathe(0, 0.22, 0, [[0.07, 0], [0.05, 0.08], [0.035, 0.12]], IRON, 8);
  g.cyl([0, 0.3, 0], [0, 1.45, 0], 0.028, IRON, 7, 0.022);
  for (const y of [0.55, 1.0]) g.lathe(0, y, 0, [[0.03, 0], [0.045, 0.02], [0.03, 0.04]], IRON2, 8);
  g.ell(0, 1.5, 0, 0.045, 0.06, 0.045, IRON2, 7, 4);
  g.cone(0, 1.55, 0, 0.02, 0.08, IRON, 5);
  // two scrolled arms
  const grp = new Group();
  for (const side of [-1, 1]) {
    const pts: V3[] = linspace(0, 1, 9).map((t) => [side * (0.04 + t * 0.34), 1.22 + Math.sin(t * Math.PI) * 0.12 - t * 0.02, 0] as V3);
    g.tube(pts, 0.014, IRON, 5);
    const end = pts[pts.length - 1];
    const curl: V3[] = linspace(0, Math.PI * 1.4, 7).map((a) => [end[0] - side * 0.05 + side * Math.cos(a) * 0.05, end[1] - 0.05 + Math.sin(a) * 0.05, 0] as V3);
    g.tube(curl, 0.009, IRON2, 4);
    // the hook and a little cap the star hangs from
    g.cyl([end[0], end[1], 0], [end[0], end[1] - 0.12, 0], 0.006, IRON2, 3);
    g.cone(end[0], end[1] - 0.15, 0, 0.04, 0.04, IRON, 6);
    const star = new Mesh(STAR_GEO, side < 0 ? STAR_WARM : STAR_COOL);
    star.position.set(end[0], end[1] - 0.3, 0); star.rotation.y = side * 0.3; star.castShadow = true;
    grp.add(star);
  }
  // morning glories climbing the post
  const vine: V3[] = linspace(0, 1, 14).map((t) => [Math.cos(t * 12) * 0.045, 0.24 + t * 0.85, Math.sin(t * 12) * 0.045] as V3);
  g.tube(vine, 0.006, P.leaf, 3);
  vine.forEach(([x, y, z], i) => {
    if (i % 2) g.leaf([x, y, z], [x * 3.2, y + 0.04, z * 3.2], 0.028, r.choice([P.leaf2, P.leaf3]));
    if (i % 4 === 1) { for (let k = 0; k < 5; k++) g.petal([x * 1.6, y + 0.02, z * 1.6], k * 1.256, 0.04, 0.022, r.choice(['#8fa8f0', '#b39ddb']), 0.015, 0.005); g.ell(x * 1.6, y + 0.025, z * 1.6, 0.008, 0.008, 0.008, P.petalwhite, 5, 3); }
  });
  const out = g.toGroup({ glow, cast: true, receive: true });
  out.add(...grp.children);
  return out;
}

const CRYSTAL_A = new MeshStandardMaterial({ color: '#c3aef0', emissive: '#9b7fe0', emissiveIntensity: 0.28, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9, flatShading: true });
const CRYSTAL_B = new MeshStandardMaterial({ color: '#a8e6dc', emissive: '#5fc9b8', emissiveIntensity: 0.28, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.9, flatShading: true });
const CRYSTAL_C = new MeshStandardMaterial({ color: '#f6f0ff', emissive: '#e8dcff', emissiveIntensity: 0.45, roughness: 0.2, transparent: true, opacity: 0.92, flatShading: true });
/** One hexagonal crystal point: a prism with a pointed tip, standing on (x, y, z) and tilted. */
function crystal(at: V3, len: number, rad: number, mat: Material, tilt: [number, number]) {
  const grp = new Group();
  const body = new Mesh(new CylinderGeometry(rad, rad * 0.85, len, 6), mat);
  body.position.y = len / 2;
  const tip = new Mesh(new ConeGeometry(rad, rad * 1.8, 6), mat);
  tip.position.y = len + rad * 0.9;
  grp.add(body, tip);
  grp.position.set(...at); grp.rotation.set(tilt[0], 0, tilt[1]);
  grp.traverse((o) => { o.castShadow = true; });
  return grp;
}

/** A small twisted silver-bark tree whose branches end in clusters of lavender and sea-green crystals,
 *  with a ring of crystal shards and moss at its foot and a few motes of light hanging in the canopy. */
export function crystalTree(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 11 + 5);
  const BARK = '#b8a58f', BARK2 = '#d6c7b1';
  // mossy roots and stones
  g.ell(0, 0.02, 0, 0.42, 0.06, 0.4, P.leaf3, 9, 3);
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + r.random() * 0.4; g.ell(Math.cos(a) * 0.36, 0.04, Math.sin(a) * 0.34, 0.08, 0.05, 0.07, r.choice([P.rock1, P.rock2, P.stone2]), 6, 3); }
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.4; g.cyl([0, 0.12, 0], [Math.cos(a) * 0.26, 0.01, Math.sin(a) * 0.24], 0.04, BARK, 5, 0.015); }
  // a gently twisting trunk
  const trunk: V3[] = linspace(0, 1, 8).map((t) => [Math.sin(t * 3.4) * 0.07, t * 1.15, Math.cos(t * 2.6) * 0.04 - 0.04] as V3);
  for (let i = 0; i < trunk.length - 1; i++) g.cyl(trunk[i], trunk[i + 1], 0.085 * (1 - i / 9), i % 2 ? BARK : BARK2, 7, 0.085 * (1 - (i + 1) / 9));
  // branches, each ending in a crystal cluster
  const top = trunk[trunk.length - 1];
  const tips: [V3, Material][] = [];
  for (const [dx, dy, dz, mat] of [[-0.42, 0.25, 0.05, CRYSTAL_A], [0.4, 0.32, -0.04, CRYSTAL_B], [0.05, 0.5, 0.02, CRYSTAL_A], [-0.18, 0.15, -0.32, CRYSTAL_B], [0.2, 0.12, 0.3, CRYSTAL_A]] as const) {
    const from: V3 = [top[0] * 0.8, top[1] - 0.25, top[2]], mid: V3 = [from[0] + dx * 0.5, from[1] + dy * 0.6, from[2] + dz * 0.5], end: V3 = [from[0] + dx, from[1] + dy, from[2] + dz];
    g.tube([from, mid, end], 0.028, BARK, 5);
    foliage(g, r, mid[0], mid[1] + 0.08, mid[2], 0.12, ['#9fc7b8', '#b9d8cb', '#86b3a3']);
    tips.push([end, mat]);
  }
  const out = g.toGroup({ glow, cast: true, receive: true });
  for (const [[x, y, z], mat] of tips) {
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7 + r.random();
      out.add(crystal([x + Math.cos(a) * 0.03, y - 0.02, z + Math.sin(a) * 0.03], r.uniform(0.14, 0.26), r.uniform(0.035, 0.05), k === 0 ? CRYSTAL_C : mat, [Math.sin(a) * 0.5, Math.cos(a) * 0.5]));
    }
  }
  // shards at the foot
  for (let k = 0; k < 5; k++) { const a = k * 1.3 + 0.5; out.add(crystal([Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.28], r.uniform(0.08, 0.16), 0.03, k % 2 ? CRYSTAL_A : CRYSTAL_B, [Math.sin(a) * 0.35, -Math.cos(a) * 0.35])); }
  // motes of light hanging in the canopy
  for (let k = 0; k < 6; k++) { const m = new Mesh(new OctahedronGeometry(0.022), CRYSTAL_C); m.position.set(r.uniform(-0.45, 0.45), r.uniform(1.1, 1.7), r.uniform(-0.3, 0.3)); out.add(m); }
  return out;
}

/** A white-painted garden arch: lattice sides, a double arched top with cross slats, climbing roses in
 *  three pinks and white trailing over it, and a little brick-edged bed of flowers at each foot. */
export function roseArch(seed: number, glow?: Material): Group {
  const g = new Geo(), r = new Rand(seed * 3 + 9);
  const PAINT = '#f3ece0', PAINT2 = '#e2d8c6', HW = 0.62, TOP = 1.45, R = HW, D = 0.18;
  // feet beds
  for (const sx of [-1, 1]) {
    g.box(sx * HW, 0, 0, 0.42, 0.08, 0.36, '#b5653e');
    g.box(sx * HW, 0.06, 0, 0.36, 0.03, 0.3, P.soil2);
    for (let k = 0; k < 5; k++) { const x = sx * HW + r.uniform(-0.15, 0.15), z = r.uniform(-0.12, 0.12); g.cyl([x, 0.08, z], [x, 0.18, z], 0.008, P.leaf, 3); g.ell(x, 0.19, z, 0.03, 0.022, 0.03, r.choice([P.gold, P.white, '#c9b3f2']), 6, 3); }
  }
  // lattice sides: two posts front and back, rails and diagonals
  for (const sx of [-1, 1]) {
    for (const z of [-D / 2, D / 2]) g.box(sx * HW, 0, z, 0.06, TOP, 0.06, PAINT);
    for (const y of [0.25, 0.75, 1.25]) g.box(sx * HW, y, 0, 0.05, 0.035, D + 0.04, PAINT2);
    for (let k = 0; k < 4; k++) {
      const y0 = 0.15 + k * 0.32;
      g.cyl([sx * HW, y0, -D / 2], [sx * HW, y0 + 0.3, D / 2], 0.012, PAINT2, 4);
      g.cyl([sx * HW, y0, D / 2], [sx * HW, y0 + 0.3, -D / 2], 0.012, PAINT2, 4);
    }
  }
  // double arch on top with slats across, and a little finial heart in the middle
  for (const z of [-D / 2, D / 2]) {
    g.tube(linspace(0, Math.PI, 15).map((a) => [Math.cos(a) * R, TOP + Math.sin(a) * 0.5, z] as V3), 0.03, PAINT, 6);
    g.tube(linspace(0, Math.PI, 13).map((a) => [Math.cos(a) * (R - 0.12), TOP + Math.sin(a) * 0.38, z] as V3), 0.016, PAINT2, 5);
  }
  for (const a of linspace(0.15, Math.PI - 0.15, 7)) g.box(Math.cos(a) * R, TOP + Math.sin(a) * 0.5 - 0.015, 0, 0.05, 0.03, D + 0.08, PAINT2, 0);
  // climbing roses: a vine up each side and over the top, leaves, open roses and buds, a few hanging trails
  const rose = (x: number, y: number, z: number, s: number, col: string) => {
    g.ell(x, y, z, 0.05 * s, 0.035 * s, 0.05 * s, col, 7, 4);
    for (let k = 0; k < 5; k++) g.petal([x, y - 0.005, z], k * 1.256 + r.random(), 0.055 * s, 0.035 * s, col, 0.03 * s, 0.01);
    g.ell(x, y + 0.025 * s, z, 0.022 * s, 0.018 * s, 0.022 * s, hexDarken(col), 6, 3);
  };
  const cols = ['#f49ba0', '#e86d8f', '#ffc2cf', P.petalwhite];
  const path: V3[] = [
    ...linspace(0.05, TOP, 9).map((y, i) => [-HW + Math.sin(i * 1.7) * 0.05, y, Math.cos(i * 1.7) * 0.09] as V3),
    ...linspace(Math.PI * 0.92, Math.PI * 0.08, 12).map((a, i) => [Math.cos(a) * R, TOP + Math.sin(a) * 0.5 + Math.sin(i * 1.3) * 0.04, Math.cos(i * 1.9) * 0.1] as V3),
    ...linspace(TOP, 0.4, 6).map((y, i) => [HW + Math.sin(i * 2.1) * 0.05, y, Math.cos(i * 2.1) * 0.09] as V3),
  ];
  g.tube(path, 0.012, '#5f7f3e', 4);
  path.forEach(([x, y, z], i) => {
    for (let k = 0; k < 2; k++) { const a = r.random() * Math.PI * 2; g.leaf([x, y, z], [x + Math.cos(a) * 0.12, y + r.uniform(-0.04, 0.06), z + Math.sin(a) * 0.12], 0.045, r.choice([P.leaf, P.leaf2, P.leaf3])); }
    if (i % 2 === 0) rose(x + r.uniform(-0.04, 0.04), y + 0.03, z + r.uniform(-0.06, 0.06), r.uniform(0.85, 1.25), cols[i % cols.length]);
    else if (i % 3 === 0) g.ell(x, y + 0.04, z, 0.025, 0.04, 0.025, '#d9667f', 6, 3);
  });
  // trails hanging from the top
  for (const t of [0.3, 0.5, 0.7]) {
    const a = Math.PI * t, x = Math.cos(a) * R, y = TOP + Math.sin(a) * 0.5;
    const trail: V3[] = linspace(0, 0.3, 4).map((d, i) => [x + Math.sin(i) * 0.02, y - d, 0.1] as V3);
    g.tube(trail, 0.006, '#5f7f3e', 3);
    trail.forEach(([tx, ty, tz], i) => { if (i) { g.leaf([tx, ty, tz], [tx + 0.06, ty - 0.02, tz + 0.03], 0.025, P.leaf2); if (i === 3) rose(tx, ty - 0.03, tz, 0.7, cols[(i + Math.round(t * 10)) % cols.length]); } });
  }
  return g.toGroup({ glow, cast: true, receive: true });
}
function hexDarken(col: string) {
  const n = parseInt(col.slice(1), 16), f = 0.78;
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
