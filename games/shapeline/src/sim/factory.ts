// Pure-data factory simulation: grid, resources, entities, belts, machines, hub.
import { parseShape, shapeKey, cutHalf, rotateCW, stack, paint, Color } from './shape';

export const MAP = 96;
export const HUB_SIZE = 4;
export const HUB_X = MAP / 2 - 2, HUB_Y = MAP / 2 - 2;

// Directions: 0 N, 1 E, 2 S, 3 W
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const opp = (d: number) => (d + 2) & 3;

/** An item is a shape key ("CuCuCuCu") or a colour ("#r"). */
export type Item = string;
export const isColor = (it: Item) => it[0] === '#';

export type BType = 'belt' | 'extractor' | 'cutter' | 'rotator' | 'stacker' | 'painter' | 'trash' | 'hub';
type Side = 'front' | 'back' | 'left' | 'right';
// `label` is drawn on the machine next to the port: a shape key shows that shape as an icon, anything else is text.
interface PortDef { cell: number; side: Side; kind?: 'shape' | 'color'; label?: string }
interface BDef { w: number; inputs: PortDef[]; outputs: PortDef[]; time: number; name: string; desc: string }

export const DEFS: Record<Exclude<BType, 'hub'>, BDef> = {
  belt: { w: 1, inputs: [], outputs: [{ cell: 0, side: 'front' }], time: 0, name: '传送带', desc: '拖动铺设，方向跟随拖动。侧面可以汇入。' },
  extractor: { w: 1, inputs: [], outputs: [{ cell: 0, side: 'front' }], time: 0.8, name: '采集器', desc: '放在矿上，从箭头方向送出形状或颜料。' },
  cutter: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front', label: 'half:W' }, { cell: 1, side: 'front', label: 'half:E' }], time: 0.7, name: '切割机', desc: '把任何形状竖着切成左右两半。出口旁的小方块涂黑哪一半，这个口就送出哪一半。两个出口都要接上，任一个堵住就停工。' },
  rotator: { w: 1, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front' }], time: 0.4, name: '旋转器', desc: '把形状顺时针转 90°。' },
  stacker: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape', label: '底' }, { cell: 1, side: 'back', kind: 'shape', label: '上' }], outputs: [{ cell: 0, side: 'front' }], time: 1.0, name: '堆叠机', desc: '标“底”的入口进底层，标“上”的入口进上层。两者不重叠时拼成同一层，否则叠成两层。' },
  painter: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape', label: '形' }, { cell: 1, side: 'back', kind: 'color', label: '色' }], outputs: [{ cell: 0, side: 'front' }], time: 0.8, name: '上色机', desc: '标“形”的入口进形状，粉色标“色”的入口进颜料，整个形状染成该颜色。' },
  trash: { w: 1, inputs: [], outputs: [], time: 0, name: '垃圾桶', desc: '四面都能接收，销毁一切物品。' },
};

export const BELT_SPEED = 2.2; // tiles per second
export const SPACING = 0.5;    // min distance between items on a belt (tiles)

export interface BeltItem { item: Item; p: number; from: number }

export interface Entity {
  id: number;
  type: BType;
  x: number; y: number; rot: number;
  cells: [number, number][];
  inBuf: (Item | null)[];
  outBuf: (Item | null)[];
  pending: (Item | null)[] | null;
  progress: number;
  items: BeltItem[];      // belts only
  resource: Item | null;  // extractors only
}

export interface Level { goal: string; amount: number; unlock: BType[]; hint: string }

export const LEVELS: Level[] = [
  { goal: 'CuCuCuCu', amount: 30, unlock: ['cutter', 'trash'], hint: '把采集器放在灰色圆形矿上，用传送带接到中间的枢纽。' },
  { goal: 'CuCu----', amount: 40, unlock: ['rotator'], hint: '用切割机把圆切开。小方块涂黑右半边的出口接枢纽，另一个出口接垃圾桶。' },
  { goal: 'Cu----Cu', amount: 60, unlock: ['painter'], hint: '上半圆：把左半边顺时针转一次就是上半边。' },
  { goal: 'CrCrCrCr', amount: 80, unlock: ['stacker'], hint: '上色机：“形”入口接圆，“色”入口接红色颜料（红色矿在枢纽下方）。' },
  { goal: 'CuCuRuRu', amount: 100, unlock: [], hint: '右半边是圆、左半边是方：分别切出来，再用堆叠机拼起来。' },
  { goal: 'RbRbRbRb:CrCrCrCr', amount: 120, unlock: [], hint: '底层蓝色方块，上层红色圆：先分别上色，再堆叠（蓝方块进“底”，红圆进“上”）。' },
];

export const START_UNLOCKED: BType[] = ['belt', 'extractor'];

export interface Factory {
  seed: number;
  resources: (Item | null)[];
  grid: Int32Array;      // entity id per cell, -1 empty
  gridCell: Uint8Array;  // which cell of the entity
  entities: Map<number, Entity>;
  nextId: number;
  hubId: number;
  level: number;          // index into LEVELS; >= LEVELS.length means freeplay
  goal: Level;
  delivered: number;      // toward current goal
  totalDelivered: number;
  unlocked: Set<BType>;
  freeplayRound: number;
  events: { levelUp?: Level; delivered: number };
}

export function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP && y < MAP;
export const cellIdx = (x: number, y: number) => y * MAP + x;

// ---------- world generation ----------
function generateResources(seed: number): (Item | null)[] {
  const res: (Item | null)[] = new Array(MAP * MAP).fill(null);
  const rand = mulberry32(seed);
  const blob = (cx: number, cy: number, r: number, item: Item) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        if (!inMap(x, y)) continue;
        if (x >= HUB_X - 2 && x < HUB_X + HUB_SIZE + 2 && y >= HUB_Y - 2 && y < HUB_Y + HUB_SIZE + 2) continue;
        if (Math.hypot(x - cx, y - cy) + (rand() - 0.5) * 1.3 < r) res[cellIdx(x, y)] = item;
      }
  };
  const C = MAP / 2;
  const around = (dist: number) => {
    const a = rand() * Math.PI * 2;
    return [C + Math.cos(a) * dist, C + Math.sin(a) * dist];
  };
  // Guaranteed starter patches in fixed directions so the first levels are easy to read.
  blob(C - 12, C - 1, 2.6, 'CuCuCuCu');
  blob(C + 12, C + 1, 2.6, 'RuRuRuRu');
  blob(C + 1, C + 12, 2.2, '#r');
  blob(C - 1, C - 12, 2.2, '#b');
  blob(C - 11, C + 11, 2.0, '#g');
  blob(C + 11, C - 11, 2.2, 'CuCuCuCu');
  // Scattered patches further out
  const pool: Item[] = ['CuCuCuCu', 'RuRuRuRu', 'SuSuSuSu', 'WuWuWuWu', '#r', '#g', '#b', 'CuCuCuCu', 'RuRuRuRu', 'SuSuSuSu'];
  for (let k = 0; k < 34; k++) {
    const [x, y] = around(20 + rand() * 26);
    blob(x, y, 1.6 + rand() * 2.2, pool[k % pool.length]);
  }
  return res;
}

