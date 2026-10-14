// A bomb is fully determined by its game code: edgework and modules come from the seed, rules from the version.
import { GameCode, mulberry32, makeEdgework, Edgework } from './core';
import { makeRulebook, makeModules, Module, Rulebook } from './rules';

export interface Bomb { code: GameCode; edge: Edgework; modules: Module[]; book: Rulebook; seconds: number }

export const START_SECONDS = 300;
export const MAX_STRIKES = 3;

export function makeBomb(code: GameCode): Bomb {
  const r = mulberry32(code.seed * 2654435761 + 12345);
  const edge = makeEdgework(r);
  const modules = makeModules(r);
  return { code, edge, modules, book: makeRulebook(code.version), seconds: START_SECONDS };
}

/** mm:ss as shown on the bomb's timer. */
export function clock(secondsLeft: number) {
  const s = Math.max(0, Math.ceil(secondsLeft));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
