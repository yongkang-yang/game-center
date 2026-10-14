// Pure-data factory simulation: grid, resources, entities, belts, machines, hub, upgrades.
import {
  parseShape, shapeKey, cutHalf, cutQuad, rotateCW, rotateCCW, rotate180, stack, paint, mixColors, Color,
} from './shape';

export const MAP = 160;
/** Map size before the P2 enlargement. Old saves are shifted by (MAP - LEGACY_MAP) / 2 so they keep their place relative to the hub. */
export const LEGACY_MAP = 96;
const LEGACY_SHIFT = (MAP - LEGACY_MAP) / 2;
export const HUB_SIZE = 4;
export const HUB_X = MAP / 2 - 2, HUB_Y = MAP / 2 - 2;

// Directions: 0 N, 1 E, 2 S, 3 W
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const opp = (d: number) => (d + 2) & 3;

/** An item is a shape key ("CuCuCuCu") or a colour ("#r"). */
export type Item = string;
export const isColor = (it: Item) => it[0] === '#';

export type BType =
  | 'belt' | 'extractor' | 'cutter' | 'cutterQuad' | 'rotator' | 'rotatorCCW' | 'rotator180'
  | 'stacker' | 'painter' | 'painterDouble' | 'mixer' | 'balancer' | 'tunnelIn' | 'tunnelOut' | 'trash' | 'hub';
export type Building = Exclude<BType, 'hub'>;
type Side = 'front' | 'back' | 'left' | 'right';
// `label` is drawn on the machine next to the port: "half:W|E" and "quad:0-3" are icons, anything else is text.
export interface PortDef { cell: number; side: Side; kind?: 'shape' | 'color'; label?: string }
export type SpeedClass = 'belt' | 'extract' | 'process' | 'paint';
interface BDef { w: number; inputs: PortDef[]; outputs: PortDef[]; time: number; speed?: SpeedClass; name: string; desc: string }

export const DEFS: Record<Building, BDef> = {
  belt: { w: 1, inputs: [], outputs: [{ cell: 0, side: 'front' }], time: 0, name: '传送带', desc: '拖动铺设，方向跟随拖动。侧面可以汇入。' },
  extractor: { w: 1, inputs: [], outputs: [{ cell: 0, side: 'front' }], time: 0.8, speed: 'extract', name: '采集器', desc: '放在矿上，从箭头方向送出形状或颜料。' },
  cutter: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front', label: 'half:W' }, { cell: 1, side: 'front', label: 'half:E' }], time: 0.7, speed: 'process', name: '切割机', desc: '把任何形状竖着切成左右两半。出口旁的小方块里黄色的是哪一半，这个口就送出那一半。两个出口都要接上，任一个堵住就停工。' },
  cutterQuad: { w: 4, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [0, 1, 2, 3].map((k) => ({ cell: k, side: 'front' as Side, label: `quad:${[3, 0, 1, 2][k]}` })), time: 1.0, speed: 'process', name: '四分切割机', desc: '把形状切成四个角，每个出口旁的小方块里黄色的是哪一角，这个口就送出那一角。用不到的角接垃圾桶。' },
  rotator: { w: 1, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front' }], time: 0.4, speed: 'process', name: '旋转器', desc: '把形状顺时针转 90°。按 T 切换成逆时针或 180°。' },
  rotatorCCW: { w: 1, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front' }], time: 0.4, speed: 'process', name: '逆时针旋转器', desc: '把形状逆时针转 90°。' },
  rotator180: { w: 1, inputs: [{ cell: 0, side: 'back', kind: 'shape' }], outputs: [{ cell: 0, side: 'front' }], time: 0.4, speed: 'process', name: '180° 旋转器', desc: '把形状转半圈。' },
  stacker: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape', label: '底' }, { cell: 1, side: 'back', kind: 'shape', label: '上' }], outputs: [{ cell: 0, side: 'front' }], time: 1.0, speed: 'process', name: '堆叠机', desc: '标“底”的入口进底层，标“上”的入口进上层。两者不重叠时拼成同一层，否则叠成两层。' },
  painter: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'shape', label: '形' }, { cell: 1, side: 'back', kind: 'color', label: '色' }], outputs: [{ cell: 0, side: 'front' }], time: 0.8, speed: 'paint', name: '上色机', desc: '标“形”的入口进形状，粉色标“色”的入口进颜料，整个形状染成该颜色。按 T 切换成双上色机。' },
  painterDouble: { w: 3, inputs: [{ cell: 0, side: 'back', kind: 'shape', label: '形' }, { cell: 1, side: 'back', kind: 'shape', label: '形' }, { cell: 2, side: 'back', kind: 'color', label: '色' }], outputs: [{ cell: 0, side: 'front' }, { cell: 1, side: 'front' }], time: 1.0, speed: 'paint', name: '双上色机', desc: '一份颜料同时给两个形状上色，各自从正前方送出。' },
  mixer: { w: 2, inputs: [{ cell: 0, side: 'back', kind: 'color', label: '色' }, { cell: 1, side: 'back', kind: 'color', label: '色' }], outputs: [{ cell: 0, side: 'front' }], time: 0.8, speed: 'paint', name: '混色机', desc: '两种颜料混成一种：红+绿=黄，红+蓝=紫，绿+蓝=青，三原色凑齐就是白。' },
  balancer: { w: 2, inputs: [{ cell: 0, side: 'back' }, { cell: 1, side: 'back' }], outputs: [{ cell: 0, side: 'front' }, { cell: 1, side: 'front' }], time: 0, name: '分流器', desc: '进来的东西轮流分到两个出口。一条线进、两条线出就是分流；两条线进、只接一个出口就是合流。' },
  tunnelIn: { w: 1, inputs: [{ cell: 0, side: 'back' }], outputs: [], time: 0, name: '隧道', desc: '先放入口，再沿箭头方向往前 1–5 格放出口（第二次放下会自动变成出口），东西从地下穿过去，可以从别的产线下面经过。入口只从箭头后方进货，放在传送带上会自动顺着传送带的方向。只有入口没有出口时会显示红色感叹号。' },
  tunnelOut: { w: 1, inputs: [], outputs: [{ cell: 0, side: 'front' }], time: 0, name: '隧道出口', desc: '隧道的出口，东西从这里冒出来。' },
  trash: { w: 1, inputs: [], outputs: [], time: 0, name: '垃圾桶', desc: '四面都能接收，销毁一切物品。' },
};

