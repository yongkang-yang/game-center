import { amenityClear } from './manor-amenities.js';
import { secondaryCottageBlocks } from './secondary-cottage.js';
import { LANDSCAPE, type LandscapeItem, type LandscapeKind } from './landscape.js';
import { HOME, type IslandId } from './islands.js';
import type { Stock } from './materials.js';

/**
 * Scenery that was tidied away comes back by itself, always the same piece in the same spot (nothing new is
 * invented), a little smaller than the original at first, then growing back towards its original size (never
 * beyond it). Only a handful are back at any time, so the garden never turns into a jungle.
 *
 * Everything here is derived from time and the stored "last cleared" moments, so the server and every client
 * agree without a background job: `g.regrow[id]` is when a piece that had grown back was last cleared again;
 * before that, its first clearing (or this feature's release, for gardens that tidied up long ago).
 */
export const REGROW_EPOCH = Date.UTC(2026, 9, 16);
const DAY = 24 * 3600 * 1000;
/** Days before a cleared piece shows again (stretched up to ×2 per piece) and days to grow back to full size. */
const TIMING: Record<LandscapeKind, { delay: number; grow: number }> = {
  grass: { delay: 1, grow: 2 }, flower: { delay: 1, grow: 2 }, mushroom: { delay: 1, grow: 1 },
  shrub: { delay: 2, grow: 3 }, stone: { delay: 3, grow: 4 }, tree: { delay: 4, grow: 10 },
};
/** At most this many pieces are back at once (lawn patches counted on their own). */
export const REGROW_MAX = 24, REGROW_MAX_GRASS = 10;

export interface RegrowState {
  expansion?: { built: readonly { project: string }[] };
  pet?: { bed?: { x: number; z: number; island?: IslandId } | null } | null;
  createdAt: number;
  cleared: readonly string[];
  landscapeEvents?: readonly { itemId: string; at: number }[];
  regrow?: Readonly<Record<string, number>>;
  decor?: readonly { island?: IslandId; x: number; z: number }[];
  trees?: readonly { island?: IslandId; x: number; z: number }[];
}

const hash = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
/** Something the players put down (a decoration, their own tree) keeps the spot: nothing grows back under it. */
function covered(g: RegrowState, item: LandscapeItem) {
  if(item.island === HOME && secondaryCottageBlocks(g,item.x,item.z,item.radius))return true;
  const near = (o: { island?: IslandId; x: number; z: number }, r: number) => (o.island ?? HOME) === item.island && Math.hypot(o.x - item.lx, o.z - item.lz) < r;
  if(item.island===HOME && !amenityClear(g,item.x,item.z,item.radius))return true;
  return (g.decor ?? []).some((d) => near(d, item.radius + 0.3)) || (g.trees ?? []).some((t) => near(t, item.radius + 0.5));
}

/** Pieces that are back right now → their size relative to the original (0.3..1, in steps of 0.05). */
export function regrown(g: RegrowState, now: number): Map<string, number> {
  const out = new Map<string, number>();
  if (!g.cleared.length) return out;
  const cleared = new Set(g.cleared), firstAt = new Map((g.landscapeEvents ?? []).map((e) => [e.itemId, e.at]));
  const due: { item: LandscapeItem; at: number; scale: number }[] = [];
  for (const item of LANDSCAPE) {
    if (!cleared.has(item.id)) continue;
    const since = g.regrow?.[item.id] ?? Math.max(firstAt.get(item.id) ?? g.createdAt, REGROW_EPOCH);
    const { delay, grow } = TIMING[item.kind];
    const at = since + delay * DAY * (1 + hash(item.seed, since / 60000));
    if (at > now || covered(g, item)) continue;
    const variant = 0.6 + 0.4 * hash(item.seed + 1, since / 60000); // how big this one will get: 60–100% of the original
    const growth = 0.5 + 0.5 * Math.min(1, (now - at) / (grow * DAY));
    due.push({ item, at, scale: Math.max(0.3, Math.round(variant * growth * 20) / 20) });
  }
  due.sort((a, b) => a.at - b.at || (a.item.id < b.item.id ? -1 : 1));
  let lawn = 0, rest = 0;
  for (const d of due) {
    if (d.item.kind === 'grass' ? lawn++ >= REGROW_MAX_GRASS : rest++ >= REGROW_MAX) continue;
    out.set(d.item.id, d.scale);
  }
  return out;
}

/** What tidying a piece that grew back gives: a few petals, and wood or stone from the bigger ones. */
export function regrowReward(item: Pick<LandscapeItem, 'kind' | 'size' | 'reward'>, scale: number): { petals: number; materials: Stock } {
  const size = item.size * scale, petals = Math.max(1, Math.round(item.reward * 0.5 * scale));
  if (item.kind === 'tree') return { petals, materials: { wood: Math.max(1, Math.round(size * 6)) } };
  if (item.kind === 'shrub' && size >= 0.5) return { petals, materials: { wood: Math.max(1, Math.round(size)) } };
  if (item.kind === 'stone' && size >= 0.12) return { petals, materials: { stone: Math.max(1, Math.round(size * 3)) } };
  return { petals, materials: {} };
}

/**
 * Which tree grows back where an original tree was removed: picked afresh each time it returns, so tidying a
 * tree often changes the scenery (0 = the original kind; 1 cypress, 2 blossom, 3 golden). Derived from the same
 * "last cleared" moment as `regrown`, so every client agrees.
 */
export function treeVariants(g: RegrowState, now: number): Map<string, number> {
  const out = new Map<string, number>(), back = regrown(g, now);
  const firstAt = new Map((g.landscapeEvents ?? []).map((e) => [e.itemId, e.at]));
  for (const item of LANDSCAPE) {
    if (item.kind !== 'tree' || !back.has(item.id)) continue;
    const since = g.regrow?.[item.id] ?? Math.max(firstAt.get(item.id) ?? g.createdAt, REGROW_EPOCH);
    out.set(item.id, Math.floor(hash(item.seed + 7, since / 60000) * 4)); // sometimes the same kind again
  }
  return out;
}
