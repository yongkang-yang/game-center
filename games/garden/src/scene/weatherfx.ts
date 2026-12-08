// Weather effects around the island: rain streaks, snowflakes, hail, lightning bolts.
// The sky, light and fog changes live in World.applyTime; this only owns the particles and the bolt.
import {
  BufferGeometry, Float32BufferAttribute, LineSegments, LineBasicMaterial, Points, PointsMaterial, Group, CanvasTexture,
  Mesh, MeshBasicMaterial, CylinderGeometry, Quaternion, Vector3, AdditiveBlending,
} from 'three';
import type { WeatherKind } from '../sim';

const AREA_X = 16, AREA_Z = 14, TOP = 16;
// Azimuth (around the island centre) the default camera looks towards: bolts strike in that arc so they are seen.
const FORWARD = Math.atan2(-17, -12);
const BOLT_GEO = new CylinderGeometry(1, 1, 1, 5, 1, true);

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

/** Hard-edged round stone with a faint grey rim, so hail reads as white dots even on a pale sky. */
function stoneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(120,135,155,.85)'; g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(16, 16, 11, 0, Math.PI * 2); g.fill();
  return new CanvasTexture(c);
}

interface Recipe { rain: number; len: number; speed: number; snow: number; hail: number; bolts: boolean }
const RECIPES: Partial<Record<WeatherKind, Recipe>> = {
  drizzle: { rain: 700, len: 0.25, speed: 14, snow: 0, hail: 0, bolts: false },
  rain: { rain: 1600, len: 0.38, speed: 19, snow: 0, hail: 0, bolts: false },
  heavy: { rain: 3000, len: 0.5, speed: 24, snow: 0, hail: 0, bolts: false },
  thunder: { rain: 2600, len: 0.5, speed: 24, snow: 0, hail: 0, bolts: true },
  sleet: { rain: 1000, len: 0.3, speed: 16, snow: 500, hail: 0, bolts: false },
  snow: { rain: 0, len: 0, speed: 0, snow: 1600, hail: 0, bolts: false },
  hail: { rain: 700, len: 0.4, speed: 20, snow: 0, hail: 900, bolts: false },
};

export class WeatherFx {
  group = new Group();
  readonly precipitation = new Group();

  constructor() {
    this.group.add(this.precipitation);
  }
  private rain: LineSegments<BufferGeometry, LineBasicMaterial> | null = null;
  private snow: Points<BufferGeometry, PointsMaterial> | null = null;
  private hail: Points<BufferGeometry, PointsMaterial> | null = null;
  private bolt: Group | null = null;
  private boltGlow: MeshBasicMaterial | null = null;
  private boltCore: MeshBasicMaterial | null = null;
  private recipe: Recipe | null = null;
  private wind = 0;
  private nextBolt = 2;
  private boltLife = 0;
  /** 0..1 lightning flash brightness (World adds it to the lights). */
  flash = 0;
  onThunder: ((distance: number) => void) | null = null;
  private tex = flakeTexture();
  private stone = stoneTexture();

