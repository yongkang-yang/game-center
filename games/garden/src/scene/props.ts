// Small things on the island: decorations, problem markers (bugs, weeds, snails...), visitors
// (butterflies, fireflies, birds, bees), the rainbow, rain, and the floating icon badges.
import {
  Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, BoxGeometry, CylinderGeometry,
  ConeGeometry, IcosahedronGeometry, OctahedronGeometry, SphereGeometry, TorusGeometry, Sprite, SpriteMaterial, CanvasTexture,
  SRGBColorSpace, Object3D, Points, PointsMaterial, AdditiveBlending, DoubleSide, LineSegments, LineBasicMaterial,
} from 'three';
import { paint, place, merge, rng, Rng, jitter } from './lowpoly';
import { Geo, Rand, P as AP, type V3, pottery, mushroom as amushroom, lantern, wateringCan, wheelbarrow } from './artisan';
import { plantedBarrel } from './scenery';
import { ancientChest, twinStarLamp, crystalTree, roseArch } from './decor-fancy';
import { oldMailbox, rainbowArch, goldenTree, glassBottle } from './decor-quest';
import { critterModel } from './critters';
import type { DecorKind, ProblemKind } from '../sim';

const flat = (o: Record<string, unknown> = {}) => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...o });
const sharedFlat = flat();
const mesh = (parts: BufferGeometry[], cast = true) => { const m = new Mesh(merge(parts), sharedFlat); m.castShadow = cast; m.receiveShadow = true; return m; };

// ---------- badges ----------
const badgeCache = new Map<string, SpriteMaterial>();
/** A round floating icon with one character, always drawn on top. */
export function badge(char: string, bg: string, scale = 0.55): Sprite {
  const key = char + bg;
  let mat = badgeCache.get(key);
  if (!mat) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(64, 68, 54, 0, Math.PI * 2); g.fill();
    g.fillStyle = bg; g.beginPath(); g.arc(64, 62, 54, 0, Math.PI * 2); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#fffaf0'; g.stroke();
    g.fillStyle = '#ffffff'; g.font = '800 62px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(char, 64, 66);
    const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
    mat = new SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    badgeCache.set(key, mat);
  }
  const s = new Sprite(mat);
  s.scale.setScalar(scale);
  s.renderOrder = 10;
  return s;
}

