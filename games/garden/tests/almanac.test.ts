import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { occasionsOn, poemOf } from '../src/almanac';
import { DATES, FESTIVALS, festivalOn } from '../src/festivals';
import { POEMS } from '../src/poems';
import { boardToday, newGarden } from '../src/sim';
import { SOLAR_TERMS } from '../src/solar-terms';

const DAY = 86_400_000, day = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY;
// Published dates.
for (const [name, dates] of Object.entries({
  春节: [[2026, 2, 17], [2027, 2, 6], [2028, 1, 26], [2029, 2, 13], [2030, 2, 3]],
  除夕: [[2026, 2, 16], [2027, 2, 5], [2028, 1, 25]],
  元宵节: [[2026, 3, 3], [2027, 2, 20]],
  端午节: [[2026, 6, 19], [2027, 6, 9]],
  七夕: [[2026, 8, 19], [2027, 8, 8]],
  中秋节: [[2026, 9, 25], [2027, 9, 15], [2028, 10, 3]],
  重阳节: [[2026, 10, 18], [2027, 10, 8]],
} as Record<string, [number, number, number][]>)) for (const [y, m, d] of dates) assert.equal(festivalOn(day(y, m, d))?.name, name, `${name} ${y}`);
// Every year has all of them, and each festival's moon is right: a new or young moon for some, full for 元宵节 and 中秋节.
const count = new Map<string, number>(), MONTH = 29.530588, NEW = Date.UTC(2000, 0, 6, 18, 14) / DAY, age = [0, 14, 4, 6, 14, 8];
for (let y = 2026; y <= 2050; y++) {
  const dates = DATES[y].split(' ').map(d => day(y, +d.slice(0, 2), +d.slice(2)));
  assert.equal(dates.length, FESTIVALS.length, `${y}`);
  dates.forEach((d, i) => { const off = ((d - NEW - age[i] + MONTH * 1.5) % MONTH) - MONTH / 2; assert.ok(Math.abs(off) < 2, `${FESTIVALS[i].name} ${y}: moon off by ${off.toFixed(1)} days`); });
  for (let d = day(y, 1, 1); d < day(y + 1, 1, 1); d++) { const f = festivalOn(d); if (f) count.set(f.name, (count.get(f.name) ?? 0) + 1); }
}
assert.equal(count.size, FESTIVALS.length + 1);
for (const [name, n] of count) assert.equal(n, 25, name);

// Several poems for each day, from different poems, and a new one every year until all have had their turn.
for (const name of [...SOLAR_TERMS.map(t => t.name), ...count.keys()]) {
  const list = POEMS[name];
  assert.ok(list?.length >= 3, `${name} has poems`);
  assert.equal(new Set(list.map(([, poet, title]) => poet + title)).size, list.length, `${name}: different poems`);
  for (const [text, poet, title] of list) assert.ok(/^[\u4e00-\u9fff，。、？]+[。？]$/.test(text) && poet && title && text.length <= 24, `${name}: ${text}`);
  assert.equal(new Set(list.map((_, i) => poemOf(name, 2027 + i)[0])).size, list.length, `${name} takes turns`);
}

const on = (y: number, m: number, d: number) => occasionsOn(Date.UTC(y, m - 1, d, 12), t => Math.floor(t / DAY));
assert.deepEqual(on(2027, 6, 21).map(o => [o.name, o.kind]), [['夏至', '节气']]);
assert.deepEqual(on(2027, 4, 5).map(o => [o.name, o.kind]), [['清明', '节日']], 'one greeting, though it is both');
assert.deepEqual(on(2027, 8, 8).map(o => o.name).slice(0, 1), ['七夕'], 'a festival comes before a solar term');
assert.deepEqual(on(2027, 7, 1), []);

// The board: under the couple's own days, or the headline when there are none.
const g = newGarden('花园', { id: 'a', nick: '甲' }, Date.UTC(2026, 0, 1), 0), at = Date.UTC(2027, 5, 21, 12);
assert.deepEqual([boardToday(g, at).small, boardToday(g, at).big], ['今天是', '夏至']);
assert.equal(boardToday(g, Date.UTC(2027, 6, 1, 12)).big, '今天也要开心');
g.memos.push({ id: 'm', title: '在一起', date: '2027-01-01', kind: 'together' });
assert.deepEqual([boardToday(g, at).big, boardToday(g, at).sub], ['第 172 天', '今天夏至']);
g.memos.push({ id: 'b', title: '小甲', date: '1999-06-21', kind: 'birthday' });
assert.equal(boardToday(g, at).sub, '小甲 生日快乐 · 今天夏至');
assert.equal(boardToday(g, at).theme, 'birthday');
// The bundled brush and Kai fonts hold only the characters below; run scripts/verse-fonts.sh after changing a name or a poem.
const glyphs = JSON.parse(readFileSync(new URL('../scripts/verse-glyphs.json', import.meta.url), 'utf8')) as { brush: string; kai: string };
const names = [...SOLAR_TERMS.map(t => t.name), ...count.keys()].join('');
for (const ch of names) assert.ok(glyphs.brush.includes(ch), `brush font lacks ${ch}`);
for (const ch of names + '又逢《》' + Object.values(POEMS).flat(2).join('')) assert.ok(glyphs.kai.includes(ch), `Kai font lacks ${ch}`);
console.log('almanac ok');