  set(kind: WeatherKind | null, wind: number, low: boolean) {
    const r = kind ? RECIPES[kind] ?? null : null;
    this.wind = Math.min(14, wind);
    if (r === this.recipe && this.lowMode === low) return;
    this.recipe = r;
    this.lowMode = low;
    for (const o of [this.rain, this.snow, this.hail]) if (o) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
    this.rain = this.snow = this.hail = null;
    if (!r) return;
    const k = low ? 0.45 : 1;
    if (r.rain) {
      const n = Math.round(r.rain * k), pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * AREA_X * 2, y = Math.random() * TOP, z = (Math.random() - 0.5) * AREA_Z * 2;
        pos.set([x, y, z, x, y - r.len, z], i * 6);
      }
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      this.rain = new LineSegments(g, new LineBasicMaterial({ color: '#cfe2f2', transparent: true, opacity: 0.55 }));
      this.rain.frustumCulled = false;
      this.precipitation.add(this.rain);
    }
    const pts = (n: number, size: number, color: string, map = this.tex) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * AREA_X * 2, Math.random() * TOP, (Math.random() - 0.5) * AREA_Z * 2], i * 3);
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      const p = new Points(g, new PointsMaterial({ color, size, map, transparent: true, depthWrite: false, sizeAttenuation: true }));
      p.frustumCulled = false;
      this.precipitation.add(p);
      return p;
    };
    if (r.snow) this.snow = pts(Math.round(r.snow * k), 0.16, '#ffffff');
    // BD-337: hail stones are big and bright white so they read as white dots against the dark overcast sky
    if (r.hail) this.hail = pts(Math.round(r.hail * k), 0.2, '#ffffff', this.stone);
  }
  private lowMode = false;

  update(dt: number, t: number) {
    const r = this.recipe;
    const drift = this.wind * 0.08;
    if (this.rain && r) {
      const a = this.rain.geometry.getAttribute('position') as Float32BufferAttribute, p = a.array as Float32Array;
      const dy = r.speed * dt, dx = drift * r.speed * 0.05 * dt;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= dy; p[i + 4] -= dy; p[i] += dx; p[i + 3] += dx;
        if (p[i + 4] < -1) {
          const x = (Math.random() - 0.5) * AREA_X * 2, z = (Math.random() - 0.5) * AREA_Z * 2, y = TOP + Math.random() * 2;
          p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = x - drift * r.len * 0.3; p[i + 4] = y - r.len; p[i + 5] = z;
        }
      }
      a.needsUpdate = true;
    }
    const fall = (pts: Points | null, speed: number, sway: number) => {
      if (!pts) return;
      const a = pts.geometry.getAttribute('position') as Float32BufferAttribute, p = a.array as Float32Array;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] -= speed * dt;
        p[i] += (Math.sin(t * 1.3 + i) * sway + drift * 0.6) * dt;
        p[i + 2] += Math.cos(t * 1.1 + i * 0.7) * sway * dt;
        if (p[i + 1] < -0.5) { p[i] = (Math.random() - 0.5) * AREA_X * 2; p[i + 1] = TOP; p[i + 2] = (Math.random() - 0.5) * AREA_Z * 2; }
      }
      a.needsUpdate = true;
    };
    fall(this.snow, 1.1, 0.5);
    fall(this.hail, 15, 0.15);

    // lightning
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.bolt) {
      this.boltLife -= dt;
      // flicker: two quick pulses, then fade out
      const f = this.boltLife > 0.3 ? 1 : this.boltLife > 0.22 ? 0.25 : this.boltLife > 0.14 ? 1 : Math.max(0, this.boltLife / 0.14);
      if (this.boltCore) this.boltCore.opacity = f;
      if (this.boltGlow) this.boltGlow.opacity = 0.5 * f;
      if (this.boltLife <= 0) this.clearBolt();
    }
    if (r?.bolts) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 3 + Math.random() * 7;
        this.strike();
      }
    }
  }

  private clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.traverse((o) => { if (o instanceof Mesh) o.geometry !== BOLT_GEO && o.geometry.dispose(); });
    this.bolt = null; this.boltCore?.dispose(); this.boltGlow?.dispose(); this.boltCore = this.boltGlow = null;
  }

  /** One lightning bolt in front of the default camera (BD-337: the old bolt landed anywhere around the island and was one thin pixel line). */
  strike() {
    const a = FORWARD + (Math.random() - 0.5) * 0.9, d = 24 + Math.random() * 24;
    const base = new Vector3(Math.cos(a) * d, -4, Math.sin(a) * d);
    this.clearBolt();
    const grp = new Group();
    const core = new MeshBasicMaterial({ color: '#fff4b8', transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false });
    const glow = new MeshBasicMaterial({ color: '#7f98ff', transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false });
    const up = new Vector3(0, 1, 0), q = new Quaternion();
    const seg = (p0: Vector3, p1: Vector3, r: number) => {
      const dir = p1.clone().sub(p0), len = dir.length();
      for (const [mat, k] of [[core, 1], [glow, 3.2]] as const) {
        const m = new Mesh(BOLT_GEO, mat);
        m.position.copy(p0).addScaledVector(dir, 0.5);
        m.quaternion.copy(q.setFromUnitVectors(up, dir.normalize()));
        m.scale.set(r * k, len, r * k);
        m.frustumCulled = false;
        grp.add(m);
      }
    };
    const top = base.clone().setY(30), path: Vector3[] = [top.clone()];
    const N = 12;
    for (let i = 1; i < N; i++) {
      const t = i / N, p = top.clone().lerp(base, t);
      p.x += (Math.random() - 0.5) * 3.2; p.z += (Math.random() - 0.5) * 3.2;
      path.push(p);
    }
    path.push(base.clone());
    for (let i = 0; i < path.length - 1; i++) seg(path[i], path[i + 1], 0.13);
    // two short side branches
    for (let b = 0; b < 2; b++) {
      let p = path[3 + Math.floor(Math.random() * 6)].clone();
      const sx = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random());
      for (let i = 0; i < 4; i++) {
        const n = p.clone().add(new Vector3(sx * (0.8 + Math.random()), -2.2 - Math.random(), (Math.random() - 0.5) * 2));
        seg(p, n, 0.07); p = n;
      }
    }
    this.bolt = grp; this.boltCore = core; this.boltGlow = glow;
    this.group.add(grp);
    this.boltLife = 0.45;
    this.flash = 1;
    this.onThunder?.(d);
  }
}
