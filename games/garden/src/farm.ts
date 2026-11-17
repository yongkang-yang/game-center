// The farm island's animals (BD-201): hens (from the first farm project), pigs (pig pen) and a cow (barn).
// Shared by the browser and the API. Gentle like the rest of the garden: animals never get ill or leave;
// a hungry or bored animal just gives less and looks sleepy. Anyone can do any chore, alone.
//
// Eggs and manure appear once a (garden-local) day in `settleFarm`, deterministically, so both of you and the
// server see the same eggs in the same grass.
import type { Garden } from './sim.js';
import { GardenError, dayOf, HOUR } from './sim.js';
import { FARM, ISLAND_DESIGN, farmOutline } from './islands.js';
import { have, store, take, freeSP, type MaterialId } from './materials.js';
import { SELL_PRICE } from './market.js';
export { SELL_PRICE };

export type AnimalKind = 'hen' | 'pig' | 'cow';
export interface Animal { id: string; kind: AnimalKind; name: string; fedAt: number; mood: number; moodAt: number }
export interface Egg { id: string; x: number; z: number; day: number } // x/z local to the farm island
export interface MilkCup { by: string; at: number; day: number }
export interface Farm {
  animals: Animal[];
  /** The last garden-local day whose eggs and manure have been handed out. */
  day: number;
  eggs: Egg[];
  /** Manure piles in the pig pen (cleaning it up gives fertilizer). */
  manure: number;
  milkedDay: number;
  /** The night the hens were last brought into the coop. */
  herdedDay: number;
  /** A glass of fresh milk left for the other one (the evening ritual). */
  cup: MilkCup | null;
}
export const emptyFarm = (): Farm => ({ animals: [], day: 0, eggs: [], manure: 0, milkedDay: -1, herdedDay: -1, cup: null });

export const ANIMALS: Record<AnimalKind, { name: string; names: string[]; level: number; count: number; full: number }> = {
  hen: { name: '母鸡', names: ['小米', '芝麻', '团团'], level: 1, count: 3, full: 24 },
  pig: { name: '小猪', names: ['噜噜', '胖胖'], level: 2, count: 2, full: 24 },
  cow: { name: '奶牛', names: ['奶糖'], level: 3, count: 1, full: 24 },
};
/** Where the farm's buildings stand (island-local, axis-aligned): the dog walks around them. */
export const FARM_BUILDINGS: { id: 'coop' | 'pen' | 'barn'; level: number; x: number; z: number; hx: number; hz: number }[] = [
  // footprints of the models in models/farm/ (coop.glb, pigsty.glb, barn.glb), fronts facing +Z
  { id: 'coop', level: 1, x: 2.35, z: -2.0, hx: 1.2, hz: 1.2 },
  { id: 'pen', level: 2, x: 1.5, z: 1.5, hx: 1.45, hz: 1.44 },
  { id: 'barn', level: 3, x: -1.2, z: -2.2, hx: 1.7, hz: 0.9 },
];
/**
 * A little creek winding across the farm (island-local), cows on the west bank, hens on the east. It runs between
 * the barn and the coop, past the pen and off both edges of the island; the path crosses it on a plank bridge.
 */
