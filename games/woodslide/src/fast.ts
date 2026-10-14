// Allocation-free version of board.distances() for the level generator.
// States live in one flat byte buffer, looked up through an open-addressing hash table, and the move
// graph is stored as compact edge arrays. Roughly an order of magnitude faster than the Map/string version.
import type { Puzzle } from './board';

export interface Analysis {
  nb: number; count: number; buf: Uint8Array; dist: Int32Array; max: number;
  /** Index of a position in this component, or -1. */
  indexOf(s: ArrayLike<number>): number;
}

export function analyseFast(p: Puzzle, cap = 400_000): Analysis | null {
  const n = p.n, nb = p.blocks.length;
  const fixed = new Uint8Array(nb), len = new Uint8Array(nb), hor = new Uint8Array(nb);
  p.blocks.forEach((b, i) => { fixed[i] = b.h ? b.y : b.x; len[i] = b.len; hor[i] = b.h ? 1 : 0; });
  const goal = n - len[0];

  let capStates = 4096;
  let buf = new Uint8Array(capStates * nb);
  let tableSize = 1 << 13, mask = tableSize - 1;
  let table = new Int32Array(tableSize).fill(-1);
  let count = 0;
  let edges = new Int32Array(1 << 16), edgeCount = 0;
  let offs = new Int32Array(capStates + 1);

  const tmp = new Uint8Array(nb);
  const hashOf = (a: Uint8Array, o: number) => {
    let h = 2166136261;
    for (let k = 0; k < nb; k++) { h ^= a[o + k]; h = Math.imul(h, 16777619); }
    return (h ^ (h >>> 15)) >>> 0;
  };
  const rehash = () => {
    tableSize <<= 1; mask = tableSize - 1;
    table = new Int32Array(tableSize).fill(-1);
    for (let i = 0; i < count; i++) {
      let slot = hashOf(buf, i * nb) & mask;
      while (table[slot] >= 0) slot = (slot + 1) & mask;
      table[slot] = i;
    }
  };
  /** Index of tmp's state, inserting it when new; -2 if the cap is exceeded. */
  const lookup = (): number => {
    let slot = hashOf(tmp, 0) & mask;
    for (;;) {
      const i = table[slot];
      if (i < 0) break;
      const o = i * nb;
      let same = true;
      for (let k = 0; k < nb; k++) if (buf[o + k] !== tmp[k]) { same = false; break; }
      if (same) return i;
      slot = (slot + 1) & mask;
    }
    if (count >= cap) return -2;
    if (count >= capStates) {
      capStates <<= 1;
      const nbuf = new Uint8Array(capStates * nb); nbuf.set(buf); buf = nbuf;
      const noffs = new Int32Array(capStates + 1); noffs.set(offs); offs = noffs;
    }
    buf.set(tmp, count * nb);
    table[slot] = count;
    count++;
    if (count * 2 > tableSize) rehash();
    return count - 1;
  };

  for (let k = 0; k < nb; k++) tmp[k] = p.blocks[k].h ? p.blocks[k].x : p.blocks[k].y;
  lookup();

  const g = new Uint8Array(n * n);
  const pushEdge = (j: number) => {
    if (edgeCount >= edges.length) { const e = new Int32Array(edges.length * 2); e.set(edges); edges = e; }
    edges[edgeCount++] = j;
  };
  for (let i = 0; i < count; i++) {
    offs[i] = edgeCount;
    const o = i * nb;
    g.fill(0);
    for (let b = 0; b < nb; b++) {
      const pos = buf[o + b];
      for (let k = 0; k < len[b]; k++) g[hor[b] ? fixed[b] * n + pos + k : (pos + k) * n + fixed[b]] = 1;
    }
    for (let b = 0; b < nb; b++) {
      const pos = buf[o + b], f = fixed[b], l = len[b], h = hor[b];
      // slide toward 0
      for (let c = pos - 1; c >= 0; c--) {
        if (g[h ? f * n + c : c * n + f]) break;
        for (let k = 0; k < nb; k++) tmp[k] = buf[o + k];
        tmp[b] = c;
        const j = lookup(); if (j === -2) return null;
        pushEdge(j);
      }
      for (let c = pos + l; c < n; c++) {
        if (g[h ? f * n + c : c * n + f]) break;
        for (let k = 0; k < nb; k++) tmp[k] = buf[o + k];
        tmp[b] = c - l + 1;
        const j = lookup(); if (j === -2) return null;
        pushEdge(j);
      }
    }
  }
  offs[count] = edgeCount;

  const dist = new Int32Array(count).fill(-1);
  let frontier: number[] = [];
  for (let i = 0; i < count; i++) if (buf[i * nb] === goal) { dist[i] = 0; frontier.push(i); }
  if (!frontier.length) return null;
  let max = 0;
  for (let d = 1; frontier.length; d++) {
    const next: number[] = [];
    for (const i of frontier) for (let e = offs[i]; e < offs[i + 1]; e++) {
      const j = edges[e];
      if (dist[j] < 0) { dist[j] = d; next.push(j); }
    }
    if (next.length) max = d;
    frontier = next;
  }
  const indexOf = (s: ArrayLike<number>) => {
    for (let k = 0; k < nb; k++) tmp[k] = s[k];
    let slot = hashOf(tmp, 0) & mask;
    for (;;) {
      const i = table[slot];
      if (i < 0) return -1;
      let same = true;
      for (let k = 0; k < nb; k++) if (buf[i * nb + k] !== tmp[k]) { same = false; break; }
      if (same) return i;
      slot = (slot + 1) & mask;
    }
  };
  return { nb, count, buf, dist, max, indexOf };
}
