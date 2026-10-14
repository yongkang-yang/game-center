// Procedural low-poly plants. Each plant is one merged mesh with vertex colours, built from its species,
// its own seed (height, lean, colour, petal count — no two are the same) and how far it has grown.
import { BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry, Mesh, MeshStandardMaterial, DoubleSide, ConeGeometry, Group } from 'three';
import { paint, place, merge, rng, Rng, blade, bend, jitter } from './lowpoly';
import { SpeciesId, Stage, speciesOf } from '../sim';

/** Plants are modelled at roughly real proportions and shown larger so they read from the camera. */
export const PLANT_SCALE = 2.1;
export const plantMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, side: DoubleSide });

export interface Look { species: SpeciesId; seed: number; t: number; stage: Stage; thirsty: boolean }

const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const DRY = new Color('#b9a76a');

interface Ctx {
  r: Rng; parts: BufferGeometry[];
  veg: number;         // 0..1 vegetative growth (stem height, leaves)
  bud: number;         // 0..1 bud swelling (stage 3)
  bloom: boolean;
  droop: number;       // extra downward tilt when thirsty
  col: (c: string | Color) => Color;
  flower: Color;       // this plant's flower colour
  multi: Color[] | null; // per-petal colours (rainbow varieties)
}

function stem(c: Ctx, h: number, r: number, bx = 0, bz = 0, color = '#5f9a3e', x = 0, z = 0) {
  const g = new CylinderGeometry(r * 0.65, r, h, 5, 4);
  g.translate(0, h / 2, 0);
  bend(g, h, bx, bz + c.droop * h * 0.25);
  g.translate(x, 0, z);
  c.parts.push(paint(g, c.col(color), 0.06, c.r));
}

function leaf(c: Ctx, at: [number, number, number], yaw: number, pitch: number, len: number, w: number, curl = 0.25, color = '#5a9a3a') {
  const g = blade(len, w, curl + c.droop * 0.5, 0.22);
  c.parts.push(paint(place(g, at, [pitch + c.droop, yaw, 0]), c.col(color), 0.08, c.r));
}

function petalRing(c: Ctx, at: [number, number, number], n: number, len: number, w: number, open: number, color: Color, curl = 0, yaw0 = 0, widest = 0.5, multi: Color[] | null = null) {
  for (let k = 0; k < n; k++) {
    const g = blade(len, w, curl, 0.12, widest);
    c.parts.push(paint(place(g, at, [open, yaw0 + (k / n) * Math.PI * 2, 0]), multi ? multi[k % multi.length] : color, 0.07, c.r));
  }
}

function sprout(c: Ctx, h: number) {
  stem(c, h, 0.012);
  for (const s of [-1, 1]) {
    const g = blade(0.07, 0.06, 0.04, 0.1, 0.55);
    c.parts.push(paint(place(g, [0, h, 0], [1.1 + c.droop, s > 0 ? 0 : Math.PI, 0]), c.col('#7cc04f'), 0.05, c.r));
  }
}

function mound(c: Ctx) {
  const g = jitter(new IcosahedronGeometry(0.12, 0), 0.02, c.r);
  c.parts.push(paint(place(g, [0, -0.03, 0], [0, 0, 0], [1.2, 0.35, 1.2]), '#5d4330', 0.08, c.r));
  const seed = new OctahedronGeometry(0.025, 0);
  c.parts.push(paint(place(seed, [0.03, 0.025, 0.02], [0.4, 0.3, 0], [1, 0.6, 1]), '#c9a46a', 0.05, c.r));
}

