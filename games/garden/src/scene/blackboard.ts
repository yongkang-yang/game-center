// The little chalkboard on an easel by the cottage door, and fireworks for birthdays and anniversaries.
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, NormalBlending,
  PlaneGeometry, Points, PointsMaterial, SRGBColorSpace,
} from 'three';
import { Geo, P } from './artisan';

const W = 512, H = 384;

type Theme = 'plain' | 'hundred' | 'romance' | 'birthday' | 'anniversary';

/** Little coloured-chalk drawings for special days. */
function doodles(g: CanvasRenderingContext2D, theme: Theme) {
  const heart = (x: number, y: number, s: number, c: string, fill = false) => {
    g.beginPath(); g.moveTo(x, y + s * 0.35);
    g.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.3, y - s, x, y - s * 0.35);
    g.bezierCurveTo(x + s * 0.3, y - s, x + s, y - s * 0.4, x, y + s * 0.35);
    if (fill) { g.fillStyle = c; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; }
    g.strokeStyle = c; g.lineWidth = 4; g.stroke();
  };
  const flower = (x: number, y: number, r: number, petal: string, mid = '#ffe08a') => {
    g.globalAlpha = 0.75; g.fillStyle = petal;
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; g.beginPath(); g.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, r * 0.5, a, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 0.95; g.fillStyle = mid; g.beginPath(); g.arc(x, y, r * 0.45, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
  };
  const leaf = (x: number, y: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = '#9ed58a'; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(0, 0, 13, 5, 0, 0, Math.PI * 2); g.fill(); g.restore(); g.globalAlpha = 1; };
  const star = (x: number, y: number, s: number, c: string) => { g.strokeStyle = c; g.lineWidth = 3.5; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s); g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); g.stroke(); } };
  const bunting = (cols: string[]) => {
    g.strokeStyle = '#f4f1e6'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(60, 22); g.quadraticCurveTo(W / 2, 64, W - 60, 22); g.stroke();
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8, x = 60 + (W - 120) * t, y = 22 + 4 * 21 * t * (1 - t);
      g.fillStyle = cols[k % cols.length]; g.globalAlpha = 0.8; g.beginPath(); g.moveTo(x - 13, y); g.lineTo(x + 13, y); g.lineTo(x, y + 24); g.closePath(); g.fill(); g.globalAlpha = 1;
    }
  };
  switch (theme) {
    case 'plain': heart(W - 78, 62, 24, '#f2b8c6'); break;
    case 'hundred': // a garland of flowers along the bottom and stars up top
      for (let k = 0; k < 6; k++) { const x = 80 + k * 70, y = H - 44 + (k % 2) * 8; leaf(x - 24, y + 4, -0.4); leaf(x + 24, y + 2, 0.4); flower(x, y, 14, ['#f7a8c0', '#ffd27a', '#b9a2f0', '#8fd0f0'][k % 4]); }
      star(84, 58, 18, '#ffe08a'); star(W - 84, 62, 16, '#ffe08a'); star(W - 128, 40, 9, '#fff3c4'); break;
    case 'romance': // hearts all around
      for (const [x, y, s2, c] of [[86, 66, 30, '#ff8fab'], [W - 86, 64, 34, '#ff6f91'], [90, H - 56, 26, '#ffb3c6'], [W - 92, H - 60, 30, '#ff8fab'], [W / 2 - 160, 150, 14, '#ffd1dc'], [W / 2 + 162, 156, 14, '#ffd1dc']] as const) heart(x, y, s2, c, true);
      flower(W / 2, H - 40, 12, '#ffb3c6'); break;
    case 'birthday': { // bunting, a little cake with candles
      bunting(['#ff8fab', '#ffd27a', '#8fd0f0', '#b9e48a']);
      const cx = W - 100, cy = H - 44;
      g.fillStyle = '#f7d9e3'; g.globalAlpha = 0.85; g.fillRect(cx - 34, cy - 26, 68, 30); g.fillStyle = '#ff8fab'; g.fillRect(cx - 34, cy - 30, 68, 8); g.globalAlpha = 1;
      for (const dx of [-16, 0, 16]) { g.fillStyle = '#fff3c4'; g.fillRect(cx + dx - 2, cy - 46, 4, 16); g.fillStyle = '#ffb347'; g.beginPath(); g.ellipse(cx + dx, cy - 50, 3.5, 6, 0, 0, Math.PI * 2); g.fill(); }
      flower(90, H - 50, 15, '#b9a2f0'); star(130, H - 84, 11, '#ffe08a'); break;
    }
    case 'anniversary':
      for (const [x, y, c] of [[84, 66, '#f7a8c0'], [W - 84, 68, '#ffd27a'], [88, H - 54, '#b9a2f0'], [W - 90, H - 54, '#8fd0f0']] as const) { leaf(x - 20, y + 10, -0.5); flower(x, y, 16, c); }
      heart(W / 2, H - 40, 16, '#ff8fab', true); break;
  }
}

function chalkTexture(small: string, big: string, sub: string, theme: Theme) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // slate with a little smudged chalk dust
  g.fillStyle = '#2d3a33'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 140; k++) {
    g.fillStyle = `rgba(230,236,226,${(Math.random() * 0.05).toFixed(3)})`;
    g.beginPath(); g.ellipse(Math.random() * W, Math.random() * H, 10 + Math.random() * 40, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2); g.fill();
  }
  doodles(g, theme);
  const font = '"Hannotate SC", "Kaiti SC", "STKaiti", "KaiTi", "PingFang SC", "Microsoft YaHei", sans-serif';
  const fit = (text: string, max: number, size: number) => { let s = size; do { g.font = `700 ${s}px ${font}`; s -= 2; } while (g.measureText(text).width > max && s > 18); };
  const chalk = (text: string, y: number, size: number, color: string) => {
    if (!text) return;
    fit(text, W - 170, size);
    g.fillStyle = color;
    g.globalAlpha = 0.35; g.fillText(text, W / 2 + 1.5, y + 1.5);
    g.globalAlpha = 0.95; g.fillText(text, W / 2, y);
    g.globalAlpha = 1;
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const special = theme !== 'plain';
  const bigY = theme === 'birthday' ? H * 0.5 : H * 0.48;
  chalk(small, H * 0.2 + (theme === 'birthday' ? 26 : 0), 40, special ? '#ffd1dc' : '#cfe3d2');
  chalk(big, bigY, 92, special ? '#ffe2a8' : '#f4f1e6');
  chalk(sub, H * 0.74, 38, special ? '#cfe3d2' : '#cfe3d2');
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
  set(b: { small: string; big: string; sub: string; theme: Theme }) {
    const key = [b.small, b.big, b.sub, b.theme].join('|');
    if (key === this.key) return;
    this.key = key;
    const m = this.face.material as MeshStandardMaterial;
    m.map?.dispose();
    m.map = chalkTexture(b.small, b.big, b.sub, b.theme);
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
