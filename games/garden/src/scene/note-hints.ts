// Hint circles for notes hidden at a picked point (issue #100): the soft glowing area the partner
// searches in, the hider's preview while choosing where to hide, and small markers on the hider's
// own notes that are still waiting to be found.
import {
  CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial, Object3D, OctahedronGeometry, RingGeometry, SRGBColorSpace, Sprite, SpriteMaterial,
} from 'three';
import { badge } from './props';

export interface NoteArea { id: string; x: number; y: number; z: number; r: number; label: string }

let glowTex: CanvasTexture | null = null;
/** A radial glow: faint in the middle, brightest just inside the rim, fading out past it. */
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,246,214,0.28)');
  grad.addColorStop(0.72, 'rgba(255,236,190,0.42)');
  grad.addColorStop(0.9, 'rgba(255,228,170,0.75)');
  grad.addColorStop(1, 'rgba(255,228,170,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  glowTex = new CanvasTexture(c); glowTex.colorSpace = SRGBColorSpace;
  return glowTex;
}

/** A cream speech-pill with the hider's hint, readable from the overview camera. */
function label(text: string): Sprite {
  const c = document.createElement('canvas');
  const font = '700 44px "PingFang SC", "Microsoft YaHei", sans-serif';
  const g0 = c.getContext('2d')!;
  g0.font = font;
  const w = Math.min(900, Math.ceil(g0.measureText(text).width) + 64), h = 84;
  c.width = w; c.height = h + 18;
  const g = c.getContext('2d')!;
  const r = h / 2;
  const pill = (y: number) => { g.beginPath(); g.moveTo(r, y); g.arcTo(w, y, w, y + h, r); g.arcTo(w, y + h, 0, y + h, r); g.arcTo(0, y + h, 0, y, r); g.arcTo(0, y, w, y, r); g.closePath(); };
  g.fillStyle = 'rgba(80,50,40,.22)'; pill(6); g.fill();
  g.fillStyle = '#fff8ec'; pill(0); g.fill();
  g.lineWidth = 5; g.strokeStyle = '#e98aa6'; g.stroke();
  // a small tail pointing down at the circle
  g.fillStyle = '#fff8ec'; g.beginPath(); g.moveTo(w / 2 - 14, h - 2); g.lineTo(w / 2, h + 16); g.lineTo(w / 2 + 14, h - 2); g.closePath(); g.fill();
  g.fillStyle = '#7a4a3a'; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const height = 0.5;
  s.scale.set(height * c.width / c.height, height, 1);
  s.center.set(0.5, 0);
  s.renderOrder = 11;
  s.userData.ownedTexture = tex;
  return s;
}

