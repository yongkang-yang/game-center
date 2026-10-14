// Finds the next move on a shortest path from the current position. The full component analysis is
// cached per level, so repeated hints on the same level are instant.
import { analyseFast, Analysis } from './fast';
import { fromLevel, moves, apply, LevelData } from './board';

let cached: { id: number; a: Analysis } | null = null;

self.onmessage = (e: MessageEvent<{ id: number; level: LevelData; state: number[] }>) => {
  const { id, level, state } = e.data;
  const p = fromLevel(level);
  if (!cached || cached.id !== id) {
    const a = analyseFast(p, 3_000_000);
    if (!a) { self.postMessage({ id, move: null, left: -1 }); return; }
    cached = { id, a };
  }
  const a = cached.a;
  const s = Uint8Array.from(state);
  const i = a.indexOf(s);
  const d = i >= 0 ? a.dist[i] : -1;
  let best = null;
  if (d > 0) for (const m of moves(p, s)) {
    const j = a.indexOf(apply(s, m));
    if (j >= 0 && a.dist[j] === d - 1) { best = m; break; }
  }
  self.postMessage({ id, move: best, left: d });
};
