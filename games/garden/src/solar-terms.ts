// The 24 solar terms (节气): the days on which the sun's ecliptic longitude passes a multiple of 15 degrees.
// Computed from the sun itself, so no yearly table has to be kept. A term happens at one instant worldwide; which
// calendar day that is depends on where you are, so callers say how to turn an instant into their local day.
import type { WeatherKind } from './sim.js';

const RAD = Math.PI / 180, DAY = 86_400_000;

/** Apparent ecliptic longitude of the sun at `t` (ms), 0..360. Good to about 0.01 degrees, a quarter of an hour. */
export function sunLongitude(t: number): number {
  const c = (t / DAY + 2440587.5 - 2451545) / 36525, m = (357.52911 + 35999.05029 * c) * RAD;
  const centre = (1.914602 - 0.004817 * c) * Math.sin(m) + 0.019993 * Math.sin(2 * m) + 0.000289 * Math.sin(3 * m);
  const seen = 280.46646 + 36000.76983 * c + centre - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * c) * RAD);
  return ((seen % 360) + 360) % 360;
}

export interface SolarTerm {
  name: string;
  /** One line about the day itself, true whatever the weather is doing. */
  line: string;
  /** Shown in a garden without a weather location. Never a kind that waters the beds, because this is only for the eye. */
  sky: WeatherKind;
}
/** In order of longitude, from the spring equinox at 0 degrees. */
export const SOLAR_TERMS: readonly SolarTerm[] = [
  { name: '春分', line: '昼夜平分，从今天起白天比夜晚长。', sky: 'clear' },
  { name: '清明', line: '天清地明，适合出门踏青。', sky: 'drizzle' },
  { name: '谷雨', line: '雨生百谷，播种的好时候。', sky: 'drizzle' },
  { name: '立夏', line: '春天走到了尽头，夏天从今天开始。', sky: 'clear' },
  { name: '小满', line: '麦粒渐渐饱满，还没有全熟。', sky: 'clear' },
  { name: '芒种', line: '有芒的麦子快收，有芒的稻子可种。', sky: 'clear' },
  { name: '夏至', line: '太阳走到了最北边，正午的影子最短。', sky: 'clear' },
  { name: '小暑', line: '热风来了，还不是最热的时候。', sky: 'clear' },
  { name: '大暑', line: '一年里最热的一段日子。', sky: 'clear' },
  { name: '立秋', line: '暑气还在，秋天已经起步。', sky: 'clear' },
  { name: '处暑', line: '暑天到这里就要结束了。', sky: 'clear' },
  { name: '白露', line: '夜里转凉，草叶上容易凝起露水。', sky: 'clear' },
  { name: '秋分', line: '昼夜再次平分，往后夜晚比白天长。', sky: 'clear' },
  { name: '寒露', line: '露水更凉，深秋近了。', sky: 'fog' },
  { name: '霜降', line: '秋天的最后一个节气，早晚留心第一场霜。', sky: 'clear' },
  { name: '立冬', line: '冬天从今天开始，万物收藏。', sky: 'clear' },
  { name: '小雪', line: '天气转寒，开始有下雪的可能。', sky: 'snow' },
  { name: '大雪', line: '仲冬到了，雪天一年里最常见的时节。', sky: 'snow' },
  { name: '冬至', line: '太阳走到了最南边，往后白天一天天变长。', sky: 'clear' },
  { name: '小寒', line: '进入一年里最冷的时段。', sky: 'clear' },
  { name: '大寒', line: '一年的最后一个节气，春天不远了。', sky: 'snow' },
  { name: '立春', line: '新一轮节气从今天开始，春天起步了。', sky: 'clear' },
  { name: '雨水', line: '雪渐渐少了，雨渐渐多了。', sky: 'drizzle' },
  { name: '惊蛰', line: '春雷响起，冬眠的小虫该醒了。', sky: 'drizzle' },
];

/** The first term at or after `t`: its place in SOLAR_TERMS and its instant (ms), to within a minute. */
export function nextTerm(t: number): { index: number; at: number } {
  const index = Math.ceil(sunLongitude(t) / 15) % 24, goal = index * 15;
  // how far the sun still has to go, wrapped so that it passes through 0 exactly at the term
  const short = (at: number) => ((goal - sunLongitude(at) + 540) % 360) - 180;
  let lo = t, hi = t + 17 * DAY; // terms are 14.7 to 15.8 days apart
  while (hi - lo > 30_000) { const mid = (lo + hi) / 2; if (short(mid) > 0) lo = mid; else hi = mid; }
  return { index, at: hi };
}

export interface TermDay { term: SolarTerm; index: number; /** 0 when the term is today. */ days: number; at: number }
/** The term that falls on the local day of `t`, or else the next one. `dayOf` numbers the garden's local days. */
export function termFor(t: number, dayOf: (t: number) => number): TermDay {
  const today = dayOf(t);
  // a term earlier today has already passed, so look from before the day began
  let n = nextTerm(t - 25 * 3_600_000);
  while (dayOf(n.at) < today) n = nextTerm(n.at + DAY);
  return { term: SOLAR_TERMS[n.index], index: n.index, days: dayOf(n.at) - today, at: n.at };
}

/** 「白天 16 小时 42 分，全年最长」: today's daylight, compared with yesterday's or named on the four turning points. `term` is today's term, if any. */
export function daylightText(minutes: number, yesterday: number | null, term?: string): string {
  const total = Math.round(minutes), turn = term === '夏至' ? '全年最长' : term === '冬至' ? '全年最短' : term === '春分' || term === '秋分' ? '和夜晚差不多长' : '';
  const change = yesterday == null ? 0 : Math.round(minutes - yesterday);
  return `白天 ${Math.floor(total / 60)} 小时 ${total % 60} 分${turn ? `，${turn}` : change ? `，比昨天${change > 0 ? '长' : '短'} ${Math.abs(change)} 分钟` : ''}`;
}
