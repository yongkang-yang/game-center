// Weather effects around the island: rain streaks, snowflakes, hail, lightning bolts.
// The sky, light and fog changes live in World.applyTime; this only owns the particles and the bolt.
import {
  BufferGeometry, Float32BufferAttribute, LineSegments, LineBasicMaterial, Points, PointsMaterial, Group, CanvasTexture,
  Line, Vector3, AdditiveBlending,
} from 'three';
import type { WeatherKind } from '../sim';

const AREA_X = 16, AREA_Z = 14, TOP = 16;

function flakeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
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
  hail: { rain: 900, len: 0.4, speed: 20, snow: 0, hail: 700, bolts: false },
};

export class WeatherFx {
  group = new Group();
  private rain: LineSegments | null = null;
  private snow: Points | null = null;
  private hail: Points | null = null;
  private bolt: Line | null = null;
  private recipe: Recipe | null = null;
  private wind = 0;
  private nextBolt = 4;
  private boltLife = 0;
  /** 0..1 lightning flash brightness (World adds it to the lights). */
  flash = 0;
  onThunder: ((distance: number) => void) | null = null;
  private tex = flakeTexture();

  set(kind: WeatherKind | null, wind: number, low: boolean) {
    const r = kind ? RECIPES[kind] ?? null : null;
    this.wind = Math.min(14, wind);
    if (r === this.recipe && this.lowMode === low) return;
    this.recipe = r;
    this.lowMode = low;
    for (const o of [this.rain, this.snow, this.hail]) if (o) { this.group.remove(o); o.geometry.dispose(); }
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
      this.group.add(this.rain);
    }
    const pts = (n: number, size: number, color: string) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * AREA_X * 2, Math.random() * TOP, (Math.random() - 0.5) * AREA_Z * 2], i * 3);
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      const p = new Points(g, new PointsMaterial({ color, size, map: this.tex, transparent: true, depthWrite: false, sizeAttenuation: true }));
      p.frustumCulled = false;
      this.group.add(p);
      return p;
    };
    if (r.snow) this.snow = pts(Math.round(r.snow * k), 0.16, '#ffffff');
    if (r.hail) this.hail = pts(Math.round(r.hail * k), 0.09, '#eef6ff');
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
    fall(this.hail, 13, 0);

    // lightning
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.bolt) { this.boltLife -= dt; if (this.boltLife <= 0) { this.group.remove(this.bolt); this.bolt.geometry.dispose(); this.bolt = null; } }
    if (r?.bolts) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.nextBolt = 5 + Math.random() * 12;
        this.strike();
      }
    }
  }

  private strike() {
    const a = Math.random() * Math.PI * 2, d = 25 + Math.random() * 45;
    const base = new Vector3(Math.cos(a) * d, -4, Math.sin(a) * d - 10);
    const pts: Vector3[] = [];
    let p = base.clone().setY(30);
    for (let k = 0; k < 12; k++) { pts.push(p.clone()); p = p.clone().add(new Vector3((Math.random() - 0.5) * 3, -(30 - base.y) / 12, (Math.random() - 0.5) * 3)); }
    pts.push(base);
    const g = new BufferGeometry().setFromPoints(pts);
    if (this.bolt) { this.group.remove(this.bolt); this.bolt.geometry.dispose(); }
    this.bolt = new Line(g, new LineBasicMaterial({ color: '#f4f0ff', transparent: true, opacity: 0.95, blending: AdditiveBlending }));
    this.group.add(this.bolt);
    this.boltLife = 0.18;
    this.flash = 1;
    this.onThunder?.(d);
  }
}
