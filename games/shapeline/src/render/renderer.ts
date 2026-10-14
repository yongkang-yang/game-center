import 'pixi.js/unsafe-eval'; // CSP-safe: no new Function() at runtime
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
  Factory, Entity, BType, DEFS, DX, DY, MAP, HUB_SIZE, opp, sideDir, entityAt, cellIdx, inMap, entityCells, canPlace,
  tunnelExit, machineProgress, beltSpeed, BlueprintPart,
} from '../sim/factory';
import { drawItem, COLOR_HEX } from './shapes';
import { Color } from '../sim/shape';

export const T = 40; // tile size in px
const CHUNK = 16;     // tiles per static-render chunk side

const PAL = {
  ground: 0x1d2430, grid: 0x262f3d, gridMajor: 0x2d3848,
  beltBed: 0x2b3545, beltTrack: 0x3b4960, beltArrow: 0x6c7f9b,
  body: 0xd5dbe3, bodyEdge: 0x8794a6, bodyDark: 0xaeb8c6,
  accent: 0xf2b134, inPort: 0x55657c,
  hub: 0xe9edf2, hubEdge: 0x9aa7b8,
  bad: 0xe25b5b, good: 0x7ed98a,
};

export class Renderer {
  app!: Application;
  camera = new Container();
  ground = new Graphics();
  resIcons = new Container();
  /** Static scenery (belts, buildings, port labels) lives in 16x16-tile chunks that redraw only when they change. */
  staticLayer = new Container();
  items = new Container();
  hubLayer = new Container();
  overlay = new Graphics();
  status = new Graphics();
  overlayLabels = new Container();
  private stuckSince = new Map<string, number>();
  private pool: Sprite[] = [];
  private texCache = new Map<string, Texture>();
  private hubIcon = new Sprite();
  private hubText!: Text;
  f!: Factory;

  /** Set for an offscreen renderer (the info-panel demo), which shares the main app's GPU context. */
  private view: { w: number; h: number } | null = null;
  readonly root = new Container();
  get viewW() { return this.view?.w ?? this.app.screen.width; }
  get viewH() { return this.view?.h ?? this.app.screen.height; }

  async init(parent: HTMLElement) {
    this.app = new Application();
    await this.app.init({
      resizeTo: parent, background: PAL.ground, antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
    });
    parent.appendChild(this.app.canvas);
    this.app.stage.addChild(this.camera);
    this.setupLayers();
  }

  /**
   * A second renderer drawing into its own container with the main app's renderer. Two Pixi apps (two WebGL
   * contexts) on one page share Pixi's global texture pool and corrupt each other, so the demo must not have its own.
   */
  initShared(app: Application, w: number, h: number) {
    this.app = app;
    this.view = { w, h };
    this.root.addChild(this.camera);
    this.setupLayers();
  }

  private setupLayers() {
    this.camera.addChild(this.ground, this.resIcons, this.staticLayer, this.beltFx, this.items, this.status, this.hubLayer, this.overlay, this.overlayLabels);
    this.hubText = new Text({ text: '', style: { fontFamily: 'Chakra Petch, system-ui, sans-serif', fontSize: 22, fontWeight: '700', fill: 0x1d2430 } });
    this.hubText.anchor.set(0.5);
    this.hubIcon.anchor.set(0.5);
    this.hubLayer.addChild(this.hubIcon, this.hubText);
  }

  texture(item: string): Texture {
    let t = this.texCache.get(item);
    if (!t) {
      const g = new Graphics();
      g.rect(-14, -14, 28, 28).fill({ color: 0, alpha: 0.001 });
      drawItem(g, item, 12);
      t = this.app.renderer.generateTexture({ target: g, resolution: 3 });
      g.destroy();
      this.texCache.set(item, t);
    }
    return t;
  }

  async itemImage(item: string): Promise<string> {
    const g = new Graphics();
    g.rect(-14, -14, 28, 28).fill({ color: 0, alpha: 0.001 });
    drawItem(g, item, 12);
    const url = await this.app.renderer.extract.base64({ target: g, resolution: 4 });
    g.destroy();
    return url;
  }