// ---------- species ----------
function tulip(c: Ctx) {
  const H = 0.48 + c.r() * 0.16, h = H * c.veg;
  const lean = (c.r() - 0.5) * 0.08;
  const nLeaves = 2 + Math.round(c.r());
  for (let k = 0; k < nLeaves; k++) leaf(c, [0, 0.01, 0], (k / nLeaves) * Math.PI * 2 + c.r(), 0.35 + c.r() * 0.2, (0.22 + c.r() * 0.08) * (0.4 + 0.6 * c.veg), 0.075, 0.12, '#6aa84a');
  stem(c, h, 0.014, lean, 0);
  if (c.bud > 0 || c.bloom) {
    const top: [number, number, number] = [lean, h, c.droop * h * 0.25];
    const open = c.bloom ? 0.32 : 0.06;
    const s = c.bloom ? 1 : 0.55 + 0.45 * c.bud;
    const col = c.bloom ? c.flower : c.flower.clone().lerp(new Color('#7cb35a'), 0.55 - 0.4 * c.bud);
    const m = c.bloom && c.multi ? c.multi : null;
    petalRing(c, top, 3, 0.21 * s, 0.12 * s, open, col, -0.04, 0, 0.55, m && [m[0], m[2], m[4 % m.length]]);
    petalRing(c, top, 3, 0.2 * s, 0.11 * s, open * 0.75, col.clone().multiplyScalar(0.9), -0.03, Math.PI / 3, 0.55, m && [m[1], m[3 % m.length], m[0]].map((x) => x.clone().multiplyScalar(0.92)));
  }
}

function lavender(c: Ctx) {
  const n = 7 + Math.floor(c.r() * 5), H = 0.42 + c.r() * 0.14;
  for (let k = 0; k < 9; k++) leaf(c, [0, 0.01, 0], c.r() * Math.PI * 2, 0.5 + c.r() * 0.4, 0.12 * (0.5 + c.veg * 0.5), 0.025, 0.05, '#8aa77a');
  for (let k = 0; k < n; k++) {
    const a = c.r() * Math.PI * 2, spread = 0.03 + c.r() * 0.05;
    const h = H * (0.75 + c.r() * 0.3) * c.veg;
    const bx = Math.cos(a) * h * 0.35, bz = Math.sin(a) * h * 0.35;
    const x0 = Math.cos(a) * spread, z0 = Math.sin(a) * spread;
    stem(c, h, 0.006, bx, bz, '#7f9d68', x0, z0);
    if (c.bud > 0 || c.bloom) {
      const spike = (c.bloom ? 0.14 : 0.07 + 0.06 * c.bud);
      const col = c.bloom ? c.flower : c.flower.clone().lerp(new Color('#93a98a'), 0.5);
      for (let j = 0; j < 6; j++) {
        const t = 1 - (j / 6) * (spike / h);
        const y = h * t, off = (t * t);
        const g = new OctahedronGeometry(0.026 * (c.bloom ? 1.1 : 0.8) * (1 - j * 0.06), 0);
        c.parts.push(paint(place(g, [x0 + bx * off, y, z0 + bz * off + c.droop * h * 0.25 * off], [c.r(), c.r(), 0], [1, 1.5, 1]), col, 0.12, c.r));
      }
    }
  }
}

function lily(c: Ctx) {
  const H = 0.7 + c.r() * 0.2, h = H * c.veg, lean = (c.r() - 0.5) * 0.1;
  stem(c, h, 0.016, lean, 0, '#5c9640');
  const nl = Math.max(2, Math.round(10 * c.veg));
  for (let k = 0; k < nl; k++) {
    const y = h * (0.12 + 0.8 * (k / nl)), yaw = k * 2.4;
    leaf(c, [lean * (y / h) ** 2, y, 0], yaw, 0.9, 0.13 * (1 - k / nl * 0.4), 0.03, 0.1, '#5e9e44');
  }
  if (c.bud > 0 || c.bloom) {
    const top: [number, number, number] = [lean, h, c.droop * h * 0.25];
    if (c.bloom) {
      // star-shaped open flower facing up-and-out with recurved tips
      petalRing(c, top, 3, 0.26, 0.1, 0.95, c.flower, -0.12, 0.2, 0.42);
      petalRing(c, top, 3, 0.25, 0.08, 1.0, c.flower.clone().multiplyScalar(0.95), -0.09, 0.2 + Math.PI / 3, 0.42);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const g = new CylinderGeometry(0.003, 0.003, 0.1, 3); g.translate(0, 0.05, 0);
        c.parts.push(paint(place(g, top, [0.45, a, 0]), '#d9c27a', 0, c.r));
        const tip = new OctahedronGeometry(0.012, 0);
        const y = top[1] + Math.cos(0.45) * 0.1, d = Math.sin(0.45) * 0.1;
        c.parts.push(paint(place(tip, [top[0] + Math.sin(a) * d, y, top[2] + Math.cos(a) * d], [0, 0, 0], [1, 1.6, 1]), '#c8642a', 0, c.r));
      }
    } else {
      const s = 0.5 + 0.5 * c.bud;
      const g = new ConeGeometry(0.035 * s, 0.17 * s, 6);
      g.translate(0, 0.085 * s, 0);
      c.parts.push(paint(place(g, top, [0.5, 0.3, 0]), c.flower.clone().lerp(new Color('#9cc77a'), 0.6 - 0.4 * c.bud), 0.05, c.r));
    }
  }
}

