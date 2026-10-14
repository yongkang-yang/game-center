// Duet Garden rules, shared by the browser and the API (so the server applies exactly the same logic).
// Time is wall-clock milliseconds; the server's clock is the one that counts.

export const HOUR = 3600_000;
export const ROWS = 4, COLS = 4, PLOTS = ROWS * COLS;
/** One watering keeps the soil wet this long; watering again stacks, up to WATER_CAP ahead. */
export const WATER_HOURS = 24;
export const WATER_CAP_HOURS = 30;

export type SpeciesId = 'tulip' | 'lavender' | 'lily' | 'hydrangea' | 'rose' | 'sunflower';
export interface Species { id: SpeciesId; name: string; hours: number; colors: string[]; blurb: string }

/** Hours of wet soil needed to bloom. With one watering a day that is 2.5 to 4 days. */
export const SPECIES: Species[] = [
  { id: 'tulip', name: '郁金香', hours: 60, colors: ['#e8475a', '#f48fb1', '#ffd54f', '#9c6ade', '#fafafa'], blurb: '最快开花，杯子一样的花' },
  { id: 'lavender', name: '薰衣草', hours: 66, colors: ['#8e7cc3', '#a58ad6', '#7a6bb8'], blurb: '一丛紫色花穗，随风摇' },
  { id: 'lily', name: '百合', hours: 72, colors: ['#fdfbf5', '#f8c8d4', '#ffd9a8'], blurb: '六瓣星形大花' },
  { id: 'hydrangea', name: '绣球', hours: 84, colors: ['#8fa8e8', '#b39ddb', '#f3a6c8', '#a7c7f2'], blurb: '圆滚滚的一团小花' },
  { id: 'rose', name: '玫瑰', hours: 96, colors: ['#c2185b', '#e53935', '#f8bbd0', '#fff3e0'], blurb: '慢，但值得等' },
  { id: 'sunflower', name: '向日葵', hours: 96, colors: ['#ffc928', '#ffb300'], blurb: '最高的花，朝着太阳' },
];
export const speciesOf = (id: string) => SPECIES.find((s) => s.id === id)!;

export interface Plant {
  species: SpeciesId;
  seed: number;          // looks: height, colour variant, petal count...
  plantedAt: number;
  plantedBy: string;
  growth: number;        // hours of wet soil accumulated up to `updatedAt`
  updatedAt: number;
  wateredUntil: number;  // soil is wet until then
  lastWateredBy?: string;
}
export interface Sign { id: string; plot: number; text: string; by: string; at: number; readBy: string[] }
export interface Member { id: string; nick: string; joinedAt: number; lastSeen: number }
export type LogKind = 'plant' | 'water' | 'clear' | 'sign' | 'join' | 'create';
export interface LogEntry { by: string; kind: LogKind; at: number; plot?: number; species?: SpeciesId }

export interface Garden {
  v: 1;
  name: string;
  createdAt: number;
  members: Member[];
  plots: (Plant | null)[];
  signs: Sign[];
  log: LogEntry[];
}

export type Action =
  | { op: 'plant'; plot: number; species: SpeciesId; seed: number }
  | { op: 'water'; plots: number[] }
  | { op: 'clear'; plot: number }
  | { op: 'sign'; plot: number; text: string; id: string }
  | { op: 'read'; ids: string[] }
  | { op: 'seen' }
  | { op: 'nick'; nick: string };

export class GardenError extends Error {}

export function newGarden(name: string, owner: { id: string; nick: string }, now: number): Garden {
  return {
    v: 1, name: name.slice(0, 20) || '我们的花园', createdAt: now,
    members: [{ id: owner.id, nick: owner.nick.slice(0, 12) || '我', joinedAt: now, lastSeen: now }],
    plots: Array(PLOTS).fill(null), signs: [], log: [{ by: owner.id, kind: 'create', at: now }],
  };
}

export function join(g: Garden, who: { id: string; nick: string }, now: number) {
  if (g.members.some((m) => m.id === who.id)) return;
  if (g.members.length >= 2) throw new GardenError('这个花园已经有两个人了');
  g.members.push({ id: who.id, nick: who.nick.slice(0, 12) || 'TA', joinedAt: now, lastSeen: now });
  pushLog(g, { by: who.id, kind: 'join', at: now });
}

/** Growth accrues only while the soil is wet. */
export function advance(p: Plant, now: number) {
  if (now <= p.updatedAt) return;
  const wetEnd = Math.min(now, p.wateredUntil);
  if (wetEnd > p.updatedAt) p.growth += (wetEnd - p.updatedAt) / HOUR;
  p.updatedAt = now;
}

/** Growth as of `now` without changing the plant. */
export function growthAt(p: Plant, now: number) {
  const wetEnd = Math.min(now, p.wateredUntil);
  return p.growth + Math.max(0, wetEnd - p.updatedAt) / HOUR;
}

