// Small things on the island: decorations, problem markers (bugs, weeds, snails...), visitors (cat,
// butterflies, fireflies, birds, bees), the rainbow, rain, and the floating icon badges.
import {
  Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, BoxGeometry, CylinderGeometry,
  ConeGeometry, IcosahedronGeometry, OctahedronGeometry, SphereGeometry, TorusGeometry, Sprite, SpriteMaterial, CanvasTexture,
  SRGBColorSpace, Object3D, Points, PointsMaterial, AdditiveBlending, DoubleSide, LineSegments, LineBasicMaterial,
} from 'three';
import { paint, place, merge, rng, Rng, jitter } from './lowpoly';
import { Geo, Rand, P as AP, pottery, mushroom as amushroom, lantern, wateringCan, wheelbarrow } from './artisan';
import { plantedBarrel } from './scenery';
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
    case 'ancient_chest': {
      P.push(paint(place(new BoxGeometry(.7, .38, .46), [0, .22, 0]), '#795139', .04, r));
      P.push(paint(place(new CylinderGeometry(.24, .24, .7, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), [0, .42, 0]), '#986943', .04, r));
      for (const x of [-.25, .25]) P.push(paint(place(new BoxGeometry(.055, .42, .49), [x, .24, 0]), '#b99c67', .02, r));
      P.push(paint(place(new OctahedronGeometry(.075), [0, .35, .25], [0, 0, .3]), '#d1b277', .01, r));
      break;
    }
    case 'twin_star_lamp': {
      P.push(paint(place(new CylinderGeometry(.27, .32, .12, 10), [0, .06, 0]), '#a5b391', .02, r));
      for (const side of [-1, 1]) {
        P.push(paint(place(new CylinderGeometry(.025, .04, .8, 6), [side * .13, .45, 0], [0, 0, -side * .25]), '#6f8b57', .02, r));
        const star = new Group();
        const mat = new MeshStandardMaterial({ color: side < 0 ? '#ffe0a1' : '#bddfeb', emissive: side < 0 ? '#ffc766' : '#9bc6e0', emissiveIntensity: .35, roughness: .7 });
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 2 / 5, point = new Mesh(new ConeGeometry(.07, .19, 4), mat);
          point.position.set(Math.sin(a) * .1, Math.cos(a) * .1, 0); point.rotation.z = -a; star.add(point);
        }
        star.position.set(side * .24, .91, 0); g.add(star);
      }
      break;
    }
    case 'crystal_tree': {
      P.push(paint(place(new CylinderGeometry(.055, .1, 1.2, 6), [0, .6, 0]), '#b18a68', .03, r));
      for (const [x, y, z, size] of [[-.32, 1.1, 0, .35], [.24, 1.3, .08, .38], [0, 1.6, -.06, .4]]) {
        P.push(paint(place(new CylinderGeometry(.025, .04, .5, 5), [x / 2, y - .3, z], [0, 0, -x]), '#b18a68', .02, r));
        const crystal = new Mesh(new OctahedronGeometry(size), new MeshStandardMaterial({ color: x < 0 ? '#b7a0da' : '#a6d7cd', emissive: '#b5b2d8', emissiveIntensity: .18, transparent: true, opacity: .87, flatShading: true, roughness: .45 }));
        crystal.position.set(x, y, z); crystal.scale.y = 1.35; crystal.castShadow = true; crystal.receiveShadow = true; g.add(crystal);
      }
      for (const x of [-.34, .35]) P.push(paint(place(new OctahedronGeometry(.045), [x, 1.55, .12]), '#fae8ac', 0, r));
      break;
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
    case 'bench':
      for (const z of [-0.12, 0, 0.12]) P.push(paint(place(new BoxGeometry(1.1, 0.05, 0.1), [0, 0.42, z]), wood, 0.08, r));
      for (const y of [0.6, 0.74]) P.push(paint(place(new BoxGeometry(1.1, 0.08, 0.05), [0, y, -0.2], [-0.15, 0, 0]), wood, 0.08, r));
      for (const x of [-0.48, 0.48]) for (const z of [-0.14, 0.14]) P.push(paint(place(new BoxGeometry(0.06, 0.42, 0.06), [x, 0.21, z]), dark, 0.05, r));
      for (const x of [-0.48, 0.48]) P.push(paint(place(new BoxGeometry(0.06, 0.4, 0.06), [x, 0.62, -0.2]), dark, 0.05, r));
      break;
    case 'feeder':
      P.push(paint(place(new CylinderGeometry(0.04, 0.05, 1.2, 5), [0, 0.6, 0]), dark, 0.05, r));
      P.push(paint(place(new BoxGeometry(0.42, 0.05, 0.32), [0, 1.2, 0]), wood, 0.06, r));
      P.push(paint(place(new ConeGeometry(0.34, 0.24, 4), [0, 1.45, 0], [0, Math.PI / 4, 0]), '#c85a3a', 0.06, r));
      for (let k = 0; k < 6; k++) P.push(paint(place(new OctahedronGeometry(0.02, 0), [(r() - 0.5) * 0.3, 1.24, (r() - 0.5) * 0.2]), '#d8b46a', 0, r));
      break;
    case 'scarecrow':
      P.push(paint(place(new CylinderGeometry(0.04, 0.05, 1.5, 5), [0, 0.75, 0]), dark, 0.05, r));
      P.push(paint(place(new CylinderGeometry(0.03, 0.03, 0.9, 5), [0, 1.1, 0], [0, 0, Math.PI / 2]), dark, 0.05, r));
      P.push(paint(place(new BoxGeometry(0.4, 0.5, 0.22), [0, 1.0, 0]), '#6b8fc4', 0.08, r));
      P.push(paint(place(new IcosahedronGeometry(0.15, 0), [0, 1.42, 0]), '#e8c98a', 0.06, r));
      P.push(paint(place(new ConeGeometry(0.26, 0.24, 7), [0, 1.62, 0]), '#c9a352', 0.08, r));
      for (const x of [-0.45, 0.45]) P.push(paint(place(new ConeGeometry(0.06, 0.16, 4), [x, 1.1, 0], [0, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2]), '#e3c56a', 0.1, r));
      break;
    case 'arch': {
      for (const x of [-0.6, 0.6]) P.push(paint(place(new BoxGeometry(0.09, 1.3, 0.09), [x, 0.65, 0]), '#efe6d6', 0.04, r));
      const N = 9;
      for (let k = 0; k < N; k++) {
        const a = Math.PI * (k / (N - 1));
        P.push(paint(place(new BoxGeometry(0.18, 0.09, 0.09), [Math.cos(a) * 0.6, 1.3 + Math.sin(a) * 0.45, 0], [0, 0, a + Math.PI / 2]), '#efe6d6', 0.04, r));
      }
      for (let k = 0; k < 26; k++) {
        const a = r() * Math.PI, side = r() < 0.4;
        const x = side ? (r() < 0.5 ? -0.6 : 0.6) : Math.cos(a) * 0.6, y = side ? 0.3 + r() * 1.0 : 1.3 + Math.sin(a) * 0.45;
        P.push(paint(place(new IcosahedronGeometry(0.06, 0), [x + (r() - 0.5) * 0.08, y, (r() - 0.5) * 0.12]), r() < 0.55 ? '#5aa846' : ['#ff8fb1', '#ffffff', '#f6c1d6'][k % 3], 0.08, r));
      }
      break;
    }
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

// ---------- problems ----------
export function problemModel(kind: ProblemKind, seed: number): Group {
  const r = rng(seed);
  const g = new Group();
  const P: BufferGeometry[] = [];
  switch (kind) {
    case 'aphids':
      for (let k = 0; k < 14; k++) P.push(paint(place(new OctahedronGeometry(0.03, 0), [(r() - 0.5) * 0.5, 0.25 + r() * 0.8, (r() - 0.5) * 0.5]), r() < 0.5 ? '#3f6b1f' : '#1f2a12', 0.1, r));
      break;
    case 'weeds':
      for (const [x, z] of [[-0.38, -0.36], [0.36, 0.34], [0.34, -0.38], [-0.3, 0.3]]) for (let k = 0; k < 4; k++)
        P.push(paint(place(new ConeGeometry(0.035, 0.28 + r() * 0.2, 3), [x + (r() - 0.5) * 0.1, 0.14, z + (r() - 0.5) * 0.1], [(r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7]), '#9bb84a', 0.12, r));
      break;
    case 'snail':
      P.push(paint(place(new IcosahedronGeometry(0.08, 0), [0.32, 0.1, 0.3]), '#a8743f', 0.08, r));
      P.push(paint(place(new BoxGeometry(0.2, 0.05, 0.07), [0.34, 0.03, 0.3]), '#cfc28a', 0.05, r));
      P.push(paint(place(new ConeGeometry(0.012, 0.07, 3), [0.44, 0.08, 0.3]), '#cfc28a', 0, r));
      break;
    case 'mildew':
      for (let k = 0; k < 18; k++) P.push(paint(place(new OctahedronGeometry(0.025, 0), [(r() - 0.5) * 0.6, 0.2 + r() * 0.7, (r() - 0.5) * 0.6]), '#f2f2ee', 0.05, r));
      break;
    case 'bird':
      P.push(paint(place(new IcosahedronGeometry(0.1, 0), [0.25, 0.12, 0.2], [0, 0, 0], [1.3, 1, 1]), '#6b5a4a', 0.08, r));
      P.push(paint(place(new IcosahedronGeometry(0.065, 0), [0.37, 0.21, 0.2]), '#6b5a4a', 0.08, r));
      P.push(paint(place(new ConeGeometry(0.02, 0.07, 3), [0.44, 0.21, 0.2], [0, 0, -Math.PI / 2]), '#e8a83a', 0, r));
      P.push(paint(place(new ConeGeometry(0.05, 0.14, 3), [0.1, 0.14, 0.2], [0, 0, Math.PI / 2]), '#4e4236', 0.05, r));
      break;
    case 'rabbit': {
      const fur = '#b9a58c', light = '#efe6d8';
      P.push(paint(place(new IcosahedronGeometry(0.13, 0), [0.3, 0.13, 0.28], [0, 0, 0], [1, 0.9, 1.3]), fur, 0.06, r));
      P.push(paint(place(new IcosahedronGeometry(0.085, 0), [0.3, 0.25, 0.42]), fur, 0.06, r));
      for (const s of [-1, 1]) P.push(paint(place(new ConeGeometry(0.03, 0.2, 4), [0.3 + s * 0.035, 0.4, 0.4], [-0.25, 0, s * 0.15], [1, 1, 0.5]), fur, 0.05, r));
      P.push(paint(place(new IcosahedronGeometry(0.045, 0), [0.3, 0.17, 0.12]), light, 0.03, r));
      P.push(paint(place(new OctahedronGeometry(0.015, 0), [0.3, 0.25, 0.5]), '#3a2a20', 0, r));
      break;
    }
    case 'squirrel': {
      const fur = '#b5652d';
      P.push(paint(place(new IcosahedronGeometry(0.09, 0), [0.32, 0.12, 0.3], [0.5, 0, 0], [0.9, 1.2, 0.9]), fur, 0.06, r));
      P.push(paint(place(new IcosahedronGeometry(0.06, 0), [0.32, 0.25, 0.36]), fur, 0.06, r));
      P.push(paint(place(new ConeGeometry(0.07, 0.3, 5), [0.32, 0.22, 0.16], [-0.4, 0, 0], [1, 1, 0.7]), '#c97a3a', 0.08, r));
      P.push(paint(place(new IcosahedronGeometry(0.03, 0), [0.32, 0.13, 0.42]), '#7a4a22', 0.05, r)); // acorn
      for (const s of [-1, 1]) P.push(paint(place(new ConeGeometry(0.018, 0.05, 3), [0.32 + s * 0.03, 0.31, 0.35]), fur, 0, r));
      // a little hole it dug
      P.push(paint(place(new CylinderGeometry(0.1, 0.12, 0.03, 6), [0.15, 0.015, 0.36]), '#5d4330', 0.05, r));
      break;
    }
    default:
      return g;
  }
  g.add(mesh(P, false));
  return g;
}

// ---------- visitors ----------
export function catModel(): Group {
  const r = rng(77);
  const P: BufferGeometry[] = [];
  const fur = '#e89a4a', light = '#f6d7ac';
  P.push(paint(place(new IcosahedronGeometry(0.22, 0), [0, 0.2, 0], [0, 0, 0], [1, 0.85, 1.3]), fur, 0.08, r));
  P.push(paint(place(new IcosahedronGeometry(0.15, 0), [0, 0.42, 0.22]), fur, 0.08, r));
  P.push(paint(place(new IcosahedronGeometry(0.08, 0), [0, 0.38, 0.33]), light, 0.05, r));
  for (const x of [-0.08, 0.08]) P.push(paint(place(new ConeGeometry(0.05, 0.1, 3), [x, 0.56, 0.2]), fur, 0.05, r));
  for (const x of [-0.05, 0.05]) P.push(paint(place(new OctahedronGeometry(0.018, 0), [x, 0.45, 0.36]), '#1a1a1a', 0, r));
  for (const x of [-0.1, 0.1]) P.push(paint(place(new CylinderGeometry(0.04, 0.04, 0.16, 5), [x, 0.07, 0.2]), light, 0.05, r));
  const tail = new CylinderGeometry(0.03, 0.04, 0.42, 5);
  tail.translate(0, 0.21, 0);
  P.push(paint(place(tail, [0, 0.1, -0.24], [-1.2, 0, 0.3]), fur, 0.08, r));
  const g = new Group();
  g.add(mesh(P));
  return g;
}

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