  setFactory(f: Factory) {
    this.f = f;
    this.staticLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.chunks.clear();
    this.drawGround();
    this.redrawStatic();
  }

  // ---------- static layers ----------
  drawGround() {
    const g = this.ground, f = this.f;
    g.clear();
    g.rect(-T * 2, -T * 2, (MAP + 4) * T, (MAP + 4) * T).fill(0x161c26);
    g.rect(0, 0, MAP * T, MAP * T).fill(PAL.ground);
    for (let i = 0; i <= MAP; i++) {
      const c = i % 8 === 0 ? PAL.gridMajor : PAL.grid;
      g.moveTo(i * T, 0).lineTo(i * T, MAP * T).stroke({ width: 1, color: c });
      g.moveTo(0, i * T).lineTo(MAP * T, i * T).stroke({ width: 1, color: c });
    }
    this.resIcons.removeChildren().forEach((c) => c.destroy());
    for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
      const r = f.resources[cellIdx(x, y)];
      if (!r) continue;
      const tint = r[0] === '#' ? COLOR_HEX[r[1] as Color] : 0x8e9aab;
      g.rect(x * T + 1, y * T + 1, T - 2, T - 2).fill({ color: tint, alpha: r[0] === '#' ? 0.22 : 0.16 });
      const s = new Sprite(this.texture(r));
      s.anchor.set(0.5); s.position.set(x * T + T / 2, y * T + T / 2);
      s.scale.set(0.56); s.alpha = 0.62;
      this.resIcons.addChild(s);
    }
  }

  private chunks = new Map<number, { c: Container; belts: Graphics; bld: Graphics; labels: Container; sig: string }>();
  private far = false;

  redrawStatic() {
    const f = this.f;
    this.entryCache.clear();
    // Group entities by the chunk of their anchor cell, and build a signature per chunk.
    const groups = new Map<number, Entity[]>();
    const sigs = new Map<number, string[]>();
    for (const e of f.entities.values()) {
      const k = Math.floor(e.y / CHUNK) * 1000 + Math.floor(e.x / CHUNK);
      let extra = '';
      if (e.type === 'belt') { const ent = this.beltEntry(e); this.entryCache.set(e.id, ent); extra = String(ent); }
      if (e.type === 'tunnelIn') extra = String(tunnelExit(f, e)?.dist ?? 0);
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(e);
      (sigs.get(k) ?? sigs.set(k, []).get(k)!).push(`${e.type}${e.x},${e.y},${e.rot},${extra}`);
    }
    for (const k of new Set([...groups.keys(), ...this.chunks.keys()])) {
      const sig = (sigs.get(k) ?? []).join('|');
      let ch = this.chunks.get(k);
      if (ch && ch.sig === sig) continue;
      if (!ch) {
        ch = { c: new Container(), belts: new Graphics(), bld: new Graphics(), labels: new Container(), sig: '' };
        ch.c.addChild(ch.belts, ch.bld, ch.labels);
        this.staticLayer.addChild(ch.c);
        this.chunks.set(k, ch);
      }
      ch.sig = sig;
      this.drawChunk(ch, groups.get(k) ?? []);
    }
  }

  private drawChunk(ch: { c: Container; belts: Graphics; bld: Graphics; labels: Container }, ents: Entity[]) {
    const f = this.f;
    ch.belts.clear(); ch.bld.clear(); this.clearLabels(ch.labels);
    for (const e of ents) {
      if (e.type === 'belt') this.drawBelt(ch.belts, e, 1, this.entryCache.get(e.id), !this.animate);
      else if (e.type === 'hub') this.drawHub(ch.bld, e);
      else this.drawBuilding(ch.bld, e.type, e.x, e.y, e.rot, 1, false, ch.labels);
      if (e.type === 'tunnelIn') {
        // faint dashed line showing where the tunnel runs underground
        const pair = tunnelExit(f, e);
        if (pair) {
          for (let d = 1; d < pair.dist; d++) {
            const x = (e.x + DX[e.rot] * d) * T + T / 2, y = (e.y + DY[e.rot] * d) * T + T / 2;
            ch.belts.moveTo(x - DX[e.rot] * 8, y - DY[e.rot] * 8).lineTo(x + DX[e.rot] * 8, y + DY[e.rot] * 8);
          }
          ch.belts.stroke({ width: 3, color: 0x55657c, alpha: 0.7 });
        }
      }
    }
    const empty = ents.length === 0;
    if (this.far && !empty) {
      if (ch.c.isCachedAsTexture) ch.c.updateCacheTexture(); else ch.c.cacheAsTexture({ resolution: 0.75, antialias: true });
    } else if (empty && ch.c.isCachedAsTexture) ch.c.cacheAsTexture(false);
  }

  /** Zoomed out: chunks render from cached images and belt arrows stop. Zoomed in: live vector drawing. */
  private updateLOD() {
    const far = this.camera.scale.x < 0.55;
    if (far === this.far) return;
    this.far = far;
    for (const ch of this.chunks.values()) {
      const has = ch.sig.length > 0;
      if (far && has) ch.c.cacheAsTexture({ resolution: 0.75, antialias: true });
      else if (ch.c.isCachedAsTexture) ch.c.cacheAsTexture(false);
    }
  }

  /** Hide chunks that are off screen (with a margin for buildings that stick out of their chunk). */
  private cullChunks(view: { x0: number; y0: number; x1: number; y1: number }) {
    const span = CHUNK * T, m = 4 * T;
    for (const [k, ch] of this.chunks) {
      const cx = (k % 1000) * span, cy = Math.floor(k / 1000) * span;
      ch.c.visible = cx + span + m >= view.x0 && cx - m <= view.x1 && cy + span + m >= view.y0 && cy - m <= view.y1;
    }
  }

  /** Belt arrows move unless the viewer prefers reduced motion. */
  animate = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  beltFx = new Graphics();

  private clearLabels(c: Container) { c.removeChildren().forEach((s) => s.destroy()); }

  /**
   * Shape-agnostic port marks: a faint 2x2 grid with the part that leaves through this port drawn solid
   * in the output amber (same colour as the output arrow), so it reads as "this piece comes out here".
   * "half:W" / "half:E" mark a half; "quad:0".."quad:3" mark one quadrant (TR, BR, BL, TL).
   */
  private markTexture(label: string): Texture {
    let t = this.texCache.get(label);
    if (!t) {
      const g = new Graphics();
      const s = 7; // half size
      const [kind, arg] = label.split(':');
      g.rect(-s, -s, s * 2, s * 2).stroke({ width: 1, color: 0x9aa7b8 });
      g.moveTo(0, -s).lineTo(0, s).moveTo(-s, 0).lineTo(s, 0).stroke({ width: 1, color: 0x9aa7b8 });
      const part: [number, number, number, number] = kind === 'half'
        ? [arg === 'W' ? -s : 0, -s, s, s * 2]
        : (() => { const q = Number(arg); return [q === 0 || q === 1 ? 0 : -s, q === 0 || q === 3 ? -s : 0, s, s] as [number, number, number, number]; })();
      g.rect(...part).fill(0xf2b134).stroke({ width: 1.6, color: 0x1d2430 });
      t = this.app.renderer.generateTexture({ target: g, resolution: 3 });
      g.destroy();
      this.texCache.set(label, t);
    }
    return t;
  }

  private labelTexture(text: string): Texture {
    const key = 'label:' + text;
    let t = this.texCache.get(key);
    if (!t) {
      const txt = new Text({ text, style: { fontFamily: 'PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif', fontSize: 13, fontWeight: '700', fill: text === '色' ? 0xb14bb6 : 0x1d2430 } });
      t = this.app.renderer.generateTexture({ target: txt, resolution: 3 });
      txt.destroy();
      this.texCache.set(key, t);
    }
    return t;
  }

  /** True if the thing at (x,y) pushes items in world direction `dir`. */
  private feeds(x: number, y: number, dir: number): boolean {
    const e = entityAt(this.f, x, y);
    if (!e || e.type === 'hub' || e.type === 'trash') return false;
    if (e.type === 'belt') return e.rot === dir;
    const def = DEFS[e.type];
    const cell = this.f.gridCell[cellIdx(x, y)];
    return def.outputs.some((p) => p.cell === cell && sideDir(e.rot, p.side) === dir);
  }

  /** Which side a belt is mostly fed from (for drawing curves). */
  beltEntry(e: Entity): number {
    const back = opp(e.rot);
    if (this.feeds(e.x + DX[back], e.y + DY[back], e.rot)) return back;
    const l = (e.rot + 3) & 3, r = (e.rot + 1) & 3;
    const fl = this.feeds(e.x + DX[l], e.y + DY[l], opp(l));
    const fr = this.feeds(e.x + DX[r], e.y + DY[r], opp(r));
    if (fl && !fr) return l;
    if (fr && !fl) return r;
    return back;
  }

  private drawBelt(g: Graphics, e: Entity, alpha = 1, entry?: number, chevron = true) {
    const x0 = e.x * T, y0 = e.y * T, cx = x0 + T / 2, cy = y0 + T / 2;
    const ent = entry ?? this.beltEntry(e);
    g.rect(x0 + 1, y0 + 1, T - 2, T - 2).fill({ color: PAL.beltBed, alpha });
    const ex = cx + DX[ent] * T / 2, ey = cy + DY[ent] * T / 2;
    const ox = cx + DX[e.rot] * T / 2, oy = cy + DY[e.rot] * T / 2;
    g.moveTo(ex, ey).lineTo(cx, cy).lineTo(ox, oy).stroke({ width: T * 0.56, color: PAL.beltTrack, alpha, cap: 'butt', join: 'round' });
    if (!chevron) return;
    // chevron
    const ax = DX[e.rot], ay = DY[e.rot], px = -ay, py = ax;
    const tipX = cx + ax * T * 0.16, tipY = cy + ay * T * 0.16;
    g.moveTo(tipX - ax * T * 0.14 + px * T * 0.13, tipY - ay * T * 0.14 + py * T * 0.13)
      .lineTo(tipX, tipY)
      .lineTo(tipX - ax * T * 0.14 - px * T * 0.13, tipY - ay * T * 0.14 - py * T * 0.13)
      .stroke({ width: 2.5, color: PAL.beltArrow, alpha, cap: 'round', join: 'round' });
  }

  private portMarks(g: Graphics, type: Exclude<BType, 'hub'>, x: number, y: number, rot: number, alpha: number, labels?: Container) {
    const def = DEFS[type];
    const cells = entityCells(type, x, y, rot);
    const tri = (cx: number, cy: number, d: number, out: boolean, color: number) => {
      const ax = DX[d], ay = DY[d], px = -ay, py = ax;
      const bx = cx + ax * (T / 2 - (out ? 7 : 1)), by = cy + ay * (T / 2 - (out ? 7 : 1));
      const s = out ? 1 : -1;
      g.poly([
        bx + ax * 6 * s, by + ay * 6 * s,
        bx + px * 6, by + py * 6,
        bx - px * 6, by - py * 6,
      ]).fill({ color, alpha });
    };
    def.outputs.forEach((p) => {
      const [cx, cy] = cells[p.cell];
      tri(cx * T + T / 2, cy * T + T / 2, sideDir(rot, p.side), true, PAL.accent);
    });
    def.inputs.forEach((p) => {
      const [cx, cy] = cells[p.cell];
      tri(cx * T + T / 2, cy * T + T / 2, sideDir(rot, p.side), false, p.kind === 'color' ? 0xd46ad8 : PAL.inPort);
    });
    if (!labels) return;
    // Labels stay readable whatever the rotation: they sit inside the cell, just behind the port.
    for (const p of [...def.inputs, ...def.outputs]) {
      if (!p.label) continue;
      const [cx, cy] = cells[p.cell];
      const d = sideDir(rot, p.side);
      const isMark = p.label.startsWith('half:') || p.label.startsWith('quad:');
      const s = new Sprite(isMark ? this.markTexture(p.label) : this.labelTexture(p.label));
      s.anchor.set(0.5);
      s.alpha = alpha;
      s.position.set(cx * T + T / 2 + DX[d] * T * 0.16, cy * T + T / 2 + DY[d] * T * 0.16);
      labels.addChild(s);
    }
  }

  drawBuilding(g: Graphics, type: Exclude<BType, 'hub'>, x: number, y: number, rot: number, alpha: number, invalid: boolean, labels?: Container) {
    if (type === 'belt') {
      this.drawBelt(g, { x, y, rot } as Entity, alpha, opp(rot));
      return;
    }
    const cells = entityCells(type, x, y, rot);
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const bx = Math.min(...xs) * T + 3, by = Math.min(...ys) * T + 3;
    const bw = (Math.max(...xs) - Math.min(...xs) + 1) * T - 6, bh = (Math.max(...ys) - Math.min(...ys) + 1) * T - 6;
    const body = invalid ? PAL.bad : PAL.body;
    g.roundRect(bx, by, bw, bh, 7).fill({ color: body, alpha }).stroke({ width: 2, color: invalid ? PAL.bad : PAL.bodyEdge, alpha });
    const cx = bx + bw / 2, cy = by + bh / 2;
    const ink = { width: 2.6, color: 0x2c3646, alpha, cap: 'round' as const, join: 'round' as const };

    switch (type) {
      case 'extractor':
        g.circle(cx, cy, 9).fill({ color: 0x4a5870, alpha });
        g.circle(cx, cy, 4).fill({ color: PAL.accent, alpha });
        break;
      case 'cutter': case 'cutterQuad': {
        // dashed cut lines on every boundary between neighbouring cells
        for (let i = 0; i + 1 < cells.length; i++) {
          const [c0, c1] = [cells[i], cells[i + 1]];
          const mx = (c0[0] + c1[0] + 1) / 2 * T, my = (c0[1] + c1[1] + 1) / 2 * T;
          const horiz = c0[1] !== c1[1];
          for (let k = 0; k < 4; k++) {
            const o = -T * 0.38 + k * T * 0.2;
            if (horiz) g.moveTo(mx + o, my).lineTo(mx + o + T * 0.1, my);
            else g.moveTo(mx, my + o).lineTo(mx, my + o + T * 0.1);
          }
        }
        g.stroke({ width: 2.5, color: 0xd9534f, alpha });
        break;
      }
      case 'rotator': case 'rotatorCCW': {
        // moveTo first: otherwise the arc joins the previous path with a stray line
        const ccw = type === 'rotatorCCW';
        const a0 = ccw ? Math.PI * 0.45 : -Math.PI * 0.9, a1 = ccw ? Math.PI * 1.9 : Math.PI * 0.55;
        g.moveTo(cx + Math.cos(a0) * 9, cy + Math.sin(a0) * 9).arc(cx, cy, 9, a0, a1).stroke(ink);
        if (ccw) g.poly([cx + 3, cy + 7, cx - 3, cy + 12, cx - 4, cy + 4]).fill({ color: 0x2c3646, alpha });
        else g.poly([cx - 3, cy + 7, cx + 3, cy + 12, cx + 4, cy + 4]).fill({ color: 0x2c3646, alpha });
        break;
      }
      case 'rotator180':
        g.moveTo(cx - 9, cy).arc(cx, cy, 9, Math.PI, Math.PI * 2).stroke(ink);
        g.poly([cx + 5, cy - 1, cx + 13, cy - 1, cx + 9, cy + 5]).fill({ color: 0x2c3646, alpha });
        g.moveTo(cx + 9, cy + 6).arc(cx, cy + 6, 9, 0, Math.PI).stroke({ ...ink, width: 1.6 });
        break;
      case 'mixer':
        g.circle(cx - 6, cy - 2, 5).fill({ color: 0xff6b6b, alpha });
        g.circle(cx + 6, cy - 2, 5).fill({ color: 0x5da8ff, alpha });
        g.circle(cx, cy + 5, 5).fill({ color: 0xc98bff, alpha });
        break;
      case 'painterDouble': {
        const cols = [0xff6b6b, 0x74d67a, 0x5da8ff, 0xffd84a];
        cols.forEach((c, i) => g.circle(cx - 13.5 + i * 9, cy, 4.2).fill({ color: c, alpha }));
        break;
      }
      case 'balancer':
        g.moveTo(cx, cy + 9).lineTo(cx, cy).lineTo(cx - 8, cy - 8).moveTo(cx, cy).lineTo(cx + 8, cy - 8).stroke(ink);
        break;
      case 'tunnelIn': case 'tunnelOut': {
        g.roundRect(cx - 11, cy - 11, 22, 22, 5).fill({ color: 0x2b3545, alpha });
        const ax = DX[rot], ay = DY[rot];
        // Both ends point along the flow; the bar marks the side that goes underground.
        g.moveTo(cx - ax * 5 - ay * 6, cy - ay * 5 + ax * 6).lineTo(cx + ax * 3, cy + ay * 3)
          .lineTo(cx - ax * 5 + ay * 6, cy - ay * 5 - ax * 6).stroke({ width: 2.4, color: 0xaebbd0, alpha, cap: 'round', join: 'round' });
        const k = type === 'tunnelIn' ? 1 : -1;
        g.moveTo(cx + ax * 9 * k - ay * 8, cy + ay * 9 * k + ax * 8).lineTo(cx + ax * 9 * k + ay * 8, cy + ay * 9 * k - ax * 8)
          .stroke({ width: 3, color: 0xf2b134, alpha, cap: 'round' });
        break;
      }
      case 'stacker':
        g.roundRect(cx - 9, cy - 1, 18, 8, 2).fill({ color: 0x8796ab, alpha });
        g.roundRect(cx - 7, cy - 9, 14, 7, 2).fill({ color: 0x5c6c84, alpha });
        break;
      case 'painter': {
        const cols = [0xff6b6b, 0x74d67a, 0x5da8ff];
        cols.forEach((c, i) => g.circle(cx - 9 + i * 9, cy, 4.2).fill({ color: c, alpha }));
        break;
      }
      case 'trash':
        g.moveTo(cx - 7, cy - 7).lineTo(cx + 7, cy + 7).moveTo(cx + 7, cy - 7).lineTo(cx - 7, cy + 7).stroke(ink);
        break;
    }
    this.portMarks(g, type, x, y, rot, alpha, labels);
  }

  private drawHub(g: Graphics, e: Entity) {
    const x0 = e.x * T + 3, y0 = e.y * T + 3, s = HUB_SIZE * T - 6;
    g.roundRect(x0, y0, s, s, 12).fill(PAL.hub).stroke({ width: 3, color: PAL.hubEdge });
    g.roundRect(x0 + 10, y0 + 10, s - 20, s - 20, 8).stroke({ width: 1.5, color: 0xc4ccd7 });
    this.hubIcon.position.set(x0 + s / 2, y0 + s / 2 - 16);
    this.hubText.position.set(x0 + s / 2, y0 + s - 30);
  }

  updateHub() {
    const f = this.f;
    this.hubIcon.texture = this.texture(f.goal.goal);
    this.hubIcon.scale.set(1.9);
    this.hubText.text = `${f.delivered} / ${f.goal.amount}`;
  }

  // ---------- dynamic items ----------
  drawItems() {
    const f = this.f;
    let n = 0;
    const view = this.visibleRect();
    this.updateLOD();
    this.cullChunks(view);
    const arrows = this.animate && !this.far;
    const now = performance.now();
    const st = this.status;
    st.clear();
    // A red "!" on any output that has been unable to hand its item on for a while.
    const blocked = (key: string, has: boolean, px: number, py: number) => {
      if (!has) { this.stuckSince.delete(key); return; }
      const since = this.stuckSince.get(key) ?? now;
      this.stuckSince.set(key, since);
      if (now - since < 700) return;
      st.circle(px, py, 8).fill(0xe25b5b).stroke({ width: 2, color: 0xffffff });
      st.rect(px - 1.4, py - 5, 2.8, 6).fill(0xffffff);
      st.circle(px, py + 3.6, 1.5).fill(0xffffff);
    };
    const put = (item: string, x: number, y: number, scale: number) => {
      if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) return;
      let s = this.pool[n];
      if (!s) { s = new Sprite(); s.anchor.set(0.5); this.items.addChild(s); this.pool.push(s); }
      s.visible = true;
      s.texture = this.texture(item);
      s.position.set(x, y);
      s.scale.set(scale);
      n++;
    };
    const fx = this.beltFx;
    fx.clear();
    // Arrows slide along belts at belt speed; two per tile.
    const phase = this.animate ? ((now / 1000) * beltSpeed(f)) % 0.5 : 0.25;
    const pathPoint = (cx: number, cy: number, from: number, to: number, s: number): [number, number, number] => {
      if (s < 0.5) { const t = s / 0.5; return [cx + DX[from] * T / 2 * (1 - t), cy + DY[from] * T / 2 * (1 - t), opp(from)]; }
      const t = (s - 0.5) / 0.5; return [cx + DX[to] * T / 2 * t, cy + DY[to] * T / 2 * t, to];
    };
    for (const e of f.entities.values()) {
      if (e.type === 'belt') {
        const cx = e.x * T + T / 2, cy = e.y * T + T / 2;
        if (cx < view.x0 || cx > view.x1 || cy < view.y0 || cy > view.y1) continue;
        if (arrows) {
          const from = this.entryCache.get(e.id) ?? opp(e.rot);
          for (const s0 of [phase, phase + 0.5]) {
            const [px, py, d] = pathPoint(cx, cy, from, e.rot, s0);
            const ax = DX[d], ay = DY[d], qx = -ay, qy = ax;
            fx.moveTo(px - ax * 5 + qx * 5, py - ay * 5 + qy * 5).lineTo(px, py).lineTo(px - ax * 5 - qx * 5, py - ay * 5 - qy * 5);
          }
        }
        for (const it of e.items) {
          const from = it.from;
          let x: number, y: number;
          if (it.p < 0.5) {
            const t = it.p / 0.5;
            x = cx + DX[from] * T / 2 * (1 - t); y = cy + DY[from] * T / 2 * (1 - t);
          } else {
            const t = (it.p - 0.5) / 0.5;
            x = cx + DX[e.rot] * T / 2 * t; y = cy + DY[e.rot] * T / 2 * t;
          }
          put(it.item, x, y, 0.62);
        }
      } else if (e.type !== 'hub' && e.type !== 'trash') {
        const def = DEFS[e.type];
        // An entrance without an exit in front of it swallows the line: flag it on its front edge.
        if (e.type === 'tunnelIn' && !tunnelExit(f, e)) blocked(`${e.id}:tunnel`, true, e.x * T + T / 2 + DX[e.rot] * T * 0.5, e.y * T + T / 2 + DY[e.rot] * T * 0.5);
        e.outBuf.forEach((it, k) => {
          const [cx, cy] = e.cells[def.outputs[k].cell];
          const d = sideDir(e.rot, def.outputs[k].side);
          blocked(`${e.id}:${k}`, !!it, cx * T + T / 2 + DX[d] * T * 0.5, cy * T + T / 2 + DY[d] * T * 0.5);
          if (!it) return;
          put(it, cx * T + T / 2 + DX[d] * T * 0.28, cy * T + T / 2 + DY[d] * T * 0.28, 0.5);
        });
        if (e.pending && e.type !== 'extractor') {
          const [cx, cy] = e.cells[0];
          const p = machineProgress(f, e);
          const shown = e.pending.find((q) => q) ?? null;
          if (shown) put(shown, cx * T + T / 2, cy * T + T / 2, 0.45 + 0.15 * p);
          // progress bar along the machine's body
          const xs = e.cells.map((c) => c[0]), ys = e.cells.map((c) => c[1]);
          const bx = Math.min(...xs) * T + 8, by = (Math.max(...ys) + 1) * T - 9;
          const bw = (Math.max(...xs) - Math.min(...xs) + 1) * T - 16;
          st.rect(bx, by, bw, 3).fill({ color: 0x1d2430, alpha: 0.25 });
          st.rect(bx, by, bw * p, 3).fill(0xf2b134);
        }
      }
    }
    if (arrows) fx.stroke({ width: 2.2, color: 0x7d91ae, cap: 'round', join: 'round' });
    for (let k = n; k < this.pool.length; k++) this.pool[k].visible = false;
  }

  /** Which side each belt is fed from, refreshed whenever the layout changes. */
  private entryCache = new Map<number, number>();

  visibleRect() {
    const a = this.camera.toLocal({ x: 0, y: 0 });
    const b = this.camera.toLocal({ x: this.viewW, y: this.viewH });
    return { x0: a.x - T, y0: a.y - T, x1: b.x + T, y1: b.y + T };
  }

  // ---------- overlay ----------
  clearOverlay() { this.overlay.clear(); this.clearLabels(this.overlayLabels); }

  previewBuilding(type: Exclude<BType, 'hub'>, x: number, y: number, rot: number) {
    const g = this.overlay;
    this.clearOverlay();
    if (!inMap(x, y)) return;
    const ok = canPlace(this.f, type, x, y, rot).ok;
    this.drawBuilding(g, type, x, y, rot, 0.75, !ok, this.overlayLabels);
  }

  previewDelete(cells: [number, number][]) {
    const g = this.overlay;
    this.clearOverlay();
    for (const [x, y] of cells) g.rect(x * T + 2, y * T + 2, T - 4, T - 4).fill({ color: PAL.bad, alpha: 0.35 }).stroke({ width: 2, color: PAL.bad });
  }

  /** Selection rectangle: blue frame, with the buildings that will be copied tinted. */
  previewSelection(x0: number, y0: number, x1: number, y1: number) {
    const g = this.overlay;
    this.clearOverlay();
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (const e of this.f.entities.values()) {
      if (e.type === 'hub' || e.x < ax || e.x > bx || e.y < ay || e.y > by) continue;
      for (const [cx, cy] of e.cells) g.rect(cx * T + 2, cy * T + 2, T - 4, T - 4).fill({ color: 0x5da8ff, alpha: 0.25 });
    }
    g.rect(ax * T, ay * T, (bx - ax + 1) * T, (by - ay + 1) * T).fill({ color: 0x5da8ff, alpha: 0.08 }).stroke({ width: 2, color: 0x5da8ff });
  }

  /** Ghost of a blueprint about to be pasted at (ox, oy). Returns how many parts fit. */
  previewBlueprint(parts: BlueprintPart[], ox: number, oy: number): number {
    const g = this.overlay;
    this.clearOverlay();
    let ok = 0;
    for (const [t, dx, dy, r] of parts) {
      const fits = canPlace(this.f, t, ox + dx, oy + dy, r).ok;
      if (fits) ok++;
      this.drawBuilding(g, t, ox + dx, oy + dy, r, 0.55, !fits);
    }
    return ok;
  }

  hoverCell(x: number, y: number) {
    const g = this.overlay;
    this.clearOverlay();
    if (!inMap(x, y)) return;
    const e = entityAt(this.f, x, y);
    const cells = e ? e.cells : [[x, y] as [number, number]];
    for (const [cx, cy] of cells) g.rect(cx * T + 1, cy * T + 1, T - 2, T - 2).stroke({ width: 2, color: 0xffffff, alpha: 0.5 });
  }

  // ---------- camera ----------
  screenToCell(px: number, py: number): [number, number] {
    const p = this.camera.toLocal({ x: px, y: py });
    return [Math.floor(p.x / T), Math.floor(p.y / T)];
  }
  centerOn(cx: number, cy: number) {
    const s = this.camera.scale.x;
    this.camera.position.set(this.app.screen.width / 2 - cx * T * s, this.app.screen.height / 2 - cy * T * s);
  }
  zoomAt(px: number, py: number, factor: number) {
    const old = this.camera.scale.x;
    const s = Math.max(0.25, Math.min(2.2, old * factor));
    const before = this.camera.toLocal({ x: px, y: py });
    this.camera.scale.set(s);
    this.camera.position.set(px - before.x * s, py - before.y * s);
  }
  pan(dx: number, dy: number) { this.camera.position.x += dx; this.camera.position.y += dy; }
}
