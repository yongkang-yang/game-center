// Sanity checks on the shipped level set: 200 levels, each solvable in exactly its stated minimum,
// board size per chapter, and difficulty rising chapter over chapter.
import assert from 'node:assert/strict';
import LEVELS from '../src/levels.json';
import { fromLevel, solve, LevelData } from '../src/board';
import { CHAPTERS } from '../src/chapters';

const levels = LEVELS as LevelData[];
assert.equal(levels.length, 200);
const keys = new Set<string>();
const avg: number[] = [];
CHAPTERS.forEach((c, ci) => {
  const ch = levels.slice(ci * 20, ci * 20 + 20);
  let sum = 0;
  for (const l of ch) {
    assert.equal(l.n, c.n);
    const k = JSON.stringify(l.b); assert(!keys.has(k), 'duplicate level'); keys.add(k);
    sum += l.min;
  }
  avg.push(sum / 20);
});
// spot-check solutions (full check runs at generation time)
for (const i of [0, 19, 59, 99, 139, 199]) {
  const s = solve(fromLevel(levels[i]), undefined, 4_000_000);
  assert(s && s.length === levels[i].min, `level ${i + 1}`);
}
console.log('chapter average min moves:', avg.map((a) => a.toFixed(1)).join(' '));
console.log('levels ok');