function hydrangea(c: Ctx) {
  const n = 4 + Math.floor(c.r() * 2);
  const heads: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + c.r() * 0.6, h = (0.32 + c.r() * 0.12) * c.veg;
    const bx = Math.cos(a) * 0.12 * c.veg, bz = Math.sin(a) * 0.12 * c.veg;
    stem(c, h, 0.012, bx, bz, '#5d8f3c');
    for (let j = 0; j < 3; j++) {
      const y = h * (0.35 + j * 0.25), f = (y / h) ** 2;
      leaf(c, [bx * f, y, bz * f], a + (j - 1) * 0.9 + c.r() * 0.4, 1.05, (0.13 + c.r() * 0.04) * (0.5 + 0.5 * c.veg), 0.09, 0.08, '#4f8f36');
    }
    if (k < 3) heads.push([bx, h, bz + c.droop * h * 0.25]);
  }
  if (c.bud > 0 || c.bloom) {
    for (const [x, y, z] of heads) {
      const R = c.bloom ? 0.17 + c.r() * 0.04 : 0.05 + 0.07 * c.bud;
      const m = 30;
      for (let k = 0; k < m; k++) {
        // florets spread over a dome
        const u = c.r(), v = c.r() * Math.PI * 2, el = Math.acos(1 - u * 1.4);
        const px = Math.sin(el) * Math.cos(v) * R, py = Math.cos(el) * R * 0.85, pz = Math.sin(el) * Math.sin(v) * R;
        const shade = c.bloom ? c.flower.clone().offsetHSL((c.r() - 0.5) * 0.06, 0, (c.r() - 0.5) * 0.12) : c.flower.clone().lerp(new Color('#b4d39a'), 0.6);
        const g = new IcosahedronGeometry(c.bloom ? 0.045 : 0.028, 0);
        c.parts.push(paint(place(g, [x + px, y + py, z + pz], [c.r(), c.r(), c.r()], [1, 0.7, 1]), shade, 0.05, c.r));
      }
    }
  }
}

function rose(c: Ctx) {
  const n = 3 + Math.floor(c.r() * 2);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + c.r(), h = (0.42 + c.r() * 0.2) * c.veg;
    const bx = Math.cos(a) * 0.1, bz = Math.sin(a) * 0.1;
    stem(c, h, 0.011, bx, bz, '#4f7a35');
    for (let j = 0; j < 4; j++) {
      const y = h * (0.2 + j * 0.2), f = (y / h) ** 2;
      // compound leaf: three small leaflets
      for (const s of [-0.35, 0, 0.35]) leaf(c, [bx * f, y, bz * f], a + j * 1.7 + s, 1.0 + Math.abs(s), 0.07 * (0.5 + 0.5 * c.veg), 0.045, 0.06, '#3f7a30');
    }
    if (k < 2 + (n > 3 ? 1 : 0) && (c.bud > 0 || c.bloom)) {
      const top: [number, number, number] = [bx, h, bz + c.droop * h * 0.25];
      if (c.bloom) {
        const s = 1.3 + c.r() * 0.3;
        petalRing(c, top, 5, 0.075 * s, 0.075 * s, 1.05, c.flower.clone().multiplyScalar(1.05), 0.03, c.r(), 0.6);
        petalRing(c, [top[0], top[1] + 0.01, top[2]], 5, 0.065 * s, 0.065 * s, 0.65, c.flower, 0.02, c.r(), 0.6);
        petalRing(c, [top[0], top[1] + 0.02, top[2]], 3, 0.05 * s, 0.055 * s, 0.25, c.flower.clone().multiplyScalar(0.8), -0.02, c.r(), 0.6);
      } else {
        const s = 0.45 + 0.55 * c.bud;
        const g = new ConeGeometry(0.03 * s, 0.07 * s, 5); g.translate(0, 0.035 * s, 0);
        c.parts.push(paint(place(g, top), c.flower.clone().lerp(new Color('#6f9c4a'), 0.5 - 0.35 * c.bud), 0.05, c.r));
        for (let j = 0; j < 5; j++) leaf(c, top, (j / 5) * Math.PI * 2, 0.9, 0.04 * s, 0.015, 0, '#4f7a35');
      }
    }
  }
}

