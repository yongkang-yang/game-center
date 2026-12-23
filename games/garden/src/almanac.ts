// What the calendar says about a day in the garden: a traditional festival, a solar term, or both, and a poem for it.
import { festivalOn } from './festivals.js';
import { POEMS, type Poem } from './poems.js';
import { SOLAR_TERMS, termFor } from './solar-terms.js';

export interface Occasion { name: string; line: string; kind: '节气' | '节日'; poem: Poem }

/** Poems take turns by year. Neighbouring days start at different places, so one year does not draw only from one series. */
export function poemOf(name: string, year: number): Poem {
  const list = POEMS[name], shift = SOLAR_TERMS.findIndex(t => t.name === name) + 1;
  return list[(year + shift) % list.length];
}
/** The lines of a poem as columns of vertical writing, which carry no closing punctuation. */
export const verseLines = (text: string) => text.split(/[，。？]/).filter(Boolean);
/** Today's occasions, the festival first. `dayOf` numbers the garden's local days (days since 1970). */
export function occasionsOn(t: number, dayOf: (t: number) => number): Occasion[] {
  const day = dayOf(t), year = new Date(day * 86_400_000).getUTCFullYear(), out: Occasion[] = [];
  const festival = festivalOn(day), term = termFor(t, dayOf);
  if (festival) out.push({ name: festival.name, line: festival.line, kind: '节日', poem: poemOf(festival.name, year) });
  // 清明 is a solar term and a festival at once
  if (!term.days) out.push({ name: term.term.name, line: term.term.line, kind: term.term.name === '清明' ? '节日' : '节气', poem: poemOf(term.term.name, year) });
  return out;
}