const CREEK_KNOTS: readonly [number, number][] = [[0.9, -4.9], [0.92, -3.3], [0.9, -1.75], [0.4, -0.95], [-0.55, -0.4], [-0.7, 0.7], [-0.3, 1.9], [-0.6, 3.1], [-0.45, 4.9]];
export const CREEK_HALF = 0.2;
export const FOOTBRIDGE = { x: -0.66, z: 0.3 };
/** The creek's centre line (Catmull-Rom through the knots), cut where it leaves the island. */
export const CREEK: readonly [number, number][] = (() => {
  const k = [CREEK_KNOTS[0], ...CREEK_KNOTS, CREEK_KNOTS[CREEK_KNOTS.length - 1]], out: [number, number][] = [];
  for (let i = 1; i < k.length - 2; i++) for (let s = 0; s < 8; s++) {
    const t = s / 8, [p0, p1, p2, p3] = [k[i - 1], k[i], k[i + 1], k[i + 2]];
    const c = (a: number, b: number, c2: number, d: number) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (-a + 3 * b - 3 * c2 + d) * t * t * t);
    const x = c(p0[0], p1[0], p2[0], p3[0]), z = c(p0[1], p1[1], p2[1], p3[1]);
    if (Math.hypot(x, z) < farmOutline(Math.atan2(z, x)) - 0.08) out.push([x, z]);
  }
  return out;
})();
const segDist = (x: number, z: number, [ax, az]: readonly number[], [bx, bz]: readonly number[]) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
};
export const creekDistance = (x: number, z: number) => CREEK.slice(1).reduce((m, b, i) => Math.min(m, segDist(x, z, CREEK[i], b)), Infinity);
/** In the water (with a little bank), except on the plank bridge. */
export const inCreek = (x: number, z: number, margin = 0.1) => creekDistance(x, z) < CREEK_HALF + margin && Math.hypot(x - FOOTBRIDGE.x, z - FOOTBRIDGE.z) > 0.45;
/**
 * Hens are free-range by day (BD-201 + player feedback: they used to stay in a small yard behind the pig pen).
 * A spot is fine to stand on when it is on the grass, off the water and clear of the buildings that exist.
 */
export function henCanStand(x: number, z: number, built: readonly ('coop' | 'pen' | 'barn')[]) {
  if (Math.hypot(x, z) > farmOutline(Math.atan2(z, x)) - 0.75) return false;
  if (inCreek(x, z, 0.12)) return false;
  if (built.includes('barn') && Math.abs(x + 2.0) < 0.75 && Math.abs(z + 0.2) < 0.45) return false; // the cow's patch
  return !FARM_BUILDINGS.some((b) => built.includes(b.id) && Math.abs(x - b.x) < b.hx + 0.15 && Math.abs(z - b.z) < b.hz + 0.15);
}
/** A straight walk stays on standable ground (so hens only cross the creek on the plank bridge). */
export function henPathClear(ax: number, az: number, bx: number, bz: number, built: readonly ('coop' | 'pen' | 'barn')[]) {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15));
  for (let i = 1; i <= n; i++) if (!henCanStand(ax + (bx - ax) * i / n, az + (bz - az) * i / n, built)) return false;
  return true;
}
/** The coop's front step (island-local), where hens gather at dusk until someone herds them in. */
export const coopDoor = () => { const c = FARM_BUILDINGS[0]; return { x: c.x, z: c.z + c.hz + 0.45 }; };
/**
 * Where a hen walks next from (x, z): anywhere reachable on the island by day; by night, if not yet herded, a
 * little cluster at the coop door. `random` is 0..1. Falls back to staying put when nothing fits.
 */
export function henNextSpot(x: number, z: number, built: readonly ('coop' | 'pen' | 'barn')[], night: boolean, random: () => number) {
  // a hen caught where a building has just gone up steps out to the nearest open grass first
  if (!henCanStand(x, z, built)) return henNearestOpen(x, z, built);
  if (night) {
    // after dark: a little cluster on the coop's front step, walked to the same way as by day
    const d = coopDoor(), tx = d.x + (random() - 0.5) * 1.0, tz = d.z + (random() - 0.5) * 0.24;
    if (!henCanStand(tx, tz, built) || henPathClear(x, z, tx, tz, built)) return { x: tx, z: tz };
    return henWaypoint(x, z, tx, tz, built) ?? { x: tx, z: tz };
  }
  for (let k = 0; k < 24; k++) {
    // mostly short strolls, now and then a longer walk across the island
    const far = random() < 0.3, a = random() * Math.PI * 2, r = far ? 1.5 + random() * 3 : 0.4 + random() * 1.2;
    const tx = (far ? 0 : x) + Math.cos(a) * r, tz = (far ? 0 : z) + Math.sin(a) * r;
    if (!henCanStand(tx, tz, built)) continue;
    if (henPathClear(x, z, tx, tz, built)) return { x: tx, z: tz };
    // a far spot round a corner (between the coop and the pen, over the plank bridge): take the first waypoint
    if (far) { const via = henWaypoint(x, z, tx, tz, built); if (via) return via; }
  }
  return { x, z };
}
/** The closest standable spot on a widening ring around (x, z). */
function henNearestOpen(x: number, z: number, built: readonly ('coop' | 'pen' | 'barn')[]) {
  for (let r = 0.2; r < 4; r += 0.2) for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    if (henCanStand(tx, tz, built)) return { x: tx, z: tz };
  }
  return coopDoor();
}
/** Gaps a hen can squeeze through: the lane between the coop and the pig pen, both ends of the plank bridge and round the cow. */
const HEN_WAYPOINTS = [{ x: 3.6, z: -0.35 }, { x: 2.0, z: -0.38 }, { x: 0.6, z: -0.38 }, { x: -0.05, z: -0.25 }, FOOTBRIDGE, { x: -1.4, z: 0.4 },
  { x: -1.1, z: -0.85 }, { x: -3.0, z: -0.9 }, { x: -3.0, z: 0.55 }];
