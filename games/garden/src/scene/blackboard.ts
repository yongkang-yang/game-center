import { chalkTextLines, chalkTextRect, chalkTextKeep, chalkTextError, CHALK_TEXT_FONT, type ChalkText } from '../chalk-text';
// The little chalkboard on an easel by the cottage door, and fireworks for birthdays and anniversaries.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending,
  PlaneGeometry, Points, PointsMaterial, SRGBColorSpace,
} from 'three';
import { Geo, P } from './artisan';
import { CHALK_COLORS, CHALK_H, CHALK_SIZES, CHALK_W, type ChalkStroke } from '../sim';

const W = CHALK_W, H = CHALK_H;

export type Theme = 'plain' | 'hundred' | 'romance' | 'birthday' | 'anniversary' | 'build' | 'flight';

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
    case 'flight': {
      bunting(['#ffd27a', '#8fd0f0', '#b9e48a']);
      g.save(); g.translate(W - 105, H - 52); g.rotate(-.25);
      g.fillStyle = '#f4f1e6'; g.beginPath();
      for (const [x, y] of [[-48, 0], [-10, -8], [8, -36], [20, -36], [11, -6], [44, -3], [52, 4], [10, 10], [-6, 32], [-17, 32], [-10, 8], [-46, 10]]) g.lineTo(x, y);
      g.closePath(); g.fill(); g.restore();
      star(92, H - 60, 15, '#ffe08a'); star(132, H - 86, 9, '#8fd0f0'); break;
    }
    case 'build': { // the manor grew: bunting, a little house with a raised roof, a hammer and stars
      bunting(['#ffd27a', '#8fd0f0', '#b9e48a', '#ff8fab']);
      const hx = W - 102, hy = H - 40;
      g.strokeStyle = '#f4f1e6'; g.lineWidth = 3.5;
      g.strokeRect(hx - 30, hy - 30, 60, 34);
      g.fillStyle = '#ff8fab'; g.globalAlpha = 0.75; g.beginPath(); g.moveTo(hx - 40, hy - 30); g.lineTo(hx, hy - 60); g.lineTo(hx + 40, hy - 30); g.closePath(); g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#ffe08a'; g.globalAlpha = 0.8; g.fillRect(hx - 8, hy - 14, 16, 18); g.globalAlpha = 1;
      g.save(); g.translate(96, H - 52); g.rotate(-0.6); g.strokeStyle = '#d9b48a'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 44); g.stroke();
      g.fillStyle = '#cfd6dd'; g.fillRect(-16, -8, 32, 14); g.restore();
      star(150, H - 92, 11, '#ffe08a'); star(W - 160, H - 98, 9, '#fff3c4'); break;
    }
  }
}

export interface BoardFace { small: string; big: string; sub: string; theme: Theme }
export interface Rect { x: number; y: number; w: number; h: number }

/** Where today's words go on the slate (font, colour and the box chalk drawings keep clear of). */
function layout(g: CanvasRenderingContext2D, b: BoardFace) {
  const font = '"Hannotate SC", "Kaiti SC", "STKaiti", "KaiTi", "PingFang SC", "Microsoft YaHei", sans-serif';
  const special = b.theme !== 'plain';
  const lines: { text: string; y: number; font: string; color: string; rect: Rect }[] = [];
  const add = (text: string, y: number, size: number, color: string) => {
    if (!text) return;
    let s = size;
    do { g.font = `700 ${s}px ${font}`; s -= 2; } while (g.measureText(text).width > W - 170 && s > 18);
    const fs = s + 2, w = g.measureText(text).width, pad = 10;
    lines.push({ text, y, font: g.font, color, rect: { x: W / 2 - w / 2 - pad, y: y - fs * 0.62 - pad, w: w + pad * 2, h: fs * 1.24 + pad * 2 } });
  };
  add(b.small, H * 0.2 + (b.theme === 'birthday' ? 26 : 0), 40, special ? '#ffd1dc' : '#cfe3d2');
  add(b.big, b.theme === 'birthday' ? H * 0.5 : H * 0.48, 92, special ? '#ffe2a8' : '#f4f1e6');
  add(b.sub, H * 0.74, 38, '#cfe3d2');
  return lines;
}

/** One chalk line: a soft dusty edge under a brighter core. */
function chalkStroke(g: CanvasRenderingContext2D, st: ChalkStroke) {
  const p = st.p, w = CHALK_SIZES[st.w] ?? 5;
  g.strokeStyle = CHALK_COLORS[st.c] ?? CHALK_COLORS[0];
  g.lineCap = 'round'; g.lineJoin = 'round';
  const path = () => { g.beginPath(); g.moveTo(p[0], p[1]); if (p.length === 2) g.lineTo(p[0] + 0.1, p[1]); for (let k = 2; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]); };
  path(); g.globalAlpha = 0.3; g.lineWidth = w * 1.6; g.stroke();
  path(); g.globalAlpha = 0.88; g.lineWidth = w; g.stroke();
  g.globalAlpha = 1;
}

