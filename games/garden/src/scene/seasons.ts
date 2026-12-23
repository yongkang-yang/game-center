// Seasons: which season it is (with a soft blend into the next one over its last weeks), seasonal
// palettes, and the ambient touches — falling leaves in autumn, drifting blossom in spring, fireflies on
// summer nights, chimney smoke when it's cold, glittering diamond dust on clear winter days.
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshStandardMaterial,
  PlaneGeometry, Points, PointsMaterial, Quaternion, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, Color, Euler,
} from 'three';
import { previewDate } from '../preview-date';
import type { Season } from './scenery';

const PREVIEW = previewDate();
const ORDER: Season[] = ['winter', 'spring', 'summer', 'autumn'];
/** Season of a date and how far it has blended into the next one (0..1 over the season's last ~3 weeks). */
export function seasonAt(d = PREVIEW ?? new Date()) {
  const m = d.getMonth() + 1, day = d.getDate();
  const season: Season = m <= 2 || m === 12 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn';
  const lastMonth = { winter: 2, spring: 5, summer: 8, autumn: 11 }[season];
  const next = ORDER[(ORDER.indexOf(season) + 1) % 4];
  // days left in the season (approximate; months of 30.5 days)
  const daysLeft = m === lastMonth ? 31 - day : 99;
  const w = Math.max(0, Math.min(1, (21 - daysLeft) / 21)) * 0.6; // at most 60% of the next season's colours
  return { season, next, w };
}

/** How far through its season a date is, 0..1, in half-month steps, so trees change little by little without being rebuilt daily. */
export function seasonProgress(d = PREVIEW ?? new Date()) {
  const month = d.getMonth(), half = (month + 1) % 3 * 2 + (d.getDate() > 15 ? 1 : 0); // December, March, June and September open a season
  return half / 5;
}

/** A palette that is mostly `cur` with a share `w` of `next` — leaves turning gradually instead of overnight. */
export function blendPalette(cur: string[], next: string[], w: number) {
  if (w <= 0) return cur;
  const n = 10, k = Math.round(w * n), out: string[] = [];
  for (let i = 0; i < n; i++) out.push(i < k ? next[i % next.length] : cur[i % cur.length]);
  return out;
}

const LEAF: Record<Season, string[]> = {
  spring: ['#fbd0dd', '#f6b9cd', '#fde6ee', '#ffffff'],
  summer: ['#7fa84f', '#6f9a46'],
  autumn: ['#d9682f', '#e08a3a', '#c8452e', '#e3a548', '#b8362a'],
  winter: ['#b07c3f', '#c4924a', '#99623a'],
};

/** `id`: the landscape piece a fixed emitter belongs to (an original tree), so clearing it stops the leaves. */
type Emitter = { x: number; y: number; z: number; r: number; kind?: 'sakura' | 'maple' | 'orange' | 'tree'; id?: string };

/** A tiny four-point glint for the winter diamond dust. */
function glintTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const core = g.createRadialGradient(16, 16, 0, 16, 16, 7);
  core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core; g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.beginPath(); g.moveTo(16, 1); g.lineTo(17.2, 16); g.lineTo(16, 31); g.lineTo(14.8, 16); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(1, 16); g.lineTo(16, 14.8); g.lineTo(31, 16); g.lineTo(16, 17.2); g.closePath(); g.fill();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}
const DUST = 90, DUST_X = 9, DUST_Z = 8, DUST_TOP = 5.5;

function smokeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(240,236,232,0.85)'); gr.addColorStop(0.5, 'rgba(225,220,216,0.35)'); gr.addColorStop(1, 'rgba(220,216,212,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

export class SeasonFx {
  group = new Group();
  private leaves: InstancedMesh;
  private leafState: { p: Vector3; v: Vector3; rot: Euler; spin: Vector3; life: number; age: number; on: boolean }[] = [];
  private emitters: Emitter[] = [];
  private fixed: Emitter[] = [];
  private planted: Emitter[] = [];
  private gone = new Set<string>();
  private smoke: { s: Sprite; age: number }[] = [];
  private smokeOn = false;
  /** Winter diamond dust: a few ice glints drifting down through the low sun, each twinkling on its own beat. */
  private dust: Points<BufferGeometry, PointsMaterial> | null = null;
  private sparkleOn = false;
  private chimney: Vector3;
  private flies: Points;
  private m = new Matrix4(); private q = new Quaternion(); private one = new Vector3(1, 1, 1); private hidden = new Vector3(0, -999, 0);
  private acc = 0; private smokeAcc = 0;
  constructor(public season: Season, chimney: Vector3, fixed: Emitter[]) {
    this.chimney = chimney;
    this.fixed = fixed; this.emitters = [...fixed];
    const N = 70;
    this.leaves = new InstancedMesh(new PlaneGeometry(0.11, 0.075), new MeshStandardMaterial({ side: DoubleSide, roughness: 0.9 }), N);
    const col = new Color();
    const pal = LEAF[season].length ? LEAF[season] : ['#ffffff'];
    for (let i = 0; i < N; i++) {
      this.leaves.setColorAt(i, col.set(pal[i % pal.length]));
      this.leafState.push({ p: new Vector3(), v: new Vector3(), rot: new Euler(), spin: new Vector3(), life: 0, age: 0, on: false });
      this.m.compose(this.hidden, this.q, this.one); this.leaves.setMatrixAt(i, this.m);
    }
    this.leaves.frustumCulled = false;
    this.leaves.userData.noAO = true;
    this.group.add(this.leaves);
    // fireflies on summer nights (a soft cloud drifting over the island)
    const pts: number[] = [];
    for (let k = 0; k < 40; k++) pts.push((Math.random() - 0.5) * 13, 0.3 + Math.random() * 2, (Math.random() - 0.5) * 11);
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts, 3));
    this.flies = new Points(g, new PointsMaterial({ color: '#fff1a0', size: 0.14, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
    this.flies.userData.base = pts;
    this.flies.userData.noAO = true;
    this.group.add(this.flies);
    if (season === 'winter') {
      const pos = new Float32Array(DUST * 3), col = new Float32Array(DUST * 3), beat = new Float32Array(DUST * 2);
      for (let k = 0; k < DUST; k++) {
        pos.set([(Math.random() - 0.5) * DUST_X * 2, 0.4 + Math.random() * DUST_TOP, (Math.random() - 0.5) * DUST_Z * 2], k * 3);
        beat.set([0.6 + Math.random() * 1.4, Math.random() * Math.PI * 2], k * 2);
      }
      const dg = new BufferGeometry();
      dg.setAttribute('position', new Float32BufferAttribute(pos, 3));
      dg.setAttribute('color', new Float32BufferAttribute(col, 3));
      this.dust = new Points(dg, new PointsMaterial({ map: glintTexture(), size: 0.16, vertexColors: true, transparent: true, opacity: 0,
        blending: AdditiveBlending, depthWrite: false }));
      this.dust.userData.beat = beat;
      this.dust.userData.noAO = true;
      this.dust.frustumCulled = false;
      this.group.add(this.dust);
    }
    const tex = smokeTexture();
    for (let k = 0; k < 10; k++) {
      const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData.noAO = true;
      this.group.add(s);
      this.smoke.push({ s, age: k * 0.6 });
    }
  }

  /** Player-planted trees also drop petals or leaves. */
  setTrees(list: { x: number; z: number; stage: number; kind: 'sakura' | 'maple' | 'orange' }[]) {
    this.planted = list.filter((t) => t.stage >= 1).map((t) => ({ x: t.x, y: t.stage === 2 ? 2.2 : 1.3, z: t.z, r: t.stage === 2 ? 0.8 : 0.45, kind: t.kind }));
    this.rebuild();
  }
  /** Original trees that are cleared right now (and haven't grown back) drop nothing. */
  setGone(ids: Iterable<string>) {
    this.gone = new Set(ids);
    this.rebuild();
  }
  private rebuild() { this.emitters = [...this.fixed.filter((e) => !e.id || !this.gone.has(e.id)), ...this.planted]; }

  /** Cold or late evening in autumn/winter: smoke from the chimney. */
  setSmoke(on: boolean) { this.smokeOn = on; }
  /** Clear winter daylight: let the diamond dust glitter (it fades in and out over a few seconds). */
  setSparkle(on: boolean) { this.sparkleOn = on; }
  setChimney(position: Vector3) { this.chimney.copy(position); }

  update(t: number, dt: number, night: boolean, wind: number) {
    // which emitters drop things this season
    const active = this.emitters.filter((e) =>
      this.season === 'autumn' ? e.kind === 'tree' || e.kind === 'maple' || e.kind === 'sakura'
      : this.season === 'spring' ? e.kind === 'sakura'
      : this.season === 'summer' ? e.kind === 'sakura' || e.kind === 'tree' : e.kind === 'tree' || e.kind === 'maple');
    const rate = this.season === 'autumn' ? 9 : this.season === 'spring' ? 6 : this.season === 'summer' ? 1.2 : 0.35; // per second, spread over emitters
    this.acc += dt * rate * (active.length ? 1 : 0);
    while (this.acc >= 1) {
      this.acc -= 1;
      const e = active[Math.floor(Math.random() * active.length)];
      const L = this.leafState.find((x) => !x.on);
      if (!L) break;
      const a = Math.random() * Math.PI * 2, d = Math.random() * e.r;
      L.p.set(e.x + Math.cos(a) * d, e.y + (Math.random() - 0.3) * 0.6, e.z + Math.sin(a) * d);
      L.v.set((Math.random() - 0.5) * 0.2, -0.28 - Math.random() * 0.15, (Math.random() - 0.5) * 0.2);
      L.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      L.spin.set(1 + Math.random() * 2, 0.5 + Math.random(), 1 + Math.random() * 2);
      L.age = 0; L.life = 9; L.on = true;
    }
    const sway = 0.35 + Math.min(wind, 15) * 0.04;
    this.leafState.forEach((L, i) => {
      if (!L.on) return;
      L.age += dt;
      if (L.p.y > 0.02) {
        L.p.x += (L.v.x + Math.sin(t * 1.7 + i) * sway) * dt;
        L.p.z += (L.v.z + Math.cos(t * 1.3 + i) * sway * 0.6) * dt;
        L.p.y += L.v.y * dt;
        L.rot.x += L.spin.x * dt; L.rot.y += L.spin.y * dt;
      } else { L.p.y = 0.02; L.rot.x = -Math.PI / 2; L.rot.y = 0; }
      if (L.age > L.life) { L.on = false; this.m.compose(this.hidden, this.q, this.one); this.leaves.setMatrixAt(i, this.m); return; }
      this.q.setFromEuler(L.rot);
      const s = L.age > L.life - 1.5 ? (L.life - L.age) / 1.5 : 1;
      this.m.compose(L.p, this.q, new Vector3(s, s, s));
      this.leaves.setMatrixAt(i, this.m);
    });
    this.leaves.instanceMatrix.needsUpdate = true;

    // fireflies: summer (and late spring) nights
    const fm = this.flies.material as PointsMaterial;
    const want = night && (this.season === 'summer' || this.season === 'spring') ? 0.4 + 0.5 * Math.abs(Math.sin(t * 1.6)) : 0;
    fm.opacity += (want - fm.opacity) * Math.min(1, dt * 2);
    if (fm.opacity > 0.01) {
      const pos = this.flies.geometry.getAttribute('position'), base = this.flies.userData.base as number[];
      for (let k = 0; k < pos.count; k++) pos.setXYZ(k, base[k * 3] + Math.sin(t * 0.5 + k) * 0.5, base[k * 3 + 1] + Math.sin(t * 0.8 + k * 1.3) * 0.3, base[k * 3 + 2] + Math.cos(t * 0.45 + k) * 0.5);
      pos.needsUpdate = true;
    }

    if (this.dust) {
      const dm = this.dust.material;
      dm.opacity += ((this.sparkleOn ? 0.9 : 0) - dm.opacity) * Math.min(1, dt * 0.5);
      if (dm.opacity > 0.01) {
        const pa = this.dust.geometry.getAttribute('position') as Float32BufferAttribute, p = pa.array as Float32Array;
        const ca = this.dust.geometry.getAttribute('color') as Float32BufferAttribute, c = ca.array as Float32Array;
        const beat = this.dust.userData.beat as Float32Array, drift = 0.05 + Math.min(wind, 12) * 0.02;
        for (let k = 0; k < DUST; k++) {
          const i = k * 3;
          p[i] += drift * dt; p[i + 1] -= 0.06 * dt; p[i + 2] += Math.sin(t * 0.3 + k) * 0.03 * dt;
          if (p[i + 1] < 0.3 || p[i] > DUST_X) { p[i] = -DUST_X + Math.random() * 2; p[i + 1] = 0.6 + Math.random() * DUST_TOP; p[i + 2] = (Math.random() - 0.5) * DUST_Z * 2; }
          // mostly dark, with a short sharp glint now and then, slightly cool or warm
          const s = Math.sin(t * beat[k * 2] + beat[k * 2 + 1]), g = s > 0.82 ? (s - 0.82) / 0.18 : 0, b = g * g;
          c[i] = b * 0.95; c[i + 1] = b * 0.97; c[i + 2] = b;
        }
        pa.needsUpdate = true; ca.needsUpdate = true;
      }
    }

    // chimney smoke: puffs rise, grow, drift with the wind and fade
    this.smokeAcc += dt;
    for (const p of this.smoke) {
      p.age += dt;
      if (p.age > 6) p.age -= 6;
      const k = p.age / 6;
      const sm = p.s.material as SpriteMaterial;
      sm.opacity = this.smokeOn ? Math.sin(k * Math.PI) * 0.45 : Math.max(0, sm.opacity - dt * 0.3);
      p.s.position.set(this.chimney.x + k * (0.6 + wind * 0.08), this.chimney.y + 0.2 + k * 2.2, this.chimney.z + Math.sin(k * 4 + p.age) * 0.15);
      p.s.scale.setScalar(0.35 + k * 1.1);
    }
  }
}