/** First waypoint on a short chain of straight walks from (x, z) to the target, or null. */
function henWaypoint(x: number, z: number, tx: number, tz: number, built: readonly ('coop' | 'pen' | 'barn')[]) {
  const nodes = HEN_WAYPOINTS.filter((w) => henCanStand(w.x, w.z, built));
  const first = new Map<number, number>(), queue: number[] = [];
  nodes.forEach((w, i) => { if (henPathClear(x, z, w.x, w.z, built)) { first.set(i, i); queue.push(i); } });
  while (queue.length) {
    const i = queue.shift()!, w = nodes[i];
    if (henPathClear(w.x, w.z, tx, tz, built)) return nodes[first.get(i)!];
    nodes.forEach((v, j) => { if (!first.has(j) && henPathClear(w.x, w.z, v.x, v.z, built)) { first.set(j, first.get(i)!); queue.push(j); } });
  }
  return null;
}
export const MAX_MANURE = 6;
const MOOD_DAYS = 3;          // a happy animal slowly settles back to content over three days
const MILK_SELL = SELL_PRICE.milk!, EGG_SELL = SELL_PRICE.egg!, FERT_SELL = SELL_PRICE.fertilizer!;

const farmLevel = (g: Pick<Garden, 'islands'>) => g.islands.find((i) => i.id === FARM)?.level ?? 0;
export const hasFarm = (g: Pick<Garden, 'islands'>) => farmLevel(g) > 0;
export const farmHas = (g: Pick<Garden, 'islands'>, building: 'coop' | 'pen' | 'barn') => farmLevel(g) >= FARM_BUILDINGS.find((b) => b.id === building)!.level;
const hourOf = (g: Pick<Garden, 'tz'>, t: number) => ((((t + g.tz * 60_000) / HOUR) % 24) + 24) % 24;
export const farmNight = (g: Pick<Garden, 'tz'>, t: number) => { const h = hourOf(g, t); return h >= 20 || h < 6; };
/** The night a moment belongs to (the evening's day: 2am counts as the night that started the day before). */
const nightOf = (g: Garden, t: number) => dayOf(g, t) - (hourOf(g, t) < 6 ? 1 : 0);

