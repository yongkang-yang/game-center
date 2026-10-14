// The little chalkboard on an easel by the cottage door, and fireworks for birthdays and anniversaries.
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, NormalBlending,
  PlaneGeometry, Points, PointsMaterial, SRGBColorSpace,
} from 'three';
import { Geo, P } from './artisan';

const W = 512, H = 384;

function chalkTexture(headline: string, sub: string, festive: boolean) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // slate with a little smudged chalk dust
  g.fillStyle = '#2d3a33'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 140; k++) {
    g.fillStyle = `rgba(230,236,226,${(Math.random() * 0.05).toFixed(3)})`;
    g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, 10 + Math.random() * 40, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2); g.fill();
  }
  const font = '"Hannotate SC", "Kaiti SC", "STKaiti", "KaiTi", "PingFang SC", "Microsoft YaHei", sans-serif';
  const fit = (text: string, max: number, size: number) => {
    let s = size;
    do { g.font = `700 ${s}px ${font}`; s -= 2; } while (g.measureText(text).width > max && s > 18);
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // headline in chalk (a soft second pass makes the strokes look dusty)
  fit(headline, W - 70, 84);
  g.fillStyle = festive ? '#ffe2a8' : '#f4f1e6';
  g.globalAlpha = 0.35; g.fillText(headline, W / 2 + 1.5, H * 0.42 + 1.5);
  g.globalAlpha = 0.95; g.fillText(headline, W / 2, H * 0.42);
  fit(sub, W - 60, 40);
  g.fillStyle = festive ? '#f9c5d5' : '#cfe3d2';
  g.globalAlpha = 0.9; g.fillText(sub, W / 2, H * 0.72);
  g.globalAlpha = 1;
  // doodles: a heart (and little stars on special days)
  g.strokeStyle = festive ? '#ffb3c6' : '#f2b8c6'; g.lineWidth = 5;
  const heart = (x: number, y: number, s: number) => { g.beginPath(); g.moveTo(x, y + s * 0.35); g.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.3, y - s, x, y - s * 0.35); g.bezierCurveTo(x + s * 0.3, y - s, x + s, y - s * 0.4, x, y + s * 0.35); g.stroke(); };
  heart(W - 52, 52, 26);
  if (festive) {
    g.strokeStyle = '#ffe08a'; g.lineWidth = 4;
    for (const [x, y] of [[48, 56], [86, 300], [W - 70, 310]]) { for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(x - Math.cos(a) * 14, y - Math.sin(a) * 14); g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g.stroke(); } }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Blackboard {
  group = new Group();
  private face: Mesh;
  private key = '';
  constructor() {
    const g = new Geo();
    // an A-frame easel: two front legs, a back leg, the board with a wooden frame, a chalk tray
    g.cyl([-0.42, 0, 0.12], [-0.36, 1.32, 0], 0.035, P.wood, 6, 0.03);
    g.cyl([0.42, 0, 0.12], [0.36, 1.32, 0], 0.035, P.wood, 6, 0.03);
    g.cyl([0, 0, -0.42], [0, 1.25, -0.04], 0.03, P.wooddark, 6, 0.025);
    g.box(0, 0.56, 0.0, 0.98, 0.74, 0.05, P.wood);            // frame (behind the slate); box y is its bottom
    g.box(0, 0.52, 0.08, 0.86, 0.05, 0.12, P.woodlight);      // chalk tray
    g.box(-0.2, 0.57, 0.1, 0.09, 0.025, 0.025, '#f4f1e6');   // sticks of chalk
    g.box(0.18, 0.57, 0.11, 0.07, 0.025, 0.025, '#f9c5d5');
    const frame = g.toGroup({ cast: true, receive: true });
    this.group.add(frame);
    this.face = new Mesh(new PlaneGeometry(0.86, 0.64), new MeshStandardMaterial({ roughness: 0.95, color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.32 }));
    this.face.position.set(0, 0.93, 0.03);
    this.face.castShadow = false; this.face.receiveShadow = true;
    this.group.add(this.face);
    this.group.traverse((o) => { o.userData.board = true; });
  }
  set(headline: string, sub: string, festive: boolean) {
    const key = headline + '|' + sub + '|' + festive;
    if (key === this.key) return;
    this.key = key;
    const m = this.face.material as MeshStandardMaterial;
    m.map?.dispose();
    m.map = chalkTexture(headline, sub, festive);
    m.emissiveMap = m.map; // chalk stays readable at dusk and at night
    m.needsUpdate = true;
  }
}

const COLORS = ['#ffd166', '#ff7aa2', '#7ad3ff', '#b28dff', '#9cff9c', '#ffffff', '#ffa36b'];
interface Burst { pts: Points; vel: Float32Array; t: number }

/** Bursts of sparks in the sky above the island, all day on special days. */
export class Fireworks {
  group = new Group();
  private bursts: Burst[] = [];
  private next = 0.5;
  active = false;
  private calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  update(dt: number, night: boolean) {
    if (this.active) {
      this.next -= dt;
      if (this.next <= 0) { this.spawn(night); this.next = (this.calm ? 5 : 1.3) + Math.random() * (this.calm ? 3 : 1.6); }
    }
    for (const b of this.bursts) {
      b.t += dt;
      const pos = b.pts.geometry.getAttribute('position') as Float32BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        b.vel[i * 3 + 1] -= 1.6 * dt;
        for (let k = 0; k < 3; k++) b.vel[i * 3 + k] *= 1 - 1.1 * dt;
        pos.setXYZ(i, pos.getX(i) + b.vel[i * 3] * dt, pos.getY(i) + b.vel[i * 3 + 1] * dt, pos.getZ(i) + b.vel[i * 3 + 2] * dt);
      }
      pos.needsUpdate = true;
      (b.pts.material as PointsMaterial).opacity = Math.max(0, 1 - b.t / 1.9);
    }
    for (const b of this.bursts.filter((x) => x.t > 1.9)) { this.group.remove(b.pts); b.pts.geometry.dispose(); (b.pts.material as PointsMaterial).dispose(); }
    this.bursts = this.bursts.filter((x) => x.t <= 1.9);
  }
  private spawn(night: boolean) {
    const n = 120, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const cx = (Math.random() - 0.5) * 12, cy = 5.5 + Math.random() * 3, cz = (Math.random() - 0.5) * 8 - 1;
    const c1 = new Color(COLORS[Math.floor(Math.random() * COLORS.length)]), c2 = new Color(COLORS[Math.floor(Math.random() * COLORS.length)]);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), sp = 3.2 + Math.random() * 0.8;
      vel.set([Math.cos(a) * r * sp, u * sp, Math.sin(a) * r * sp], i * 3);
      pos.set([cx, cy, cz], i * 3);
      const c = i % 3 ? c1 : c2;
      col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new Float32BufferAttribute(col, 3));
    const mat = new PointsMaterial({ size: night ? 0.45 : 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: night ? AdditiveBlending : NormalBlending, fog: false });
    const pts = new Points(geo, mat);
    pts.userData.noAO = true;
    pts.frustumCulled = false;
    this.group.add(pts);
    this.bursts.push({ pts, vel, t: 0 });
  }
}