function circle(r: number, tint: string, ringColor: string): Group {
  const g = new Group();
  const disk = new Mesh(new CircleGeometry(r, 48), new MeshBasicMaterial({ map: glowTexture(), color: tint, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  disk.rotation.x = -Math.PI / 2;
  disk.position.y = 0.1; // just above the raised soil beds
  disk.renderOrder = 8;
  disk.userData.noteGlow = true;
  // The rim draws over low terrain bumps (soil beds, grass tufts) so the whole circle stays readable.
  const ring = new Mesh(new RingGeometry(r - 0.08, r, 64), new MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  ring.renderOrder = 9;
  ring.userData.noteRing = true;
  g.add(disk, ring);
  return g;
}

export class NoteHints {
  readonly group = new Group();
  private areas = new Group();
  private preview = new Group();
  private own = new Group();
  private areasKey = '';
  private ownKey = '';
  constructor() {
    this.group.add(this.areas, this.preview, this.own);
    this.group.traverse((o) => { o.userData.noteHint = true; });
  }

  /** The partner's notes: a glowing circle, a few drifting sparkles and the hint text over each. */
  setAreas(list: NoteArea[]) {
    const key = JSON.stringify(list);
    if (key === this.areasKey) return;
    this.areasKey = key;
    clear(this.areas);
    for (const a of list) {
      const g = circle(a.r, '#ffffff', '#ffe08a');
      g.position.set(a.x, a.y + 0.04, a.z);
      for (let k = 0; k < 6; k++) {
        const s = new Mesh(new OctahedronGeometry(0.07, 0), new MeshBasicMaterial({ color: k % 2 ? '#fff6c8' : '#ffd0de', transparent: true, opacity: 0.9, depthWrite: false }));
        s.userData.drift = { a: k / 6 * Math.PI * 2, rad: a.r * (0.35 + 0.1 * (k % 3)), y: 0.25 + 0.12 * (k % 2) };
        s.renderOrder = 9;
        g.add(s);
      }
      const l = label(a.label);
      l.position.set(0, 1.25, 0);
      l.userData.labelY = 1.25;
      g.add(l);
      this.areas.add(g);
    }
    this.group.traverse((o) => { o.userData.noteHint = true; });
  }

  /** While hiding: the circle the partner will see (`centre`) and a paper marker on the picked point. */
  setPreview(at: { x: number; y: number; z: number; groundY: number } | null, centre: { x: number; z: number; r: number } | null, ok: boolean) {
    clear(this.preview);
    if (!at) return;
    if (centre) {
      const c = circle(centre.r, ok ? '#e9ffd8' : '#ffd6d0', ok ? '#7fcf5f' : '#e0614f');
      c.position.set(centre.x, at.groundY + 0.04, centre.z);
      this.preview.add(c);
    }
    const mark = badge('纸', ok ? '#e98aa6' : '#b8574a', 0.5);
    mark.position.set(at.x, at.y + 0.4, at.z);
    mark.userData.bob = at.y + 0.4;
    this.preview.add(mark);
    this.group.traverse((o) => { o.userData.noteHint = true; });
  }

  /** While hiding: small markers on the hider's own notes that are still waiting. */
  setOwn(list: { id: string; x: number; y: number; z: number }[]) {
    const key = JSON.stringify(list);
    if (key === this.ownKey) return;
    this.ownKey = key;
    clear(this.own);
    for (const n of list) {
      const m = badge('纸', '#d9a0b2', 0.36);
      m.position.set(n.x, n.y + 0.3, n.z);
      m.userData.bob = n.y + 0.3;
      this.own.add(m);
    }
    this.group.traverse((o) => { o.userData.noteHint = true; });
  }

  animate(t: number) {
    for (const g of this.areas.children) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + g.position.x);
      for (const o of g.children) {
        const m = (o as Mesh).material as MeshBasicMaterial;
        if (o.userData.noteGlow) m.opacity = 0.75 + 0.25 * pulse;
        else if (o.userData.noteRing) m.opacity = 0.45 + 0.5 * pulse;
        else if (o.userData.drift) {
          const d = o.userData.drift, a = d.a + t * 0.35;
          o.position.set(Math.cos(a) * d.rad, d.y + Math.sin(t * 2 + d.a) * 0.08, Math.sin(a) * d.rad);
          o.rotation.y = t * 2;
          m.opacity = 0.35 + 0.6 * Math.max(0, Math.sin(t * 1.6 + d.a * 3));
        } else if (typeof o.userData.labelY === 'number') o.position.y = o.userData.labelY + Math.sin(t * 1.4) * 0.05;
      }
    }
    for (const o of [...this.preview.children, ...this.own.children]) if (typeof o.userData.bob === 'number') o.position.y = o.userData.bob + Math.sin(t * 2.6) * 0.05;
  }
}

function clear(g: Group) {
  for (const c of [...g.children]) {
    g.remove(c);
    c.traverse((o: Object3D) => {
      const m = o as Mesh;
      if ((o as Sprite).isSprite) { if (o.userData.ownedTexture) { (o.userData.ownedTexture as CanvasTexture).dispose(); ((o as Sprite).material as SpriteMaterial).dispose(); } return; }
      if (m.isMesh) { m.geometry.dispose(); (m.material as MeshBasicMaterial).dispose(); }
    });
  }
}