export const BELT_SPEED = 2.2;   // tiles per second at upgrade tier 0
export const SPACING = 0.5;      // min distance between items on a belt (tiles)
export const TUNNEL_RANGE = 5;   // max cells from entrance to exit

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
  items: BeltItem[];      // belts; tunnel entrances use it as the underground queue (p = seconds travelled)
  resource: Item | null;  // extractors only
  toggle: number;         // balancers: next output
}

export interface Level { goal: string; amount: number; unlock: Building[]; hint: string }

export const LEVELS: Level[] = [
  { goal: 'CuCuCuCu', amount: 30, unlock: ['cutter', 'trash'], hint: '把采集器放在灰色圆形矿上，用传送带接到中间的枢纽。' },
  { goal: 'CuCu----', amount: 40, unlock: ['rotator'], hint: '用切割机把圆切开。小方块右半边是黄色的那个出口接枢纽，另一个出口接垃圾桶。' },
  { goal: 'Cu----Cu', amount: 60, unlock: ['painter'], hint: '上半圆：把左半边顺时针转一次就是上半边。' },
  { goal: 'CrCrCrCr', amount: 80, unlock: ['stacker'], hint: '上色机：“形”入口接圆，“色”入口接红色颜料（红色矿在枢纽下方）。' },
  { goal: 'CuCuRuRu', amount: 100, unlock: ['balancer'], hint: '右半边是圆、左半边是方：分别切出来，再用堆叠机拼起来。' },
  { goal: 'RbRbRbRb:CrCrCrCr', amount: 120, unlock: ['tunnelIn', 'tunnelOut'], hint: '底层蓝色方块，上层红色圆：先分别上色，再堆叠（蓝方块进“底”，红圆进“上”）。' },
  { goal: 'SgSgSgSg', amount: 150, unlock: ['mixer'], hint: '绿色的星。星形矿离枢纽远一些，绿色颜料在左下方。产线交叉时用隧道。' },
  { goal: 'CyCyCyCy', amount: 180, unlock: ['rotatorCCW', 'rotator180'], hint: '黄色＝红＋绿。混色机两个入口各接一种颜料。' },
  { goal: 'RpRp----:CcCcCcCc', amount: 200, unlock: ['cutterQuad'], hint: '底层：紫色右半方块（红＋蓝）；上层：青色圆（绿＋蓝）。' },
  { goal: 'Cu--Cu--', amount: 220, unlock: ['painterDouble'], hint: '右上角和左下角各一个四分之一圆：用四分切割机切出这两角，再堆叠拼起来。' },
  { goal: 'CwRwCwRw', amount: 250, unlock: [], hint: '白色＝三原色。圆和方各切出对角的两块，交替拼成一圈。' },
  { goal: 'SrSgSbSy', amount: 300, unlock: [], hint: '四个角颜色各不相同的星：四分切割后分别上色，再一块块拼回去。' },
  { goal: 'WbWbWbWb:CyCy----', amount: 320, unlock: [], hint: '风车矿在地图外围。底层蓝风车，上层黄色右半圆。' },
  { goal: 'CuCuCuCu:RrRrRrRr:SbSbSbSb', amount: 350, unlock: [], hint: '三层：先叠出两层，再把第三层叠上去。' },
  { goal: 'Rw--Rw--:CpCpCpCp', amount: 400, unlock: [], hint: '底层是两个对角的白方块，上层是紫色圆。' },
  { goal: 'WyWyWyWy:SpSp----:CwCw----', amount: 500, unlock: [], hint: '最后一关：三层，各层颜色和形状都不同。完成后进入自由模式。' },
];

