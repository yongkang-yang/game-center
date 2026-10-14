import 'pixi.js/unsafe-eval'; // CSP-safe: no new Function() at runtime
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import {
  Factory, Entity, BType, DEFS, DX, DY, MAP, HUB_SIZE, opp, sideDir, entityAt, cellIdx, inMap, entityCells, canPlace,
} from '../sim/factory';
import { drawItem, COLOR_HEX } from './shapes';
import { Color } from '../sim/shape';

export const T = 40; // tile size in px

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
  belts = new Graphics();
  buildings = new Graphics();
  items = new Container();
  hubLayer = new Container();
  overlay = new Graphics();
  status = new Graphics();
  labels = new Container();
  overlayLabels = new Container();
  private stuckSince = new Map<string, number>();
  private pool: Sprite[] = [];
  private texCache = new Map<string, Texture>();
  private hubIcon = new Sprite();
  private hubText!: Text;
  f!: Factory;

  async init(parent: HTMLElement) {
    this.app = new Application();
    await this.app.init({
      resizeTo: parent, background: PAL.ground, antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
    });
    parent.appendChild(this.app.canvas);
    this.app.stage.addChild(this.camera);
    this.camera.addChild(this.ground, this.resIcons, this.belts, this.buildings, this.labels, this.items, this.status, this.hubLayer, this.overlay, this.overlayLabels);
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

  redrawStatic() {
    const f = this.f;
    this.belts.clear();
    this.buildings.clear();
    this.clearLabels(this.labels);
    for (const e of f.entities.values()) {
      if (e.type === 'belt') this.drawBelt(this.belts, e);
      else if (e.type === 'hub') this.drawHub(this.buildings, e);
      else this.drawBuilding(this.buildings, e.type, e.x, e.y, e.rot, 1, false, this.labels);
    }
  }

  private clearLabels(c: Container) { c.removeChildren().forEach((s) => s.destroy()); }

  /** Shape-agnostic "which half" mark: a 2x2 grid with the west (W) or east (E) half filled. */
  private halfTexture(side: 'W' | 'E'): Texture {
    const key = 'half:' + side;
    let t = this.texCache.get(key);
    if (!t) {
      const g = new Graphics();
      const s = 7; // half size
      g.rect(side === 'W' ? -s : 0, -s, s, s * 2).fill(0x1d2430);
      g.rect(-s, -s, s * 2, s * 2).stroke({ width: 1.6, color: 0x1d2430 });
      g.moveTo(0, -s).lineTo(0, s).moveTo(-s, 0).lineTo(s, 0).stroke({ width: 1, color: side === 'W' ? 0x8794a6 : 0x8794a6 });
      t = this.app.renderer.generateTexture({ target: g, resolution: 3 });
      g.destroy();
      this.texCache.set(key, t);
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

  private drawBelt(g: Graphics, e: Entity, alpha = 1, entry?: number) {
    const x0 = e.x * T, y0 = e.y * T, cx = x0 + T / 2, cy = y0 + T / 2;
    const ent = entry ?? this.beltEntry(e);
    g.rect(x0 + 1, y0 + 1, T - 2, T - 2).fill({ color: PAL.beltBed, alpha });
    const ex = cx + DX[ent] * T / 2, ey = cy + DY[ent] * T / 2;
    const ox = cx + DX[e.rot] * T / 2, oy = cy + DY[e.rot] * T / 2;
    g.moveTo(ex, ey).lineTo(cx, cy).lineTo(ox, oy).stroke({ width: T * 0.56, color: PAL.beltTrack, alpha, cap: 'butt', join: 'round' });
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
      const isHalf = p.label.startsWith('half:');
      const s = new Sprite(isHalf ? this.halfTexture(p.label.slice(5) as 'W' | 'E') : this.labelTexture(p.label));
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
      case 'cutter': {
        // dashed cut line between the two cells
        const [c0, c1] = cells;
        const mx = (c0[0] + c1[0] + 1) / 2 * T, my = (c0[1] + c1[1] + 1) / 2 * T;
        const horiz = c0[1] !== c1[1];
        for (let k = -2; k <= 1; k++) {
          if (horiz) g.moveTo(mx - T * 0.38 + (k + 2) * T * 0.2, my).lineTo(mx - T * 0.38 + (k + 2) * T * 0.2 + T * 0.1, my);
          else g.moveTo(mx, my - T * 0.38 + (k + 2) * T * 0.2).lineTo(mx, my - T * 0.38 + (k + 2) * T * 0.2 + T * 0.1);
        }
        g.stroke({ width: 2.5, color: 0xd9534f, alpha });
        break;
      }
      case 'rotator':
        // moveTo first: otherwise the arc joins the previous path with a stray line
        g.moveTo(cx + Math.cos(-Math.PI * 0.9) * 9, cy + Math.sin(-Math.PI * 0.9) * 9)
          .arc(cx, cy, 9, -Math.PI * 0.9, Math.PI * 0.55).stroke(ink);
        g.poly([cx - 3, cy + 7, cx + 3, cy + 12, cx + 4, cy + 4]).fill({ color: 0x2c3646, alpha });
        break;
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
    for (const e of f.entities.values()) {
      if (e.type === 'belt') {
        const cx = e.x * T + T / 2, cy = e.y * T + T / 2;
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
        e.outBuf.forEach((it, k) => {
          const [cx, cy] = e.cells[def.outputs[k].cell];
          const d = sideDir(e.rot, def.outputs[k].side);
          blocked(`${e.id}:${k}`, !!it, cx * T + T / 2 + DX[d] * T * 0.5, cy * T + T / 2 + DY[d] * T * 0.5);
          if (!it) return;
          put(it, cx * T + T / 2 + DX[d] * T * 0.28, cy * T + T / 2 + DY[d] * T * 0.28, 0.5);
        });
        if (e.pending && e.type !== 'extractor') {
          const [cx, cy] = e.cells[0];
          const shown = e.pending.find((p) => p) ?? null;
          if (shown) put(shown, cx * T + T / 2, cy * T + T / 2, 0.45 + 0.15 * (e.progress / def.time));
        }
      }
    }
    for (let k = n; k < this.pool.length; k++) this.pool[k].visible = false;
  }

  visibleRect() {
    const a = this.camera.toLocal({ x: 0, y: 0 });
    const b = this.camera.toLocal({ x: this.app.screen.width, y: this.app.screen.height });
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