/** Paints the whole slate. Chalk drawings never cover today's words: they are clipped out around them. */
export function paintBoard(g: CanvasRenderingContext2D, b: BoardFace, strokes: ChalkStroke[] = [], guides = false, text: ChalkText | null = null): Rect[] {
  // slate with a little smudged chalk dust (seeded so it doesn't flicker while you draw)
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#2d3a33'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 140; k++) {
    g.fillStyle = `rgba(230,236,226,${(rnd() * 0.05).toFixed(3)})`;
    g.beginPath(); g.ellipse(rnd() * W, rnd() * H, 10 + rnd() * 40, 4 + rnd() * 10, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  doodles(g, b.theme);
  const lines = layout(g, b);
  if (strokes.length) {
    g.save();
    g.beginPath(); g.rect(0, 0, W, H);
    for (const l of lines) g.rect(l.rect.x, l.rect.y, l.rect.w, l.rect.h);
    g.clip('evenodd');
    for (const st of strokes) chalkStroke(g, st);
    g.restore();
  }
  if (text) {
    // Use the same clipping as drawings: future dates can never be obscured by saved text.
    g.save(); g.beginPath(); g.rect(8, 8, W - 16, H - 16);
    g.clip();
    for (const r of [...chalkTextKeep(b), ...lines.map(l => l.rect)]) {
      g.beginPath(); g.rect(0, 0, W, H); g.rect(r.x, r.y, r.w, r.h); g.clip('evenodd');
    }
    g.font = `500 ${text.size}px ${CHALK_TEXT_FONT}`;
    g.fillStyle = CHALK_COLORS[text.c]; g.textAlign = 'center'; g.textBaseline = 'middle';
    chalkTextLines(text).forEach((row, y) => row.forEach((ch, x) => {
      g.fillText(ch, text.x + (x + .5) * text.size, text.y + (y + .5) * text.size * 1.5, text.size);
    }));
    g.restore();
    if (guides) { const r = chalkTextRect(text); g.save(); g.strokeStyle = chalkTextError(text, b) ? '#ff8fab' : '#ffe08a'; g.setLineDash([3, 3]); g.strokeRect(r.x, r.y, r.w, r.h); g.restore(); }
  }
  if (guides) {
    g.save(); g.setLineDash([6, 6]); g.strokeStyle = 'rgba(244,241,230,.28)'; g.lineWidth = 2;
    for (const l of lines) { g.beginPath(); g.roundRect(l.rect.x, l.rect.y, l.rect.w, l.rect.h, 10); g.stroke(); }
    g.restore();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of lines) {
    g.font = l.font; g.fillStyle = l.color;
    g.globalAlpha = 0.35; g.fillText(l.text, W / 2 + 1.5, l.y + 1.5);
    g.globalAlpha = 0.95; g.fillText(l.text, W / 2, l.y);
    g.globalAlpha = 1;
  }
  return lines.map((l) => l.rect);
}

function chalkTexture(b: BoardFace, strokes: ChalkStroke[], text: ChalkText | null) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  paintBoard(c.getContext('2d')!, b, strokes, false, text);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Blackboard {
  group = new Group();
  private face: Mesh;
  private key = '';
  constructor() {
    const g = new Geo();
    // an easel: two short front legs that stop under the chalk tray (so nothing crosses the slate), a back leg,
    // the board with a wooden frame, a chalk tray
    g.cyl([-0.46, 0, 0.1], [-0.43, 0.56, 0.04], 0.035, P.wood, 6, 0.03);
    g.cyl([0.46, 0, 0.1], [0.43, 0.56, 0.04], 0.035, P.wood, 6, 0.03);
    g.cyl([0, 0, -0.42], [0, 1.25, -0.04], 0.03, P.wooddark, 6, 0.025);
    g.box(0, 0.56, 0.0, 0.98, 0.74, 0.05, P.wood);            // frame (behind the slate); box y is its bottom
    g.box(0, 0.52, 0.08, 0.86, 0.05, 0.12, P.woodlight);      // chalk tray
    const frame = g.toGroup({ cast: true, receive: true });
    this.group.add(frame);
    // the sticks of chalk on the tray: pick one up to draw on the board
    const sticks = new Geo();
    sticks.box(-0.2, 0.57, 0.1, 0.09, 0.025, 0.025, '#f4f1e6');
    sticks.box(0.18, 0.57, 0.11, 0.07, 0.025, 0.025, '#f9c5d5');
    const sg = sticks.toGroup({ cast: true, receive: true });
    sg.traverse((o) => { o.userData.chalk = true; });
    this.group.add(sg);
    // a generous invisible grab area along the tray, so the tiny sticks are easy to tap
    const hit = new Mesh(new BoxGeometry(0.9, 0.16, 0.22), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    hit.position.set(0, 0.6, 0.1);
    hit.userData.chalk = true; hit.userData.noAO = true;
    this.group.add(hit);
    this.face = new Mesh(new PlaneGeometry(0.86, 0.64), new MeshStandardMaterial({ roughness: 0.95, color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.32 }));
    this.face.position.set(0, 0.93, 0.03);
    this.face.castShadow = false; this.face.receiveShadow = true;
    this.group.add(this.face);
    this.group.traverse((o) => { o.userData.board = true; });
  }
  set(b: BoardFace, chalk: { strokes: ChalkStroke[]; text?: ChalkText | null; at: number } | null = null) {
    const key = [b.small, b.big, b.sub, b.theme, chalk?.at ?? 0, JSON.stringify(chalk?.text)].join('|');
    if (key === this.key) return;
    this.key = key;
    const m = this.face.material as MeshStandardMaterial;
    m.map?.dispose();
    m.map = chalkTexture(b, chalk?.strokes ?? [], chalk?.text ?? null);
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
  private celebration = 0;
  celebrate() { this.celebration = 8; this.next = .2; }
  private calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  update(dt: number, night: boolean) {
    this.celebration -= dt;
    if (this.active || this.celebration > 0) {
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
