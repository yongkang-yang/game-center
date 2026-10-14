// Generates the 200 Woodslide levels into src/levels.json.
// Each level: random layout -> explore every reachable position -> work backwards from solved positions
// to get each position's minimum moves -> pick a position at the target difficulty. If the layout can't
// reach the target, it is improved by small random changes (hill climbing) until it can.
// Run: npx tsx games/woodslide/scripts/generate.ts
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Puzzle, Block, exitRow, toLevel, LevelData, solve } from '../src/board';
import { analyseFast, Analysis } from '../src/fast';

export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spec { level: number; n: number; target: number; minBlocks: number; maxBlocks: number; long4: number }

/** Chapter plan: board size, move targets at the start/end of the chapter, and the challenge level's target. */
const CHAPTERS = [
  { n: 6, from: 8, to: 14, challenge: 17, blocks: [10, 12] },
  { n: 6, from: 12, to: 18, challenge: 21, blocks: [10, 13] },
  { n: 6, from: 15, to: 22, challenge: 25, blocks: [11, 13] },
  { n: 6, from: 18, to: 26, challenge: 30, blocks: [11, 13] },
  { n: 7, from: 16, to: 24, challenge: 28, blocks: [13, 16] },
  { n: 7, from: 20, to: 28, challenge: 32, blocks: [14, 17] },
  { n: 7, from: 24, to: 32, challenge: 36, blocks: [14, 17] },
  { n: 8, from: 20, to: 30, challenge: 34, blocks: [17, 21] },
  { n: 8, from: 26, to: 35, challenge: 40, blocks: [18, 22] },
  { n: 8, from: 30, to: 40, challenge: 45, blocks: [18, 22] },
];

export function specs(): Spec[] {
  const out: Spec[] = [];
  CHAPTERS.forEach((c, ci) => {
    for (let i = 0; i < 20; i++) {
      const challenge = i === 19;
      // small zig-zag so neighbouring levels aren't strictly monotone (a breather now and then)
      const wobble = [0, 1, -1, 0, 1][i % 5];
      const target = challenge ? c.challenge : Math.round(c.from + ((c.to - c.from) * i) / 18) + (i > 0 ? wobble : 0);
      out.push({ level: ci * 20 + i + 1, n: c.n, target, minBlocks: c.blocks[0], maxBlocks: c.blocks[1], long4: c.n >= 8 ? 0.12 : c.n === 7 ? 0.06 : 0 });
    }
  });
  return out;
}

function occupied(n: number, blocks: Block[]) {
  const g = new Uint8Array(n * n);
  for (const b of blocks) for (let k = 0; k < b.len; k++) g[(b.h ? b.y : b.y + k) * n + (b.h ? b.x + k : b.x)] = 1;
  return g;
}

function randomBlock(n: number, rand: () => number, long4: number): Block {
  const r = rand();
  const len = r < long4 ? 4 : r < long4 + 0.28 ? 3 : 2;
  const h = rand() < 0.5;
  return h
    ? { x: Math.floor(rand() * (n - len + 1)), y: Math.floor(rand() * n), len, h }
    : { x: Math.floor(rand() * n), y: Math.floor(rand() * (n - len + 1)), len, h };
}

function fits(n: number, blocks: Block[], b: Block) {
  if (b.h && b.y === exitRow(n)) return false; // a horizontal block on the exit row could never clear the way
  const g = occupied(n, blocks);
  for (let k = 0; k < b.len; k++) if (g[(b.h ? b.y : b.y + k) * n + (b.h ? b.x + k : b.x)]) return false;
  return true;
}

export function randomPuzzle(spec: Spec, rand: () => number): Puzzle {
  const n = spec.n, e = exitRow(n);
  const blocks: Block[] = [{ x: Math.floor(rand() * (n - 3)), y: e, len: 2, h: true }];
  const want = spec.minBlocks + Math.floor(rand() * (spec.maxBlocks - spec.minBlocks + 1));
  for (let tries = 0; blocks.length < want && tries < 400; tries++) {
    const b = randomBlock(n, rand, spec.long4);
    if (fits(n, blocks, b)) blocks.push(b);
  }
  return { n, exit: e, blocks };
}

function mutate(p: Puzzle, spec: Spec, rand: () => number): Puzzle {
  const blocks = p.blocks.map((b) => ({ ...b }));
  const op = rand();
  if (op < 0.3 && blocks.length > spec.minBlocks) blocks.splice(1 + Math.floor(rand() * (blocks.length - 1)), 1);
  else if (op < 0.6 && blocks.length < spec.maxBlocks) {
    for (let t = 0; t < 60; t++) { const b = randomBlock(p.n, rand, spec.long4); if (fits(p.n, blocks, b)) { blocks.push(b); break; } }
  } else if (blocks.length > 1) {
    const i = 1 + Math.floor(rand() * (blocks.length - 1));
    const rest = blocks.filter((_, j) => j !== i);
    for (let t = 0; t < 60; t++) { const b = randomBlock(p.n, rand, spec.long4); if (fits(p.n, rest, b)) { rest.splice(i, 0, b); return { ...p, blocks: rest }; } }
  }
  return { ...p, blocks };
}