// ---------- decorations ----------
export function decorModel(kind: DecorKind, seed = 1, glow?: MeshStandardMaterial): Group {
  const r = rng(seed);
  const g = new Group();
  const wood = '#a8743f', dark = '#7a5230';
  const P: BufferGeometry[] = [];
  switch (kind) {
    case 'old_mailbox': case 'rainbow_arch': case 'golden_tree': case 'glass_bottle': {
      const fn = { old_mailbox: oldMailbox, rainbow_arch: rainbowArch, golden_tree: goldenTree, glass_bottle: glassBottle }[kind];
      const parts = fn(seed, glow).children;
      // the post box is modelled a metre tall; a little smaller sits better beside the lamps and the cottage mailbox
      if (kind === 'old_mailbox') for (const p of parts) p.scale.setScalar(0.85);
      g.add(...parts);
      return g;
    }
    case 'ancient_chest': case 'twin_star_lamp': case 'crystal_tree': case 'arch': {
      const fn = { ancient_chest: ancientChest, twin_star_lamp: twinStarLamp, crystal_tree: crystalTree, arch: roseArch }[kind];
      g.add(...fn(seed, glow).children);
      return g;
    }
    case 'pot': case 'mushroom': case 'lamp': case 'barrel': case 'can': case 'wheelbarrow': {
      // pieces from the artisan prop kit
      const a = new Geo(), ar = new Rand(seed);
      if (kind === 'pot') {
        pottery(a, 0, 0, 0, 1.1);
        for (let j = 0; j < 8; j++) {
          const x = ar.uniform(-0.2, 0.2), z = ar.uniform(-0.18, 0.18), y = ar.uniform(0.6, 0.78);
          a.cyl([x, 0.38, z], [x, y, z], 0.014, AP.leaf, 4);
          a.ell(x, y, z, 0.07, 0.055, 0.07, ar.choice([AP.white, AP.gold, AP.pink, AP.pink2]), 7, 3);
        }
        for (let k = 0; k < 3; k++) a.ell(ar.uniform(-0.1, 0.1), 0.42, ar.uniform(-0.1, 0.1), 0.13, 0.08, 0.13, ar.choice([AP.leaf2, AP.leaf3]), 6, 3);
      }
      if (kind === 'mushroom') { for (const [x, z, s] of [[0, 0, 0.22], [0.2, 0.1, 0.15], [-0.14, 0.15, 0.12]]) amushroom(a, x, 0, z, s); }
      if (kind === 'lamp') lantern(a, 0, 0, 0, 1.6);
      if (kind === 'barrel') plantedBarrel(a, ar, 0, 0);
      if (kind === 'can') wateringCan(a, 0, 0, 0);
      if (kind === 'wheelbarrow') { wheelbarrow(a, 0, 0, 0); pottery(a, 0, 0.42, 0.05, 0.62); for (let j = 0; j < 5; j++) a.ell(ar.uniform(-0.1, 0.1), 0.72, 0.05 + ar.uniform(-0.1, 0.1), 0.06, 0.05, 0.06, ar.choice([AP.pink, AP.white, AP.gold]), 6, 3); }
      const grp = a.toGroup({ glow });
      g.add(...grp.children);
      return g;
    }
    case 'bench': case 'feeder': {
      const a = new Geo(), ar = new Rand(seed);
      if (kind === 'bench') gardenBench(a, ar); else birdFeeder(a, ar);
      g.add(...a.toGroup().children);
      return g;
    }
    case 'scarecrow':
      P.push(paint(place(new CylinderGeometry(0.04, 0.05, 1.5, 5), [0, 0.75, 0]), dark, 0.05, r));
      P.push(paint(place(new CylinderGeometry(0.03, 0.03, 0.9, 5), [0, 1.1, 0], [0, 0, Math.PI / 2]), dark, 0.05, r));
      P.push(paint(place(new BoxGeometry(0.4, 0.5, 0.22), [0, 1.0, 0]), '#6b8fc4', 0.08, r));
      P.push(paint(place(new IcosahedronGeometry(0.15, 0), [0, 1.42, 0]), '#e8c98a', 0.06, r));
      P.push(paint(place(new ConeGeometry(0.26, 0.24, 7), [0, 1.62, 0]), '#c9a352', 0.08, r));
      for (const x of [-0.45, 0.45]) P.push(paint(place(new ConeGeometry(0.06, 0.16, 4), [x, 1.1, 0], [0, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2]), '#e3c56a', 0.1, r));
      break;
    case 'swing': {
      for (const x of [-0.65, 0.65]) for (const z of [-0.3, 0.3]) P.push(paint(place(new BoxGeometry(0.08, 1.6, 0.08), [x, 0.78, z * 0.5], [z > 0 ? -0.2 : 0.2, 0, 0]), dark, 0.05, r));
      P.push(paint(place(new BoxGeometry(1.45, 0.09, 0.09), [0, 1.55, 0]), dark, 0.05, r));
      const seat = new Group();
      const sp: BufferGeometry[] = [];
      for (const x of [-0.3, 0.3]) sp.push(paint(place(new CylinderGeometry(0.012, 0.012, 1.05, 3), [x, -0.52, 0]), '#d9c49a', 0, r));
      sp.push(paint(place(new BoxGeometry(0.75, 0.05, 0.28), [0, -1.05, 0]), wood, 0.06, r));
      const sm = mesh(sp);
      seat.add(sm);
      seat.position.y = 1.52;
      seat.userData.swing = true;
      g.add(seat);
      break;
    }
    case 'windmill': {
      P.push(paint(place(new CylinderGeometry(0.22, 0.42, 1.8, 6), [0, 0.9, 0]), '#efe2c8', 0.04, r));
      P.push(paint(place(new ConeGeometry(0.34, 0.4, 6), [0, 2.0, 0]), '#c85a3a', 0.05, r));
      P.push(paint(place(new BoxGeometry(0.2, 0.36, 0.05), [0, 0.2, 0.36]), dark, 0.04, r));
      const rotor = new Group();
      const bp: BufferGeometry[] = [];
      for (let k = 0; k < 4; k++) bp.push(paint(place(new BoxGeometry(0.16, 0.85, 0.02), [Math.cos(k * Math.PI / 2 + Math.PI / 2) * 0.45, Math.sin(k * Math.PI / 2 + Math.PI / 2) * 0.45, 0], [0, 0, k * Math.PI / 2]), '#f4ecdc', 0.04, r));
      bp.push(paint(new CylinderGeometry(0.06, 0.06, 0.1, 6).rotateX(Math.PI / 2), dark, 0, r));
      rotor.add(mesh(bp));
      rotor.position.set(0, 1.75, 0.3);
      rotor.userData.spin = true;
      g.add(rotor);
      break;
    }
  }
  if (P.length) g.add(mesh(P));
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

/**
 * A storybook garden bench (1.1 m wide, seat at 0.42 m): three rounded seat slats on curved side frames with
 * scrolled arms, and a backrest of a top rail over slim spindles. Wood tones from the shared palette.
 */
function gardenBench(g: Geo, r: Rand) {
  const slat = [AP.woodmid, AP.woodlight, AP.wood], frame = AP.wooddark;
  for (const [i, z] of [-0.12, 0, 0.12].entries()) {
    g.box(0, 0.4, z, 1.06, 0.045, 0.1, slat[i]);
    g.cyl([-0.53, 0.43, z + 0.05], [0.53, 0.43, z + 0.05], 0.015, AP.woodlight, 5); // rounded front edge
  }
  for (const sx of [-1, 1]) {
    const x = sx * 0.5;
    // legs, splayed a touch, with a stretcher
    g.cyl([x, 0, 0.16], [x, 0.4, 0.13], 0.035, frame, 6, 0.03);
    g.cyl([x, 0, -0.18], [x, 0.42, -0.15], 0.035, frame, 6, 0.03);
    g.cyl([x, 0.14, 0.15], [x, 0.14, -0.17], 0.02, frame, 5);
    // back post leaning back, and the arm: a rail from the post to a scrolled front
    g.cyl([x, 0.4, -0.16], [x, 0.86, -0.25], 0.032, frame, 6, 0.028);
    g.cyl([x, 0.4, 0.13], [x, 0.6, 0.15], 0.026, frame, 6);
    g.cyl([x, 0.6, -0.2], [x, 0.6, 0.16], 0.03, AP.wood, 6);
    g.ell(x, 0.6, 0.18, 0.035, 0.035, 0.035, AP.wood, 6, 4);
  }
  // backrest: two rails with seven spindles, the top rail gently arched
  const top = (t: number): V3 => [-0.5 + t, 0.82 + Math.sin((t / 1) * Math.PI) * 0.06, -0.24];
  for (let k = 0; k < 8; k++) g.cyl(top(k / 8), top((k + 1) / 8), 0.035, AP.wood, 6);
  g.cyl([-0.5, 0.56, -0.2], [0.5, 0.56, -0.2], 0.025, AP.wood, 6);
  for (let k = 1; k < 8; k++) {
    const t = k / 8, p = top(t);
    g.cyl([p[0], 0.57, -0.2], [p[0], p[1] - 0.02, -0.235], 0.014, k % 2 ? AP.woodlight : AP.woodmid, 5);
  }
  // a couple of fallen leaves on the seat so it looks used
  for (let k = 0; k < 2; k++) {
    const x = r.uniform(-0.4, 0.4), z = r.uniform(-0.08, 0.08), a = r.uniform(0, Math.PI * 2);
    g.leaf([x, 0.43, z], [x + Math.cos(a) * 0.09, 0.435, z + Math.sin(a) * 0.09], 0.03, r.choice([AP.leaf3, '#d9a24a']));
  }
}

/**
 * A little bird table about 1.55 m tall: a post on a cross foot, a seed tray with a raised rim and perches,
 * and a pitched terracotta roof on corner posts. Seeds are heaped in the tray.
 */
function birdFeeder(g: Geo, r: Rand) {
  const dark = AP.wooddark;
  g.cyl([0, 0, 0], [0, 1.18, 0], 0.045, AP.wood, 7, 0.04);
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    g.cyl([0, 0.03, 0], [Math.cos(a) * 0.26, 0.02, Math.sin(a) * 0.26], 0.03, dark, 5, 0.022);
    g.cyl([0, 0.24, 0], [Math.cos(a) * 0.16, 0.03, Math.sin(a) * 0.16], 0.016, dark, 5); // braces
  }
  // tray and rim
  g.box(0, 1.18, 0, 0.46, 0.04, 0.36, AP.woodmid);
  for (const z of [-0.17, 0.17]) g.box(0, 1.22, z, 0.46, 0.04, 0.025, AP.woodlight);
  for (const x of [-0.22, 0.22]) g.box(x, 1.22, 0, 0.025, 0.04, 0.36, AP.woodlight);
  // perches: a dowel on two short arms at each end of the tray
  for (const sx of [-1, 1]) {
    g.cyl([sx * 0.27, 1.2, -0.14], [sx * 0.27, 1.2, 0.14], 0.01, dark, 5);
    for (const z of [-0.12, 0.12]) g.cyl([sx * 0.22, 1.2, z], [sx * 0.275, 1.2, z], 0.008, dark, 4);
  }
  // a low heap of seed in the tray
  g.ell(0, 1.22, 0, 0.17, 0.022, 0.12, '#c9a35c', 8, 3);
  for (let k = 0; k < 26; k++) {
    const x = r.uniform(-0.15, 0.15), z = r.uniform(-0.1, 0.1), q = 1 - (x / 0.17) ** 2 - (z / 0.12) ** 2;
    g.ell(x, 1.22 + 0.022 * Math.sqrt(Math.max(0, q)) + 0.002, z, 0.014, 0.008, 0.011, r.choice(['#d8b46a', '#c79a50', '#efd8a0', '#7a5a3a']), 5, 3);
  }
  // corner posts and a pitched roof with a ridge
  for (const x of [-0.2, 0.2]) for (const z of [-0.15, 0.15]) g.cyl([x, 1.2, z], [x, 1.42, z], 0.014, dark, 5);
  const eave = 1.4, ridge = 1.58, hw = 0.3, hd = 0.25;
  g.quad([-hw, eave, -hd], [hw, eave, -hd], [hw, ridge, 0], [-hw, ridge, 0], AP.roof2);
  g.quad([-hw, eave, hd], [-hw, ridge, 0], [hw, ridge, 0], [hw, eave, hd], AP.roof);
  g.quad([-hw, eave - 0.03, -hd], [-hw, eave - 0.03, hd], [hw, eave - 0.03, hd], [hw, eave - 0.03, -hd], AP.roof3);
  for (const z of [-hd, hd]) g.quad([-hw, eave - 0.03, z], [hw, eave - 0.03, z], [hw, eave, z], [-hw, eave, z], AP.roof3); // fascia
  for (const x of [-hw, hw]) {
    g.tri([x, eave, -hd], [x, ridge, 0], [x, eave, hd], AP.walls);
    g.tri([x, eave - 0.03, -hd], [x, eave, -hd], [x, eave, hd], AP.roof3);
  }
  g.cyl([-hw - 0.02, ridge + 0.01, 0], [hw + 0.02, ridge + 0.01, 0], 0.02, AP.roof3, 6);
}