export function newFactory(seed = Math.floor(Math.random() * 1e9)): Factory {
  const f: Factory = {
    seed, resources: generateResources(seed),
    grid: new Int32Array(MAP * MAP).fill(-1), gridCell: new Uint8Array(MAP * MAP),
    entities: new Map(), nextId: 1, hubId: 0,
    level: 0, goal: LEVELS[0], delivered: 0, totalDelivered: 0,
    unlocked: new Set(START_UNLOCKED), freeplayRound: 0,
    events: { delivered: 0 },
  };
  const hub = makeEntity(f, 'hub', HUB_X, HUB_Y, 0);
  f.hubId = hub.id;
  return f;
}

// ---------- geometry ----------
export function entityCells(type: BType, x: number, y: number, rot: number): [number, number][] {
  if (type === 'hub') {
    const cells: [number, number][] = [];
    for (let dy = 0; dy < HUB_SIZE; dy++) for (let dx = 0; dx < HUB_SIZE; dx++) cells.push([x + dx, y + dy]);
    return cells;
  }
  const w = DEFS[type].w, r = (rot + 1) & 3;
  const cells: [number, number][] = [];
  for (let i = 0; i < w; i++) cells.push([x + DX[r] * i, y + DY[r] * i]);
  return cells;
}

export function sideDir(rot: number, side: Side) {
  return side === 'front' ? rot : side === 'back' ? opp(rot) : side === 'left' ? (rot + 3) & 3 : (rot + 1) & 3;
}

