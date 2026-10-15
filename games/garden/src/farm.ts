// The farm island's animals (BD-201): hens (from the first farm project), pigs (pig pen) and a cow (barn).
// Shared by the browser and the API. Gentle like the rest of the garden: animals never get ill or leave;
// a hungry or bored animal just gives less and looks sleepy. Anyone can do any chore, alone.
//
// Eggs and manure appear once a (garden-local) day in `settleFarm`, deterministically, so both of you and the
// server see the same eggs in the same grass.
import type { Garden } from './sim.js';
import { GardenError, dayOf, HOUR } from './sim.js';
import { FARM, ISLAND_DESIGN } from './islands.js';
import { have, store, take, type MaterialId } from './materials.js';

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
  { id: 'coop', level: 1, x: 1.55, z: -1.75, hx: 0.62, hz: 0.5 },
  { id: 'pen', level: 2, x: 1.45, z: 1.55, hx: 0.95, hz: 0.8 },
  { id: 'barn', level: 3, x: -0.95, z: -2.0, hx: 0.85, hz: 0.65 },
];
export const MAX_MANURE = 6;
const MOOD_DAYS = 3;          // a happy animal slowly settles back to content over three days
const MILK_SELL = 3, EGG_SELL = 2, FERT_SELL = 1;
export const SELL_PRICE: Partial<Record<MaterialId, number>> = { milk: MILK_SELL, egg: EGG_SELL, fertilizer: FERT_SELL };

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
const EGG_SPOTS = [[-2.1, -0.6], [-1.6, 1.9], [-0.2, 2.5], [0.4, -0.6], [2.6, -0.4], [0.2, 1.0], [-2.5, 0.9], [2.4, -2.6], [-0.3, -2.9], [1.0, 2.7]] as const;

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
/** Sell a little produce for petals. */
export function sell(g: Garden, what: MaterialId, n: number) {
  const price = SELL_PRICE[what];
  if (!price) throw new GardenError('这个不收');
  if (!Number.isInteger(n) || n <= 0) throw new GardenError('要卖多少？');
  const k = Math.min(n, have(g.warehouse, what));
  if (!k) throw new GardenError('仓库里没有了');
  take(g.warehouse, what, k);
  g.petals += k * price;
  return k * price;
}
/** World position of a farm-local point (for the scene). */
export const farmWorld = (x: number, z: number) => { const at = ISLAND_DESIGN[FARM].at; return { x: at.x + x, y: at.y, z: at.z + z }; };