function sunflower(c: Ctx) {
  const H = 1.15 + c.r() * 0.35, h = H * c.veg, lean = (c.r() - 0.5) * 0.12;
  stem(c, h, 0.026, lean, 0.04, '#5e9a3a');
  const nl = Math.max(2, Math.round(9 * c.veg));
  for (let k = 0; k < nl; k++) {
    const y = h * (0.1 + 0.75 * (k / nl)), f = (y / h) ** 2;
    leaf(c, [lean * f, y, 0.04 * f], k * 2.5, 1.25, (0.2 + 0.08 * (1 - k / nl)) * (0.6 + 0.4 * c.veg), 0.16, 0.06, '#4f9236');
  }
  if (c.bud > 0 || c.bloom) {
    const top: [number, number, number] = [lean, h, 0.04 + c.droop * h * 0.3];
    const g = new Group();
    void g;
    const face = 0.55 + c.droop; // head tilts toward the viewer (+z)
    if (c.bloom) {
      const R = 0.1 + c.r() * 0.03;
      const disc = new CylinderGeometry(R, R * 0.9, 0.04, 12);
      c.parts.push(paint(place(disc, top, [Math.PI / 2 - face, 0, 0]), '#5a3a1e', 0.1, c.r));
      const n = 16 + Math.floor(c.r() * 6);
      // petals: blades in the disc plane, pointing outwards
      for (let ring = 0; ring < 2; ring++) for (let k = 0; k < n; k++) {
        const a = (k / n + ring * 0.5 / n) * Math.PI * 2;
        const b = blade(0.11 + ring * 0.015, 0.045, 0.01, 0.1, 0.45);
        b.translate(0, R * 0.9, 0);
        b.rotateZ(a);                  // spread around the disc (in the XY plane)
        b.rotateX(-face);              // tilt the whole head toward the viewer
        b.translate(...top);
        c.parts.push(paint(b, c.flower.clone().offsetHSL(0, 0, ring ? -0.06 : 0), 0.08, c.r));
      }
    } else {
      const s = 0.45 + 0.55 * c.bud;
      const disc = new CylinderGeometry(0.07 * s, 0.05 * s, 0.05, 8);
      c.parts.push(paint(place(disc, top, [Math.PI / 2 - face, 0, 0]), '#6f9e45', 0.08, c.r));
      for (let k = 0; k < 10; k++) {
        const b = blade(0.06 * s, 0.03, 0.01);
        b.translate(0, 0.05 * s, 0); b.rotateZ((k / 10) * Math.PI * 2); b.rotateX(-face); b.translate(...top);
        c.parts.push(paint(b, '#5d9440', 0.08, c.r));
      }
    }
  }
}