function makeEntity(f: Factory, type: BType, x: number, y: number, rot: number): Entity {
  const def = type === 'hub' ? null : DEFS[type];
  const e: Entity = {
    id: f.nextId++, type, x, y, rot,
    cells: entityCells(type, x, y, rot),
    inBuf: def ? def.inputs.map(() => null) : [],
    outBuf: def ? def.outputs.map(() => null) : [],
    pending: null, progress: 0, items: [],
    resource: type === 'extractor' ? f.resources[cellIdx(x, y)] : null,
  };
  e.cells.forEach(([cx, cy], i) => { f.grid[cellIdx(cx, cy)] = e.id; f.gridCell[cellIdx(cx, cy)] = i; });
  f.entities.set(e.id, e);
  return e;
}

export function entityAt(f: Factory, x: number, y: number): Entity | null {
  if (!inMap(x, y)) return null;
  const id = f.grid[cellIdx(x, y)];
  return id >= 0 ? f.entities.get(id)! : null;
}

export type PlaceCheck = { ok: true } | { ok: false; reason: string };

export function canPlace(f: Factory, type: BType, x: number, y: number, rot: number): PlaceCheck {
  if (type === 'hub') return { ok: false, reason: '' };
  if (!f.unlocked.has(type)) return { ok: false, reason: '尚未解锁' };
  for (const [cx, cy] of entityCells(type, x, y, rot)) {
    if (!inMap(cx, cy)) return { ok: false, reason: '超出地图' };
    const e = entityAt(f, cx, cy);
    if (e && e.type !== 'belt') return { ok: false, reason: '这里已经有机器了' };
  }
  if (type === 'extractor' && !f.resources[cellIdx(x, y)]) return { ok: false, reason: '采集器要放在矿上' };
  return { ok: true };
}

/** Places a building. Belts underneath are replaced. Returns the new entity or null. */
export function place(f: Factory, type: BType, x: number, y: number, rot: number): Entity | null {
  if (!canPlace(f, type, x, y, rot).ok) return null;
  for (const [cx, cy] of entityCells(type, x, y, rot)) {
    const e = entityAt(f, cx, cy);
    if (e) {
      if (type === 'belt' && e.type === 'belt') { e.rot = rot; return e; } // re-orient in place, keep items
      remove(f, cx, cy);
    }
  }
  return makeEntity(f, type, x, y, rot);
}

export function remove(f: Factory, x: number, y: number): boolean {
  const e = entityAt(f, x, y);
  if (!e || e.type === 'hub') return false;
  for (const [cx, cy] of e.cells) f.grid[cellIdx(cx, cy)] = -1;
  f.entities.delete(e.id);
  return true;
}

// ---------- item transfer ----------
/** Offer an item to whatever occupies (x,y), arriving from world direction `fromDir` (direction pointing back at the sender). */
function offer(f: Factory, x: number, y: number, fromDir: number, item: Item): boolean {
  const e = entityAt(f, x, y);
  if (!e) return false;
  const cell = f.gridCell[cellIdx(x, y)];
  switch (e.type) {
    case 'hub':
      deliver(f, item);
      return true;
    case 'trash':
      return true;
    case 'belt': {
      if (fromDir === e.rot) return false; // can't enter through the front
      const tail = e.items[e.items.length - 1];
      if (tail && tail.p < SPACING) return false;
      e.items.push({ item, p: 0, from: fromDir });
      return true;
    }
    case 'extractor':
      return false;
    default: {
      const def = DEFS[e.type];
      for (let k = 0; k < def.inputs.length; k++) {
        const port = def.inputs[k];
        if (port.cell !== cell || sideDir(e.rot, port.side) !== fromDir) continue;
        if (e.inBuf[k] !== null) return false;
        if (port.kind === 'shape' && isColor(item)) return false;
        if (port.kind === 'color' && !isColor(item)) return false;
        e.inBuf[k] = item;
        return true;
      }
      return false;
    }
  }
}

function pushOutputs(f: Factory, e: Entity) {
  const def = DEFS[e.type as Exclude<BType, 'hub'>];
  for (let k = 0; k < e.outBuf.length; k++) {
    const it = e.outBuf[k];
    if (it === null) continue;
    const port = def.outputs[k];
    const [cx, cy] = e.cells[port.cell];
    const d = sideDir(e.rot, port.side);
    if (offer(f, cx + DX[d], cy + DY[d], opp(d), it)) e.outBuf[k] = null;
  }
}

function deliver(f: Factory, item: Item) {
  f.totalDelivered++;
  if (item !== f.goal.goal) return;
  f.delivered++;
  f.events.delivered++;
  if (f.delivered >= f.goal.amount) levelUp(f);
}

