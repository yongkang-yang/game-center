// The little stream that runs out of the pond and spills off the island edge as a waterfall (fading into
// mist below), plus a handful of rock-and-grass chunks floating around the island.
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, Material, Mesh,
  MeshStandardMaterial, RepeatWrapping, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, NormalBlending,
} from 'three';
import { Geo, P, Rand } from './artisan';
import * as art from './scenery';
import type { Season } from './scenery';

type V2 = [number, number];

/** Streaky water: pale blue with soft white foam lines, tiling along v (flow direction). */
function waterTexture(foam = 0.55) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, '#8ccbe3'); grd.addColorStop(0.5, '#b9e4f2'); grd.addColorStop(1, '#8ccbe3');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 256);
  const r = new Rand(31);
  for (let i = 0; i < 46; i++) {
    const x = r.uniform(2, 62), y = r.uniform(0, 256), h = r.uniform(18, 70), w = r.uniform(1.5, 4);
    g.fillStyle = `rgba(255,255,255,${(r.uniform(0.35, 1) * foam).toFixed(2)})`;
    g.beginPath(); g.ellipse(x, y, w, h / 2, 0, 0, Math.PI * 2); g.fill();
    // wrap so the texture tiles vertically
    g.beginPath(); g.ellipse(x, y - 256, w, h / 2, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(x, y + 256, w, h / 2, 0, 0, Math.PI * 2); g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Alpha that fades along v (bottom of the fall) and softly at both side edges. */
function fadeTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const v = y / 127, u = x / 31;
    const along = v < 0.55 ? 1 : Math.max(0, 1 - (v - 0.55) / 0.45);
    const side = Math.min(1, Math.min(u, 1 - u) * 5);
    const a = Math.round(255 * along * (0.5 + 0.5 * side));
    const i = (y * 32 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = a; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return new CanvasTexture(c);
}

function mistTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.45, 'rgba(240,248,255,0.35)'); gr.addColorStop(1, 'rgba(240,248,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

/** A ribbon through `pts` (centre line), `width(i)` wide, oriented by `side(i)`; uv.v runs along the ribbon. */
function ribbon(pts: Vector3[], side: (i: number) => Vector3, width: (i: number) => number, vScale: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let len = 0;
  pts.forEach((p, i) => {
    if (i) len += p.distanceTo(pts[i - 1]);
    const s = side(i).clone().multiplyScalar(width(i) / 2);
    pos.push(p.x - s.x, p.y - s.y, p.z - s.z, p.x + s.x, p.y + s.y, p.z + s.z);
    const v = len * vScale;
    uv.push(0, v, 1, v);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { g, len };
}

export class Waterfall {
  group = new Group();
  private flowTex: CanvasTexture;
  private fallTex: CanvasTexture;
  private mists: { sp: Sprite; phase: number; base: Vector3; spread: number }[] = [];
  private fallMat: MeshStandardMaterial;
  private streamMat: MeshStandardMaterial;
  /** Points of the stream centre line on the ground (for keeping wildflowers off it). */
  readonly path: V2[] = [];

  /**
   * @param from where the stream leaves the pond (on the pond rim)
   * @param lip the island edge where it falls
   * @param drop how far the water falls before it has turned to mist
   */
  constructor(from: V2, lip: V2, drop: number) {
    const out = new Vector3(lip[0] - from[0], 0, lip[1] - from[1]).normalize();
    const side = new Vector3(-out.z, 0, out.x);
    this.flowTex = waterTexture(0.5);
    this.fallTex = waterTexture(0.8);
    this.fallTex.repeat.set(1, 1);
    this.streamMat = new MeshStandardMaterial({ map: this.flowTex, color: '#86c6e0', emissive: '#3f8fb8', emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.95, depthWrite: false });
    this.fallMat = new MeshStandardMaterial({ map: this.fallTex, alphaMap: fadeTexture(), color: '#d4eef8', emissive: '#5aaed0', emissiveIntensity: 0.35, roughness: 0.3, transparent: true, side: DoubleSide, depthWrite: false });

    // the stream: a gently meandering ribbon just above the grass
    const n = 10, stream: Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const wob = Math.sin(f * Math.PI * 1.6) * 0.12;
      const x = from[0] + (lip[0] - from[0]) * f + side.x * wob, z = from[1] + (lip[1] - from[1]) * f + side.z * wob;
      stream.push(new Vector3(x, 0.035 - f * 0.02, z));
      this.path.push([x, z]);
    }
    const st = ribbon(stream, () => side, (i) => 0.5 + i / n * 0.04, 0.55);
    const sm = new Mesh(st.g, this.streamMat);
    sm.receiveShadow = true;
    sm.renderOrder = 2;
    this.group.add(sm);

    // the fall: water leaves the lip with a little forward speed and drops (a parabola), widening
    const m = 26, fall: Vector3[] = [];
    const L = stream[stream.length - 1];
    for (let i = 0; i <= m; i++) {
      const f = i / m;
      const y = -f * drop, ahead = 0.12 + Math.sqrt(f) * 1.35;
      fall.push(new Vector3(L.x + out.x * ahead, L.y + y, L.z + out.z * ahead));
    }
    const fr = ribbon(fall, () => side, (i) => 0.55 + (i / m) * 0.8, 0.32);
    // alpha fades along the whole fall: normalise v to 0..1 for the alphaMap, keep flow tiling on the map
    const uvs = fr.g.getAttribute('uv');
    const flowV: number[] = [];
    for (let i = 0; i < uvs.count; i++) flowV.push(uvs.getX(i), uvs.getY(i));
    for (let i = 0; i < uvs.count; i++) uvs.setY(i, uvs.getY(i) / (fr.len * 0.32));
    fr.g.setAttribute('uv1', new Float32BufferAttribute(flowV, 2));
    this.fallTex.channel = 1; // the streaks tile with real length (uv1); the fade uses the normalised uv
    const fm = new Mesh(fr.g, this.fallMat);
    fm.renderOrder = 3;
    this.group.add(fm);

    // stones along the banks and at the lip
    const g = new Geo(), r = new Rand(404);
    stream.forEach((p, i) => {
      if (i % 2 || i < 2) return;
      for (const s of [-1, 1]) {
        const off = 0.33 + r.uniform(0, 0.08);
        g.ell(p.x + side.x * off * s + r.uniform(-0.05, 0.05), 0.02, p.z + side.z * off * s, r.uniform(0.09, 0.15), r.uniform(0.05, 0.09), r.uniform(0.08, 0.13), r.choice([P.stone, P.stone2, P.rock2]), 6, 3);
      }
    });
    for (const s of [-1, 1]) g.ell(L.x + side.x * 0.36 * s, -0.02, L.z + side.z * 0.36 * s, 0.2, 0.14, 0.18, r.choice([P.rock1, P.rock2]), 7, 3);
    this.group.add(g.toGroup({ cast: true, receive: true }));

    // spray: a soft puff where the water leaves the lip and a cloud of mist where it fades out
    const tex = mistTexture();
    const bottom = fall[Math.round(m * 0.72)];
    for (let k = 0; k < 9; k++) {
      const top = k < 2;
      const sp = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, blending: top ? AdditiveBlending : NormalBlending, fog: true }));
      const base = top ? fall[2].clone() : bottom.clone();
      sp.renderOrder = 4;
      this.group.add(sp);
      this.mists.push({ sp, phase: k / 9, base, spread: top ? 0.25 : 1.1 });
    }
    this.group.traverse((o) => { o.userData.noAO = true; });
  }

  update(t: number, wind = 0) {
    this.flowTex.offset.y = -t * 0.55;
    this.fallTex.offset.y = -t * 1.6;
    for (const m of this.mists) {
      const f = (t * (m.spread < 0.5 ? 0.9 : 0.28) + m.phase) % 1;
      const s = (m.spread < 0.5 ? 0.5 : 1.6) + f * m.spread * 2.2;
      m.sp.scale.set(s, s, 1);
      m.sp.position.set(m.base.x + Math.sin(m.phase * 40) * m.spread * f + wind * 0.02 * f, m.base.y + (m.spread < 0.5 ? f * 0.2 : -f * 1.4), m.base.z + Math.cos(m.phase * 40) * m.spread * f);
      (m.sp.material as SpriteMaterial).opacity = Math.sin(f * Math.PI) * (m.spread < 0.5 ? 0.35 : 0.42);
    }
  }

  /** Night/overcast: the water picks up less sky light. */
  setLight(day: number) {
    this.streamMat.emissiveIntensity = 0.1 + 0.2 * day;
    this.fallMat.emissiveIntensity = 0.12 + 0.25 * day;
    for (const m of this.mists) (m.sp.material as SpriteMaterial).color = new Color().setScalar(0.45 + 0.55 * day);
  }

  /** Is (x, z) on or right next to the stream? */
  near(x: number, z: number, pad = 0.45) {
    return this.path.some(([px, pz]) => Math.hypot(x - px, z - pz) < pad);
  }
}