export const START_UNLOCKED: Building[] = ['belt', 'extractor'];

// ---------- upgrades ----------
export const UPGRADE_INFO: Record<SpeedClass, { name: string; desc: string; costs: string[] }> = {
  belt: { name: '传送带', desc: '传送带、分流器和隧道更快', costs: ['CuCuCuCu', 'CuCu----', 'CrCrCrCr', 'RbRbRbRb:CrCrCrCr', 'CyCyCyCy', 'Cu--Cu--', 'SrSgSbSy', 'CuCuCuCu:RrRrRrRr:SbSbSbSb'] },
  extract: { name: '采集', desc: '采集器出货更快', costs: ['RuRuRuRu', 'Cu----Cu', 'CuCuRuRu', 'SgSgSgSg', 'RpRp----:CcCcCcCc', 'CwRwCwRw', 'WbWbWbWb:CyCy----', 'Rw--Rw--:CpCpCpCp'] },
  process: { name: '加工', desc: '切割、旋转、堆叠更快', costs: ['CuCu----', 'CrCrCrCr', 'CuCuRuRu', 'SgSgSgSg', 'CyCyCyCy', 'Cu--Cu--', 'SrSgSbSy', 'WyWyWyWy:SpSp----:CwCw----'] },
  paint: { name: '上色', desc: '上色和混色更快', costs: ['CrCrCrCr', 'RbRbRbRb:CrCrCrCr', 'SgSgSgSg', 'CyCyCyCy', 'RpRp----:CcCcCcCc', 'CwRwCwRw', 'WbWbWbWb:CyCy----', 'Rw--Rw--:CpCpCpCp'] },
};
export const UPGRADE_CLASSES: SpeedClass[] = ['belt', 'extract', 'process', 'paint'];
export const MAX_TIER = 8;
export const speedMult = (tier: number) => 1 + 0.4 * tier;
export function upgradeCost(cls: SpeedClass, tier: number): { shape: string; amount: number } | null {
  if (tier >= MAX_TIER) return null;
  return { shape: UPGRADE_INFO[cls].costs[tier], amount: Math.round((40 * Math.pow(1.6, tier)) / 10) * 10 };
}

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
  unlocked: Set<Building>;
  stock: Map<string, number>;          // everything delivered to the hub, spendable on upgrades
  upg: Record<SpeedClass, number>;     // upgrade tiers
  rate: number[];                      // items delivered to the hub per second, last 60 s
  rateClock: number; rateSeen: number;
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
  // `rand` reproduces the original 96x96 map exactly: it is only consumed for cells inside the old bounds,
  // in the same order as before. Everything outside the old area uses `rand2`, so enlarging the map
  // never moves an existing ore patch.
  const rand = mulberry32(seed);
  const rand2 = mulberry32(seed ^ 0x9e3779b9);
  const inLegacy = (x: number, y: number) => {
    const lx = x - LEGACY_SHIFT, ly = y - LEGACY_SHIFT;
    return lx >= 0 && ly >= 0 && lx < LEGACY_MAP && ly < LEGACY_MAP;
  };
  const blob = (cx: number, cy: number, r: number, item: Item, rng = rand) => {
    const outerOnly = rng === rand2; // the outer ring never touches the legacy area
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        if (!inMap(x, y) || (outerOnly && inLegacy(x, y))) continue;
        if (x >= HUB_X - 2 && x < HUB_X + HUB_SIZE + 2 && y >= HUB_Y - 2 && y < HUB_Y + HUB_SIZE + 2) continue;
        const noise = rng === rand && !inLegacy(x, y) ? rand2() : rng();
        if (Math.hypot(x - cx, y - cy) + (noise - 0.5) * 1.3 < r) res[cellIdx(x, y)] = item;
      }
  };
  const C = MAP / 2;
  const around = (dist: number, rng = rand) => {
    const a = rng() * Math.PI * 2;
    return [C + Math.cos(a) * dist, C + Math.sin(a) * dist];
  };
  // Guaranteed starter patches in fixed directions so the first levels are easy to read.
  blob(C - 12, C - 1, 2.6, 'CuCuCuCu');
  blob(C + 12, C + 1, 2.6, 'RuRuRuRu');
  blob(C + 1, C + 12, 2.2, '#r');
  blob(C - 1, C - 12, 2.2, '#b');
  blob(C - 11, C + 11, 2.0, '#g');
  blob(C + 11, C - 11, 2.2, 'CuCuCuCu');
  blob(C + 18, C + 14, 2.0, 'SuSuSuSu');
  // Scattered patches further out
  const pool: Item[] = ['CuCuCuCu', 'RuRuRuRu', 'SuSuSuSu', 'WuWuWuWu', '#r', '#g', '#b', 'CuCuCuCu', 'RuRuRuRu', 'SuSuSuSu', 'WuWuWuWu', '#g'];
  for (let k = 0; k < 40; k++) {
    const [x, y] = around(20 + rand() * 26);
    blob(x, y, 1.6 + rand() * 2.2, pool[k % pool.length]);
  }
  // Outer ring added with the larger map: bigger, richer patches that reward long belts.
  for (let k = 0; k < 44; k++) {
    const [x, y] = around(50 + rand2() * 26, rand2);
    blob(x, y, 2.4 + rand2() * 2.4, pool[(k * 5) % pool.length], rand2);
  }
  return res;
}