// Loose layouts have huge position graphs and are never hard, so give up on them early.
const analyse = (p: Puzzle) => analyseFast(p, p.n >= 8 ? 150_000 : 200_000);
/** Blocks of the puzzle at the analysed state with index i. */
const at = (p: Puzzle, a: Analysis, i: number): Block[] =>
  p.blocks.map((b, k) => (b.h ? { ...b, x: a.buf[i * a.nb + k] } : { ...b, y: a.buf[i * a.nb + k] }));

/** Normalised layout key so the same puzzle can't appear twice. */
const layoutKey = (p: Puzzle) => p.n + ':' + p.blocks.map((b) => `${b.x}${b.y}${b.len}${b.h ? 1 : 0}`).sort().join('');

/** Which pieces sit on which row/column, ignoring where they are along it: equal keys = same family of positions. */
const pieceKey = (p: Puzzle) => p.blocks.map((b) => `${b.h ? 'h' + b.y : 'v' + b.x}.${b.len}`).sort().join(',');

/** Hard layouts found so far in this run; later (harder) levels start their search from these. */
const pool: { p: Puzzle; max: number }[] = [];
const usedPieces = new Set<string>();

export function generateLevel(spec: Spec, seed: number, used: Set<string>): { level: LevelData; tries: number } {
  const rand = mulberry32(seed);
  let best: { p: Puzzle; a: Analysis } | null = null;
  const deadline = Date.now() + 240_000;
  let tries = 0;
  for (let restart = 0; restart < 400 && Date.now() < deadline; restart++) {
    let p: Puzzle;
    if (pool.length && rand() < 0.65) {
      // start from one of the hardest layouts so far, shaken up a little
      const top = pool.slice().sort((x, y) => y.max - x.max).slice(0, 8);
      p = top[Math.floor(rand() * top.length)].p;
      for (let k = 2 + Math.floor(rand() * 3); k > 0; k--) p = mutate(p, spec, rand);
    } else p = randomPuzzle(spec, rand);
    let a = analyse(p);
    tries++;
    if (!a) continue;
    // Hill climb: keep changes that make the hardest reachable position harder (ties allowed for drift).
    for (let step = 0; step < 300 && a.max < spec.target && Date.now() < deadline; step++) {
      const q = mutate(p, spec, rand);
      const b = analyse(q);
      tries++;
      if (b && b.max >= a.max) { p = q; a = b; }
    }
    if (!best || a.max > best.a.max) best = { p, a };
    if (a.max >= spec.target - 8) { pool.push({ p, max: a.max }); if (pool.length > 40) pool.sort((x, y) => y.max - x.max).pop(); }
    if (a.max < spec.target || usedPieces.has(pieceKey(p))) continue;
    // Choose a position needing exactly `target` moves (or the closest above it).
    let pick = -1, pickD = Infinity;
    a.dist.forEach((d, i) => { if (d >= spec.target && d < pickD) { pickD = d; pick = i; } });
    const chosen: Puzzle = { ...p, blocks: at(p, a, pick) };
    const k = layoutKey(chosen);
    if (used.has(k)) continue;
    used.add(k);
    usedPieces.add(pieceKey(p));
    return { level: toLevel(chosen, pickD), tries };
  }
  // Fall back to the hardest position found (reported, so the curve can be checked).
  const a = best!.a; let pick = 0;
  a.dist.forEach((d, i) => { if (d > a.dist[pick]) pick = i; });
  const chosen: Puzzle = { ...best!.p, blocks: at(best!.p, a, pick) };
  used.add(layoutKey(chosen));
  usedPieces.add(pieceKey(best!.p));
  return { level: toLevel(chosen, a.max), tries };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // `generate.ts 3` -> chapter 3 into scripts/out/ch3.json;  `generate.ts merge` -> src/levels.json
  const outDir = resolve(import.meta.dirname, 'out');
  if (process.argv[2] === 'merge') {
    const levels: LevelData[] = [];
    for (let c = 1; c <= CHAPTERS.length; c++) levels.push(...JSON.parse(readFileSync(resolve(outDir, `ch${c}.json`), 'utf8')));
    writeFileSync(resolve(import.meta.dirname, '../src/levels.json'), JSON.stringify(levels));
    console.log(`merged ${levels.length} levels`);
    process.exit(0);
  }
  const chapter = Number(process.argv[2]);
  const all = specs().filter((s) => Math.ceil(s.level / 20) === chapter);
  const used = new Set<string>();
  const levels: LevelData[] = [];
  const t0 = Date.now();
  for (const s of all) {
    const t = Date.now();
    const { level, tries } = generateLevel(s, 1000 + s.level * 7919, used);
    // Independent check with the plain BFS solver.
    const check = solve({ n: level.n, exit: exitRow(level.n), blocks: level.b.map(([x, y, len, h]) => ({ x, y, len, h: h === 1 })) });
    if (!check || check.length !== level.min) throw new Error(`level ${s.level}: solver disagrees (${check?.length} vs ${level.min})`);
    levels.push(level);
    console.log(`L${String(s.level).padStart(3)} ${s.n}x${s.n} target ${String(s.target).padStart(2)} -> min ${String(level.min).padStart(2)}  blocks ${level.b.length}  tries ${tries}  ${((Date.now() - t) / 1000).toFixed(1)}s`);
  }
  if (!existsSync(outDir)) mkdirSync(outDir);
  writeFileSync(resolve(outDir, `ch${chapter}.json`), JSON.stringify(levels));
  console.log(`chapter ${chapter} done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