function sakura(c: Ctx) {
  // a small tree: trunk that forks into a few branches, each ending in a cloud of blossom (or leaves)
  const H = (0.75 + c.r() * 0.15) * c.veg;
  const trunk = new CylinderGeometry(0.03 * (0.5 + c.veg * 0.5), 0.05 * (0.5 + c.veg * 0.5), H, 6, 3);
  trunk.translate(0, H / 2, 0);
  bend(trunk, H, (c.r() - 0.5) * 0.08, c.droop * H * 0.15);
  c.parts.push(paint(trunk, c.col('#6b4a36'), 0.08, c.r));
  const n = 4 + Math.floor(c.r() * 2);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + c.r() * 0.5;
    const y0 = H * (0.55 + c.r() * 0.3), len = (0.28 + c.r() * 0.12) * c.veg;
    const br = new CylinderGeometry(0.012, 0.022, len, 4); br.translate(0, len / 2, 0);
    const tilt = 0.75 + c.r() * 0.3;
    c.parts.push(paint(place(br, [0, y0, 0], [tilt, a, 0]), c.col('#71503b'), 0.08, c.r));
    const tip: [number, number, number] = [Math.sin(a) * Math.sin(tilt) * len, y0 + Math.cos(tilt) * len, Math.cos(a) * Math.sin(tilt) * len];
    const blossom = c.bloom || c.bud > 0;
    const R = (0.13 + c.r() * 0.05) * (0.4 + 0.6 * c.veg);
    for (let j = 0; j < (blossom ? 9 : 5); j++) {
      const off: [number, number, number] = [tip[0] + (c.r() - 0.5) * R * 1.6, tip[1] + (c.r() - 0.3) * R, tip[2] + (c.r() - 0.5) * R * 1.6];
      let col: Color;
      if (c.bloom) col = c.flower.clone().offsetHSL(0, 0, (c.r() - 0.5) * 0.1);
      else if (c.bud > 0) col = new Color('#7fae5a').lerp(c.flower, 0.25 + 0.6 * c.bud);
      else col = c.col('#6fa84c');
      const g = jitter(new IcosahedronGeometry(R * (0.55 + c.r() * 0.3), 0), R * 0.12, c.r);
      c.parts.push(paint(place(g, off, [c.r(), c.r(), 0], [1, 0.75, 1]), col, 0.08, c.r));
    }
  }
  if (c.bloom) {
    // a few fallen petals on the soil
    for (let k = 0; k < 8; k++) {
      const g = blade(0.035, 0.03, 0, 0.05, 0.5);
      const a = c.r() * Math.PI * 2, d = 0.12 + c.r() * 0.25;
      c.parts.push(paint(place(g, [Math.cos(a) * d, 0.012, Math.sin(a) * d], [Math.PI / 2, c.r() * 6, 0]), c.flower, 0.05, c.r));
    }
  }
}

type LookId = 'tulip' | 'lavender' | 'lily' | 'hydrangea' | 'rose' | 'sunflower' | 'sakura';
const BUILDERS: Record<LookId, (c: Ctx) => void> = { tulip, lavender, lily, hydrangea, rose, sunflower, sakura };

/** Returns a mesh standing at the origin (soil level) and its approximate height. */
export function buildPlant(look: Look): { mesh: Mesh; height: number } {
  const r = rng(look.seed * 7 + 13);
  const sp = speciesOf(look.species);
  const flower = new Color(sp.colors[Math.floor(r() * sp.colors.length)]).offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.05);
  const parts: BufferGeometry[] = [];
  const c: Ctx = {
    r, parts, flower,
    veg: Math.max(0.12, smooth((look.t - 0.04) / 0.68)),
    bud: look.stage === 3 ? smooth((look.t - 0.72) / 0.28) : 0,
    bloom: look.stage === 4,
    droop: look.thirsty ? 0.45 : 0,
    col: (x) => { const k = new Color(x); return look.thirsty ? k.lerp(DRY, 0.45) : k; },
    multi: look.species === 'rainbow' ? [...sp.colors].sort(() => r() - 0.5).map((x) => new Color(x)) : null,
  };
  if (look.thirsty) c.flower = c.flower.clone().lerp(DRY, 0.3);
  mound(c);
  if (look.stage === 0) { /* just the seed */ }
  else if (look.stage === 1) sprout(c, 0.05 + 0.1 * smooth((look.t - 0.06) / 0.24));
  else BUILDERS[(sp.look in BUILDERS ? sp.look : 'tulip') as LookId](c);
  const geo = merge(parts);
  geo.computeBoundingBox();
  const mesh = new Mesh(geo, plantMaterial);
  mesh.scale.setScalar(PLANT_SCALE);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, height: geo.boundingBox!.max.y * PLANT_SCALE };
}