// ---------- problems ----------
/** The marker drawn at a bed for a problem (see critters.ts); kinds without one get an empty group. */
export function problemModel(kind: ProblemKind, seed: number, plantHeight?: number): Group {
  const g = new Group();
  const m = critterModel(kind, seed, plantHeight);
  if (m) g.add(...m.children);
  return g;
}

// ---------- visitors ----------
export function butterfly(color: string): Group {
  const g = new Group();
  const mat = new MeshStandardMaterial({ color, side: DoubleSide, flatShading: true, roughness: 0.7 });
  const wing = new BufferGeometry();
  wing.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0.09, 0.02, 0.06, 0.1, 0, -0.05, 0, 0, 0, 0.06, -0.01, -0.07, 0.03, 0, -0.01], 3));
  wing.computeVertexNormals();
  for (const s of [-1, 1]) {
    const w = new Mesh(wing, mat);
    w.scale.x = s;
    w.userData.wing = s;
    g.add(w);
  }
  g.add(new Mesh(new CylinderGeometry(0.008, 0.008, 0.08, 3).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#2a2018' })));
  return g;
}

export function flock(n: number): Group {
  const g = new Group();
  const mat = new LineBasicMaterial({ color: '#3a3a44' });
  for (let k = 0; k < n; k++) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([-0.3, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.3, 0.1, 0], 3));
    const b = new LineSegments(geo, mat);
    b.position.set((k % 3) * -0.6 - Math.floor(k / 3) * 0.3, 0, (Math.floor(k / 3) - 1) * 0.7 + (k % 3) * 0.3);
    b.userData.flap = k;
    g.add(b);
  }
  return g;
}

