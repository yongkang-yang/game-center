// Sliding-block puzzle model and solver.
// A block slides along its own axis; one slide of any distance is one move.
// Block 0 is the red block: horizontal, on the exit row; the exit is on the right wall.

export interface Block { x: number; y: number; len: number; h: boolean }
export interface Puzzle { n: number; exit: number; blocks: Block[] }
/** Packed level: [size, minMoves, ...blocks as x,y,len,h(0/1)] with block 0 the red one. */
export type LevelData = { n: number; min: number; b: number[][] };

/** One coordinate per block (x for horizontal blocks, y for vertical ones) fully describes a position. */
export type State = Uint8Array;

export const exitRow = (n: number) => Math.floor((n - 1) / 2);

export function stateOf(p: Puzzle): State {
  return Uint8Array.from(p.blocks.map((b) => (b.h ? b.x : b.y)));
}

export function applyState(p: Puzzle, s: State): Block[] {
  return p.blocks.map((b, i) => (b.h ? { ...b, x: s[i] } : { ...b, y: s[i] }));
}

export const keyOf = (s: State) => String.fromCharCode(...s);

export function isSolved(p: Puzzle, s: State) {
  return s[0] === p.n - p.blocks[0].len;
}

/** Occupancy grid for a state: cell -> block index + 1 (0 = empty). */
function grid(p: Puzzle, s: State): Uint8Array {
  const g = new Uint8Array(p.n * p.n);
  p.blocks.forEach((b, i) => {
    for (let k = 0; k < b.len; k++) {
      const x = b.h ? s[i] + k : b.x, y = b.h ? b.y : s[i] + k;
      g[y * p.n + x] = i + 1;
    }
  });
  return g;
}

export interface Move { block: number; to: number }

/** All moves from a state: every reachable stop for every block. */
export function moves(p: Puzzle, s: State): Move[] {
  const g = grid(p, s), n = p.n, out: Move[] = [];
  p.blocks.forEach((b, i) => {
    const pos = s[i];
    const cell = (c: number) => (b.h ? g[b.y * n + c] : g[c * n + b.x]);
    for (let c = pos - 1; c >= 0 && cell(c) === 0; c--) out.push({ block: i, to: c });
    for (let c = pos + b.len; c < n && cell(c) === 0; c++) out.push({ block: i, to: c - b.len + 1 });
  });
  return out;
}

export function apply(s: State, m: Move): State {
  const t = s.slice();
  t[m.block] = m.to;
  return t;
}

/** Breadth-first search from `start`. Returns the shortest solution, or null. */
export function solve(p: Puzzle, start: State = stateOf(p), limit = 2_000_000): Move[] | null {
  if (isSolved(p, start)) return [];
  const seen = new Map<string, { prev: string; move: Move } | null>();
  const k0 = keyOf(start);
  seen.set(k0, null);
  let frontier: State[] = [start];
  while (frontier.length) {
    const next: State[] = [];
    for (const s of frontier) {
      const ks = keyOf(s);
      for (const m of moves(p, s)) {
        const t = apply(s, m), kt = keyOf(t);
        if (seen.has(kt)) continue;
        seen.set(kt, { prev: ks, move: m });
        if (isSolved(p, t)) {
          const path: Move[] = [];
          let k: string | undefined = kt;
          while (k && seen.get(k)) { const e: { prev: string; move: Move } = seen.get(k)!; path.push(e.move); k = e.prev; }
          return path.reverse();
        }
        next.push(t);
      }
    }
    if (seen.size > limit) return null;
    frontier = next;
  }
  return null;
}

/**
 * Explores the whole set of positions reachable from `start` (moves are reversible, so this is one
 * connected component) and returns, for every position, its minimum number of moves to a solution.
 * Returns null when the component is larger than `cap` or has no solution.
 */
export function distances(p: Puzzle, start: State, cap = 200_000): { states: State[]; dist: Int32Array } | null {
  const index = new Map<string, number>();
  const states: State[] = [start];
  const adj: number[][] = [];
  index.set(keyOf(start), 0);
  for (let i = 0; i < states.length; i++) {
    const list: number[] = [];
    for (const m of moves(p, states[i])) {
      const t = apply(states[i], m), k = keyOf(t);
      let j = index.get(k);
      if (j === undefined) {
        if (states.length >= cap) return null;
        j = states.length; index.set(k, j); states.push(t);
      }
      list.push(j);
    }
    adj.push(list);
  }
  const dist = new Int32Array(states.length).fill(-1);
  let frontier: number[] = [];
  states.forEach((s, i) => { if (isSolved(p, s)) { dist[i] = 0; frontier.push(i); } });
  if (!frontier.length) return null;
  for (let d = 1; frontier.length; d++) {
    const next: number[] = [];
    for (const i of frontier) for (const j of adj[i]) if (dist[j] < 0) { dist[j] = d; next.push(j); }
    frontier = next;
  }
  return { states, dist };
}

export function toLevel(p: Puzzle, min: number): LevelData {
  return { n: p.n, min, b: p.blocks.map((b) => [b.x, b.y, b.len, b.h ? 1 : 0]) };
}

export function fromLevel(l: LevelData): Puzzle {
  return { n: l.n, exit: exitRow(l.n), blocks: l.b.map(([x, y, len, h]) => ({ x, y, len, h: h === 1 })) };
}

/** Stars for a finished level: 3 at the minimum, 2 within 1.5x, otherwise 1. */
export function starsFor(movesUsed: number, min: number) {
  if (movesUsed <= min) return 3;
  if (movesUsed <= Math.ceil(min * 1.5)) return 2;
  return 1;
}