export type Stage = 0 | 1 | 2 | 3 | 4; // seed, sprout, leafy, bud, bloom
export const STAGE_NAMES = ['种子', '发芽', '长叶', '花苞', '开花'];
/** 0..1 progress to bloom, and the visible stage. */
export function progress(p: Plant, now: number) {
  const t = Math.min(1, growthAt(p, now) / speciesOf(p.species).hours);
  const stage: Stage = t >= 1 ? 4 : t >= 0.72 ? 3 : t >= 0.3 ? 2 : t >= 0.06 ? 1 : 0;
  return { t, stage };
}
export const isWet = (p: Plant, now: number) => p.wateredUntil > now;
/** Dry for a while: leaves droop (it never dies). */
export const isThirsty = (p: Plant, now: number) => now - p.wateredUntil > 2 * HOUR;

function pushLog(g: Garden, e: LogEntry) {
  g.log.push(e);
  if (g.log.length > 80) g.log.splice(0, g.log.length - 80);
}

const checkPlot = (i: number) => {
  if (!Number.isInteger(i) || i < 0 || i >= PLOTS) throw new GardenError('没有这块地');
};

/** Applies one action by `who` at `now`. Throws GardenError for actions that make no sense. */
export function apply(g: Garden, a: Action, who: string, now: number): void {
  const me = g.members.find((m) => m.id === who);
  if (!me) throw new GardenError('你不是这个花园的主人');
  switch (a.op) {
    case 'plant': {
      checkPlot(a.plot);
      if (g.plots[a.plot]) throw new GardenError('这里已经种了东西');
      if (!SPECIES.some((s) => s.id === a.species)) throw new GardenError('没有这种花');
      g.plots[a.plot] = { species: a.species, seed: a.seed >>> 0, plantedAt: now, plantedBy: who, growth: 0, updatedAt: now, wateredUntil: now };
      pushLog(g, { by: who, kind: 'plant', at: now, plot: a.plot, species: a.species });
      break;
    }
    case 'water': {
      const done: number[] = [];
      for (const i of a.plots.slice(0, PLOTS)) {
        checkPlot(i);
        const p = g.plots[i];
        if (!p) continue;
        advance(p, now);
        const cap = now + WATER_CAP_HOURS * HOUR;
        if (p.wateredUntil >= cap - HOUR) continue; // already soaked
        p.wateredUntil = Math.min(cap, Math.max(p.wateredUntil, now) + WATER_HOURS * HOUR);
        p.lastWateredBy = who;
        done.push(i);
      }
      if (done.length) pushLog(g, { by: who, kind: 'water', at: now, plot: done.length === 1 ? done[0] : undefined });
      break;
    }
    case 'clear': {
      checkPlot(a.plot);
      const p = g.plots[a.plot];
      if (!p) return;
      g.plots[a.plot] = null;
      pushLog(g, { by: who, kind: 'clear', at: now, plot: a.plot, species: p.species });
      break;
    }
    case 'sign': {
      checkPlot(a.plot);
      const text = a.text.trim().slice(0, 80);
      if (!text) throw new GardenError('留言是空的');
      g.signs.push({ id: String(a.id).slice(0, 24), plot: a.plot, text, by: who, at: now, readBy: [who] });
      if (g.signs.length > 120) g.signs.splice(0, g.signs.length - 120);
      pushLog(g, { by: who, kind: 'sign', at: now, plot: a.plot });
      break;
    }
    case 'read':
      for (const s of g.signs) if (a.ids.includes(s.id) && !s.readBy.includes(who)) s.readBy.push(who);
      break;
    case 'seen':
      me.lastSeen = now;
      break;
    case 'nick':
      me.nick = a.nick.trim().slice(0, 12) || me.nick;
      break;
  }
}

/** What the other person did since `since`, as a short sentence (or null). */
export function partnerSummary(g: Garden, me: string, since: number): string | null {
  const other = g.members.find((m) => m.id !== me);
  if (!other) return null;
  const mine = g.log.filter((e) => e.by === other.id && e.at > since);
  if (!mine.length) return null;
  const n = (k: LogKind) => mine.filter((e) => e.kind === k).length;
  const parts: string[] = [];
  if (n('join')) parts.push('加入了花园');
  if (n('water')) parts.push(`浇了 ${n('water')} 次水`);
  const planted = mine.filter((e) => e.kind === 'plant').map((e) => speciesOf(e.species!).name);
  if (planted.length) parts.push(`种下了${[...new Set(planted)].join('、')}`);
  if (n('sign')) parts.push(`留了 ${n('sign')} 条言`);
  if (n('clear')) parts.push(`铲掉了 ${n('clear')} 株`);
  return parts.length ? `${other.nick} 来过：${parts.join('，')}` : null;
}

export function validGarden(x: unknown): x is Garden {
  const g = x as Garden;
  return !!g && g.v === 1 && Array.isArray(g.plots) && g.plots.length === PLOTS && Array.isArray(g.members);
}