/** Rock-and-grass chunks drifting around the island, slowly bobbing and turning. */
export class Debris {
  group = new Group();
  private chunks: { m: Mesh; y: number; phase: number; spin: number }[] = [];
  constructor(mat: Material, season: Season, avoid: number[]) {
    const r = new Rand(808);
    let placed = 0;
    for (let tries = 0; placed < 9 && tries < 60; tries++) {
      const a = r.uniform(0, Math.PI * 2);
      if (avoid.some((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.42)) continue;
      const rad = r.uniform(10.6, 14.5), s = r.uniform(0.32, 0.85);
      const g = new Geo();
      const wob = r.uniform(0, 6);
      art.island(g, (q) => s * (1 + 0.14 * Math.sin(q * 3 + wob)), 0, 0, 0, s * r.uniform(1.4, 2.1), 900 + placed, season, { vines: placed % 3 === 0 ? 2 : 0, pillars: 0, stones: 0 });
      if (s > 0.6 && placed % 2 === 0) g.ell(0.1 * s, 0.05, 0, 0.22 * s, 0.16 * s, 0.2 * s, P.leaf2, 6, 3);
      const m = new Mesh(g.geometry('all')!, mat);
      m.castShadow = true; m.receiveShadow = true;
      const y = r.uniform(-4.2, -0.6);
      m.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      m.rotation.y = r.uniform(0, 6);
      this.group.add(m);
      this.chunks.push({ m, y, phase: r.uniform(0, 6), spin: r.uniform(-0.05, 0.05) });
      placed++;
    }
  }
  update(t: number, dt: number) {
    for (const c of this.chunks) {
      c.m.position.y = c.y + Math.sin(t * 0.45 + c.phase) * 0.22;
      c.m.rotation.y += c.spin * dt;
      c.m.rotation.z = Math.sin(t * 0.3 + c.phase) * 0.03;
    }
  }
}