/** 0 hungry .. 1 just fed. */
export const fullness = (a: Animal, now: number) => Math.max(0, Math.min(1, 1 - (now - a.fedAt) / (ANIMALS[a.kind].full * HOUR)));
/** 0 bored .. 1 delighted; drifts back to 0.5 (content) when nobody comes by. */
export function mood(a: Animal, now: number) {
  const drift = (now - a.moodAt) / (MOOD_DAYS * 24 * HOUR);
  return a.mood > 0.5 ? Math.max(0.5, a.mood - drift) : Math.min(0.5, a.mood + drift * 0.25);
}
const cheer = (a: Animal, now: number, by: number) => { a.mood = Math.min(1, mood(a, now) + by); a.moodAt = now; };
/** How an animal is doing, in words, for its card. */
export function animalState(a: Animal, now: number) {
  const f = fullness(a, now), m = mood(a, now);
  return { hungry: f <= 0, fullness: f, mood: m, sleepy: f <= 0 || m < 0.35, happy: f > 0 && m >= 0.75 };
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Grass spots on the farm where hens hide eggs (island-local, clear of the buildings and the bridge). */
const EGG_SPOTS = [[-2.7, -0.4], [-2.0, 2.4], [0.5, 3.4], [0.6, -0.4], [3.4, -0.6], [-1.2, 1.8], [-3.2, 1.0], [-3.0, -1.9], [0.4, -3.6], [-1.5, 3.4]] as const;

/** Makes sure the animals for each finished building are there, and hands out each new day's eggs and manure. */
export function settleFarm(g: Garden, now: number) {
  const level = farmLevel(g);
  if (!level) return;
  for (const [kind, info] of Object.entries(ANIMALS) as [AnimalKind, typeof ANIMALS.hen][]) {
    if (level < info.level) continue;
    for (let k = g.farm.animals.filter((a) => a.kind === kind).length; k < info.count; k++) {
      // they arrive a little peckish: feeding them is the first thing to do on the new farm
      g.farm.animals.push({ id: `${kind}${k}`, kind, name: info.names[k] ?? info.name, fedAt: now - info.full * HOUR * 0.5, mood: 0.6, moodAt: now });
    }
  }
  const today = dayOf(g, now);
  if (!g.farm.day) g.farm.day = today; // the farm's first day: animals just arrived, nothing laid yet
  for (let d = Math.max(g.farm.day + 1, today - 3); d <= today; d++) layDay(g, d);
  g.farm.day = Math.max(g.farm.day, today);
}
/** One morning on the farm: fed hens lay (a happy one sometimes two), pigs leave a pile each. */
function layDay(g: Garden, day: number) {
  const morning = day * 24 * HOUR - g.tz * 60_000 + 6 * HOUR;
  const r = rng((g.createdAt % 2147483647) ^ Math.imul(day, 2654435761));
  const used = new Set(g.farm.eggs.map((e) => `${e.x},${e.z}`));
  for (const hen of g.farm.animals.filter((a) => a.kind === 'hen')) {
    // a hen fed within the last day lays; a hungry one only now and then
    const fed = morning - hen.fedAt < 30 * HOUR;
    const n = fed ? (mood(hen, morning) >= 0.75 && r() < 0.5 ? 2 : 1) : r() < 0.3 ? 1 : 0;
    for (let k = 0; k < n && g.farm.eggs.length < 12; k++) {
      const free = EGG_SPOTS.filter(([x, z]) => !used.has(`${x},${z}`));
      if (!free.length) break;
      const [x, z] = free[Math.floor(r() * free.length)];
      used.add(`${x},${z}`);
      g.farm.eggs.push({ id: `egg-${day}-${hen.id}-${k}`, x, z, day });
    }
  }
  const pigs = g.farm.animals.filter((a) => a.kind === 'pig').length;
  g.farm.manure = Math.min(MAX_MANURE, g.farm.manure + pigs);
}

const need = (g: Garden, b: 'coop' | 'pen' | 'barn') => { if (!farmHas(g, b)) throw new GardenError(b === 'coop' ? '还没有农场' : b === 'pen' ? '还没有猪圈' : '还没有牛棚'); };

/** Scatter grain / fill the trough / fill the hay rack for every animal of a kind. */
export function feedAnimals(g: Garden, kind: AnimalKind, now: number) {
  need(g, kind === 'hen' ? 'coop' : kind === 'pig' ? 'pen' : 'barn');
  const list = g.farm.animals.filter((a) => a.kind === kind);
  if (list.every((a) => fullness(a, now) > 0.6)) throw new GardenError(`${ANIMALS[kind].name}还饱着呢`);
  for (const a of list) { a.fedAt = now; cheer(a, now, 0.1); }
}
/** Pet the cow / brush her / scratch a pig (a happy cow gives more milk). */
export function petAnimal(g: Garden, id: string, now: number) {
  const a = g.farm.animals.find((x) => x.id === id);
  if (!a) throw new GardenError('找不到这只动物');
  cheer(a, now, a.kind === 'cow' ? 0.25 : 0.15);
}
/** Once a day the cow can be milked: more milk when she's fed and happy. */
export function milkCow(g: Garden, now: number) {
  need(g, 'barn');
  const cow = g.farm.animals.find((a) => a.kind === 'cow')!;
  if (g.farm.milkedDay === dayOf(g, now)) throw new GardenError('今天已经挤过奶了，明天再来');
  const s = animalState(cow, now);
  const n = 1 + (s.fullness > 0 ? 1 : 0) + (s.mood >= 0.75 ? 1 : 0);
  if (freeSP(g.warehouse) < n) throw new GardenError('仓库空间不足，先用掉一些材料再挤奶');
  if (!store(g.warehouse, 'milk', n)) throw new GardenError('仓库里的牛奶放满了，先用掉一些');
  g.farm.milkedDay = dayOf(g, now);
  return n;
}
export const canMilk = (g: Garden, now: number) => farmHas(g, 'barn') && g.farm.milkedDay !== dayOf(g, now);
/** Pick up an egg found in the grass. */
export function collectEgg(g: Garden, id: string) {
  const e = g.farm.eggs.find((x) => x.id === id);
  if (!e) throw new GardenError('这个蛋已经被捡走了');
  if (!store(g.warehouse, 'egg', 1)) throw new GardenError('仓库里的鸡蛋放满了，先用掉一些');
  g.farm.eggs = g.farm.eggs.filter((x) => x !== e);
}
/** Clean the pig pen: the manure goes into the warehouse as fertilizer, and the pigs go for a happy roll in the mud. */
export function cleanPen(g: Garden, now: number) {
  need(g, 'pen');
  if (!g.farm.manure) throw new GardenError('猪圈很干净');
  const n = store(g.warehouse, 'fertilizer', g.farm.manure);
  if (!n) throw new GardenError('仓库里的肥料放满了，先用掉一些');
  g.farm.manure -= n;
  for (const p of g.farm.animals.filter((a) => a.kind === 'pig')) cheer(p, now, 0.2);
  return n;
}
/** At night, shoo the hens into the coop: they lay better the next morning. */
export function herdHens(g: Garden, now: number) {
  need(g, 'coop');
  if (!farmNight(g, now)) throw new GardenError('天黑了再赶鸡回窝');
  if (g.farm.herdedDay === nightOf(g, now)) throw new GardenError('鸡已经回窝了');
  g.farm.herdedDay = nightOf(g, now);
  for (const h of g.farm.animals.filter((a) => a.kind === 'hen')) cheer(h, now, 0.2);
}
export const hensOut = (g: Garden, now: number) => farmHas(g, 'coop') && farmNight(g, now) && g.farm.herdedDay !== nightOf(g, now);
/** The evening ritual: pour a glass of fresh milk and leave it on the porch for the other one. */
export function leaveMilk(g: Garden, who: string, now: number) {
  if (!farmNight(g, now)) throw new GardenError('晚上再倒一杯热牛奶吧');
  if (have(g.warehouse, 'milk') < 1) throw new GardenError('仓库里没有牛奶了');
  if (g.farm.cup && g.farm.cup.day === nightOf(g, now)) throw new GardenError('今晚已经留了一杯');
  take(g.warehouse, 'milk', 1);
  g.farm.cup = { by: who, at: now, day: nightOf(g, now) };
}
/** Drink the glass the other one left (it stays until it is drunk). */
export function drinkMilk(g: Garden, who: string) {
  if (!g.farm.cup || g.farm.cup.by === who) throw new GardenError('没有给你留的牛奶');
  g.farm.cup = null;
}
/** Sell surplus ordinary materials for petals. */
export function sell(g: Garden, what: MaterialId, n: number) {
  const price = SELL_PRICE[what];
  if (!price) throw new GardenError('这个不收');
  if (!Number.isSafeInteger(n) || n <= 0) throw new GardenError('要卖多少？');
  const k = Math.min(n, have(g.warehouse, what));
  if (!k) throw new GardenError('仓库里没有了');
  take(g.warehouse, what, k);
  g.petals += k * price;
  return k * price;
}
/** World position of a farm-local point (for the scene). */
export const farmWorld = (x: number, z: number) => { const at = ISLAND_DESIGN[FARM].at; return { x: at.x + x, y: at.y, z: at.z + z }; };