export function rainbow(): Group {
  const g = new Group();
  const cols = ['#ff5a5a', '#ffa64a', '#ffe14a', '#6ad46a', '#4ab0ff', '#8a6aff'];
  cols.forEach((c, i) => {
    const m = new Mesh(new TorusGeometry(26 - i * 0.9, 0.45, 4, 40, Math.PI), new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, fog: false, depthWrite: false }));
    g.add(m);
  });
  return g;
}

export function fireflies(n = 50): Points {
  const r = rng(31), pts: number[] = [];
  for (let k = 0; k < n; k++) pts.push((r() - 0.5) * 12, 0.4 + r() * 2.2, (r() - 0.5) * 10 + 0.5);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const p = new Points(geo, new PointsMaterial({ color: '#fff3a0', size: 0.16, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  p.userData.base = pts.slice();
  return p;
}

export function rain(n = 500): LineSegments {
  const r = rng(12), pts: number[] = [];
  for (let k = 0; k < n; k++) {
    const x = (r() - 0.5) * 24, y = r() * 14, z = (r() - 0.5) * 22;
    pts.push(x, y, z, x - 0.05, y - 0.45, z);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return new LineSegments(geo, new LineBasicMaterial({ color: '#cfe4f6', transparent: true, opacity: 0.45 }));
}

export function bees(): Group {
  const g = new Group();
  const r = rng(5);
  for (let k = 0; k < 7; k++) {
    const b = new Mesh(new SphereGeometry(0.04, 5, 4), new MeshStandardMaterial({ color: k % 2 ? '#ffd23a' : '#2a2318', flatShading: true }));
    b.userData.phase = r() * 6; b.userData.rad = 0.3 + r() * 0.5;
    g.add(b);
  }
  return g;
}

/** A sparkle that marks a hiding spot (for the one hiding a note) or a long-unfound note (as a hint). */
export function sparkle(color = '#fff6c8'): Mesh {
  const m = new Mesh(new OctahedronGeometry(0.12, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false }));
  m.renderOrder = 9;
  return m;
}

export const noop = (o: Object3D) => o;