export function newFactory(seed = Math.floor(Math.random() * 1e9)): Factory {
  const f: Factory = {
    seed, resources: generateResources(seed),
    grid: new Int32Array(MAP * MAP).fill(-1), gridCell: new Uint8Array(MAP * MAP),
    entities: new Map(), nextId: 1, hubId: 0,
    level: 0, goal: LEVELS[0], delivered: 0, totalDelivered: 0,
    unlocked: new Set(START_UNLOCKED),
    stock: new Map(), upg: { belt: 0, extract: 0, process: 0, paint: 0 },
    rate: [], rateClock: 0, rateSeen: 0, events: { delivered: 0 },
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
    pending: null, progress: 0, items: [], toggle: 0,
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

/** The tunnel tool places an entrance, or an exit when an unpaired entrance facing the same way is within range behind. */
export function tunnelKind(f: Factory, x: number, y: number, rot: number): 'tunnelIn' | 'tunnelOut' {
  const b = opp(rot);
  for (let d = 1; d <= TUNNEL_RANGE; d++) {
    const e = entityAt(f, x + DX[b] * d, y + DY[b] * d);
    if (!e || e.rot !== rot) continue;
    if (e.type === 'tunnelOut') return 'tunnelIn';
    if (e.type === 'tunnelIn') return tunnelExit(f, e) ? 'tunnelIn' : 'tunnelOut';
  }
  return 'tunnelIn';
}

/** The exit paired with a tunnel entrance, or null. */
export function tunnelExit(f: Factory, e: Entity): { exit: Entity; dist: number } | null {
  for (let d = 1; d <= TUNNEL_RANGE; d++) {
    const t = entityAt(f, e.x + DX[e.rot] * d, e.y + DY[e.rot] * d);
    if (!t || t.rot !== e.rot) continue;
    if (t.type === 'tunnelOut') return { exit: t, dist: d };
    if (t.type === 'tunnelIn') return null;
  }
  return null;
}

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
    case 'extractor': case 'tunnelOut':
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
  const def = DEFS[e.type as Building];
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
  f.stock.set(item, (f.stock.get(item) ?? 0) + 1);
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
  return { goal: freeplayShape(f.seed + round * 7919, round), amount: 300 + round * 50, unlock: [], hint: '自由模式：随机目标，产线越搭越大吧。' };
}

export function freeplayShape(seed: number, round = 0): string {
  const rand = mulberry32(seed);
  const types = ['C', 'R', 'S', 'W'];
  const colors = ['u', 'r', 'g', 'b', 'y', 'p', 'c', 'w'];
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
  const layers = 1 + Math.floor(rand() * Math.min(4, 2 + round / 4));
  const out: string[] = [];
  for (let l = 0; l < layers; l++) {
    const style = rand();
    let q: string[];
    if (style < 0.3) { const a = pick(types) + pick(colors); q = [a, a, a, a]; }
    else if (style < 0.65) {
      const a = pick(types) + pick(colors), b = pick(types) + pick(colors);
      q = rand() < 0.5 ? [a, a, b, b] : [a, b, b, a];
    } else q = [0, 1, 2, 3].map((): string => (rand() < 0.15 ? '--' : pick(types) + pick(colors)));
    if (!q.some((s) => s !== '--')) q[0] = pick(types) + pick(colors);
    out.push(q.join(''));
  }
  return out.join(':');
}

// ---------- simulation step ----------
export const beltSpeed = (f: Factory) => BELT_SPEED * speedMult(f.upg.belt);
const machineTime = (f: Factory, def: BDef) => def.time / speedMult(def.speed ? f.upg[def.speed] : 0);

export function step(f: Factory, dt: number) {
  for (const e of f.entities.values()) {
    switch (e.type) {
      case 'belt': stepBelt(f, e, dt); break;
      case 'extractor':
        if (e.outBuf[0] === null) {
          e.progress += dt;
          if (e.progress >= machineTime(f, DEFS.extractor) && e.resource) { e.outBuf[0] = e.resource; e.progress = 0; }
        }
        pushOutputs(f, e);
        break;
      case 'balancer': stepBalancer(e); pushOutputs(f, e); break;
      case 'tunnelIn': stepTunnel(f, e, dt); break;
      case 'tunnelOut': pushOutputs(f, e); break;
      case 'hub': case 'trash': break;
      default:
        stepMachine(f, e, dt);
        pushOutputs(f, e);
    }
  }
  // goal delivery rate, sampled once per second
  f.rateClock += dt;
  if (f.rateClock >= 1) {
    f.rateClock -= 1;
    f.rate.push(f.totalDelivered - f.rateSeen);
    f.rateSeen = f.totalDelivered;
    if (f.rate.length > 60) f.rate.shift();
  }
}

function stepBelt(f: Factory, e: Entity, dt: number) {
  const v = beltSpeed(f) * dt;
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

function stepBalancer(e: Entity) {
  for (let k = 0; k < 2; k++) {
    const it = e.inBuf[k];
    if (it === null) continue;
    const a = e.toggle, b = 1 - e.toggle;
    if (e.outBuf[a] === null) { e.outBuf[a] = it; e.inBuf[k] = null; e.toggle = b; }
    else if (e.outBuf[b] === null) { e.outBuf[b] = it; e.inBuf[k] = null; }
  }
}

function stepTunnel(f: Factory, e: Entity, dt: number) {
  const pair = tunnelExit(f, e);
  const travel = pair ? pair.dist / beltSpeed(f) : Infinity;
  const cap = TUNNEL_RANGE * 2;
  if (e.inBuf[0] !== null && e.items.length < cap) { e.items.push({ item: e.inBuf[0], p: 0, from: opp(e.rot) }); e.inBuf[0] = null; }
  for (const it of e.items) it.p += dt;
  if (pair && e.items.length && e.items[0].p >= travel && pair.exit.outBuf[0] === null) {
    pair.exit.outBuf[0] = e.items.shift()!.item;
  }
}

function stepMachine(f: Factory, e: Entity, dt: number) {
  const def = DEFS[e.type as Building];
  if (!e.pending) {
    if (e.inBuf.some((b) => b === null)) return;
    e.pending = process(e.type, e.inBuf as Item[]);
    e.inBuf.fill(null);
    e.progress = 0;
  }
  const time = machineTime(f, def);
  e.progress = Math.min(time, e.progress + dt);
  if (e.progress >= time && e.outBuf.every((b) => b === null)) {
    e.pending.forEach((it, k) => { e.outBuf[k] = it; });
    e.pending = null;
  }
}

/** Fraction done for a busy machine, for drawing a progress bar. */
export function machineProgress(f: Factory, e: Entity) {
  if (!e.pending) return 0;
  return Math.min(1, e.progress / machineTime(f, DEFS[e.type as Building]));
}

const key = (s: ReturnType<typeof parseShape> | null) => (s ? shapeKey(s) : null);

function process(type: BType, inp: Item[]): (Item | null)[] {
  switch (type) {
    case 'cutter': { const [w, ea] = cutHalf(parseShape(inp[0])); return [key(w), key(ea)]; }
    case 'cutterQuad': { const q = cutQuad(parseShape(inp[0])); return [q[3], q[0], q[1], q[2]].map(key); }
    case 'rotator': return [shapeKey(rotateCW(parseShape(inp[0])))];
    case 'rotatorCCW': return [shapeKey(rotateCCW(parseShape(inp[0])))];
    case 'rotator180': return [shapeKey(rotate180(parseShape(inp[0])))];
    case 'stacker': return [shapeKey(stack(parseShape(inp[0]), parseShape(inp[1])))];
    case 'painter': return [shapeKey(paint(parseShape(inp[0]), inp[1].slice(1) as Color))];
    case 'painterDouble': {
      const c = inp[2].slice(1) as Color;
      return [shapeKey(paint(parseShape(inp[0]), c)), shapeKey(paint(parseShape(inp[1]), c))];
    }
    case 'mixer': return ['#' + mixColors(inp[0].slice(1) as Color, inp[1].slice(1) as Color)];
  }
  return [];
}

// ---------- upgrades ----------
export function canUpgrade(f: Factory, cls: SpeedClass) {
  const c = upgradeCost(cls, f.upg[cls]);
  return !!c && (f.stock.get(c.shape) ?? 0) >= c.amount;
}

export function buyUpgrade(f: Factory, cls: SpeedClass): boolean {
  const c = upgradeCost(cls, f.upg[cls]);
  if (!c || (f.stock.get(c.shape) ?? 0) < c.amount) return false;
  f.stock.set(c.shape, (f.stock.get(c.shape) ?? 0) - c.amount);
  f.upg[cls]++;
  return true;
}

// ---------- blueprints (copy / paste) ----------
export type BlueprintPart = [Building, number, number, number]; // type, dx, dy, rot (relative to the blueprint origin)

/** Buildings whose anchor lies inside the rectangle, relative to its top-left corner. */
export function copyArea(f: Factory, x0: number, y0: number, x1: number, y1: number): BlueprintPart[] {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
  const out: BlueprintPart[] = [];
  for (const e of f.entities.values()) {
    if (e.type === 'hub') continue;
    if (e.x >= ax && e.x <= bx && e.y >= ay && e.y <= by) out.push([e.type, e.x - ax, e.y - ay, e.rot]);
  }
  return out;
}

/** Rotates a blueprint 90° clockwise around its origin. */
export function rotateBlueprint(bp: BlueprintPart[]): BlueprintPart[] {
  return bp.map(([t, dx, dy, r]) => [t, -dy || 0, dx, (r + 1) & 3]);
}

// ---------- save ----------
export interface SaveData {
  v: 1; seed: number; level: number; delivered: number; total: number; unlocked: Building[];
  ents: [Building, number, number, number][];
  stock?: [string, number][]; upg?: Record<SpeedClass, number>;
  map?: number; // map size the save was made on (missing = 96)
}

export function toSave(f: Factory): SaveData {
  const ents: [Building, number, number, number][] = [];
  for (const e of f.entities.values()) if (e.type !== 'hub') ents.push([e.type, e.x, e.y, e.rot]);
  return {
    v: 1, seed: f.seed, level: f.level, delivered: f.delivered, total: f.totalDelivered, unlocked: [...f.unlocked], ents,
    stock: [...f.stock].filter(([, n]) => n > 0), upg: { ...f.upg }, map: MAP,
  };
}

export function fromSave(d: SaveData): Factory {
  const f = newFactory(d.seed);
  f.level = d.level; f.goal = goalFor(f); f.delivered = d.delivered; f.totalDelivered = d.total; f.rateSeen = d.total;
  f.unlocked = new Set(d.unlocked);
  // Saves from before a level gained new unlocks still get them.
  for (let i = 0; i < Math.min(f.level, LEVELS.length); i++) LEVELS[i].unlock.forEach((u) => f.unlocked.add(u));
  if (d.stock) f.stock = new Map(d.stock);
  if (d.upg) f.upg = { ...f.upg, ...d.upg };
  const shift = (MAP - (d.map ?? LEGACY_MAP)) / 2;
  for (const [t, x, y, r] of d.ents) place(f, t, x + shift, y + shift, r);
  return f;
}