function levelUp(f: Factory) {
  const done = f.goal;
  done.unlock.forEach((u) => f.unlocked.add(u));
  f.level++;
  f.delivered = 0;
  f.goal = goalFor(f);
  f.events.levelUp = done;
}

export function goalFor(f: Factory): Level {
  if (f.level < LEVELS.length) return LEVELS[f.level];
  const round = f.level - LEVELS.length;
  return { goal: freeplayShape(f.seed + round * 7919), amount: 150 + round * 25, unlock: [], hint: '自由模式：随机目标，产线越搭越大吧。' };
}

function freeplayShape(seed: number): string {
  const rand = mulberry32(seed);
  const types = ['C', 'R', 'S', 'W'];
  const colors = ['u', 'r', 'g', 'b'];
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
  const layers = rand() < 0.45 ? 2 : 1;
  const out: string[] = [];
  for (let l = 0; l < layers; l++) {
    if (rand() < 0.5) {
      const q = pick(types) + pick(colors);
      out.push(q + q + q + q);
    } else {
      // two halves, split east/west or north/south
      const a = pick(types) + pick(colors), b = pick(types) + pick(colors);
      out.push(rand() < 0.5 ? a + a + b + b : a + b + b + a);
    }
  }
  return out.join(':');
}

// ---------- simulation step ----------
export function step(f: Factory, dt: number) {
  for (const e of f.entities.values()) {
    switch (e.type) {
      case 'belt': stepBelt(f, e, dt); break;
      case 'extractor':
        if (e.outBuf[0] === null) {
          e.progress += dt;
          if (e.progress >= DEFS.extractor.time && e.resource) { e.outBuf[0] = e.resource; e.progress = 0; }
        }
        pushOutputs(f, e);
        break;
      case 'cutter': case 'rotator': case 'stacker': case 'painter':
        stepMachine(e, dt);
        pushOutputs(f, e);
        break;
    }
  }
}

function stepBelt(f: Factory, e: Entity, dt: number) {
  const v = BELT_SPEED * dt;
  const its = e.items;
  for (let k = 0; k < its.length; k++) {
    const it = its[k];
    const limit = k === 0 ? Infinity : its[k - 1].p - SPACING;
    it.p = Math.min(it.p + v, limit);
    if (k === 0 && it.p >= 1) {
      if (offer(f, e.x + DX[e.rot], e.y + DY[e.rot], opp(e.rot), it.item)) { its.shift(); k--; }
      else it.p = 1;
    }
  }
}

function stepMachine(e: Entity, dt: number) {
  const def = DEFS[e.type as Exclude<BType, 'hub'>];
  if (!e.pending) {
    if (e.inBuf.some((b) => b === null)) return;
    e.pending = process(e.type, e.inBuf as Item[]);
    e.inBuf.fill(null);
    e.progress = 0;
  }
  e.progress = Math.min(def.time, e.progress + dt);
  if (e.progress >= def.time && e.outBuf.every((b) => b === null)) {
    e.pending.forEach((it, k) => { e.outBuf[k] = it; });
    e.pending = null;
  }
}

function process(type: BType, inp: Item[]): (Item | null)[] {
  switch (type) {
    case 'cutter': {
      const [w, ea] = cutHalf(parseShape(inp[0]));
      return [w ? shapeKey(w) : null, ea ? shapeKey(ea) : null];
    }
    case 'rotator': return [shapeKey(rotateCW(parseShape(inp[0])))];
    case 'stacker': return [shapeKey(stack(parseShape(inp[0]), parseShape(inp[1])))];
    case 'painter': return [shapeKey(paint(parseShape(inp[0]), inp[1].slice(1) as Color))];
  }
  return [];
}

// ---------- save ----------
export interface SaveData { v: 1; seed: number; level: number; delivered: number; total: number; unlocked: BType[]; ents: [BType, number, number, number][] }

export function toSave(f: Factory): SaveData {
  const ents: [BType, number, number, number][] = [];
  for (const e of f.entities.values()) if (e.type !== 'hub') ents.push([e.type, e.x, e.y, e.rot]);
  return { v: 1, seed: f.seed, level: f.level, delivered: f.delivered, total: f.totalDelivered, unlocked: [...f.unlocked], ents };
}

export function fromSave(d: SaveData): Factory {
  const f = newFactory(d.seed);
  f.level = d.level; f.goal = goalFor(f); f.delivered = d.delivered; f.totalDelivered = d.total;
  f.unlocked = new Set(d.unlocked);
  for (const [t, x, y, r] of d.ents) place(f, t, x, y, r);
  return f;
}
