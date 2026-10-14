import assert from 'node:assert/strict';
import { Puzzle, solve, stateOf, distances, moves, isSolved, starsFor, exitRow, apply } from '../src/board';

const P = (n: number, bs: [number, number, number, 0 | 1][]): Puzzle => ({ n, exit: exitRow(n), blocks: bs.map(([x, y, len, h]) => ({ x, y, len, h: h === 1 })) });

// Red block alone: one slide to the exit.
assert.equal(solve(P(6, [[0, 2, 2, 1]]))!.length, 1);
// Already at the exit: zero moves.
assert.equal(solve(P(6, [[4, 2, 2, 1]]))!.length, 0);
// A vertical blocker that must move first: 2 moves.
assert.equal(solve(P(6, [[0, 2, 2, 1], [3, 1, 2, 0]]))!.length, 2);
// A full-height vertical wall can never move out of the way: unsolvable.
assert.equal(solve(P(6, [[0, 2, 2, 1], [3, 0, 3, 0], [3, 3, 3, 0]])), null);

// The position from the user's screenshot (only used as a test case).
const shot = P(6, [
  [0, 2, 2, 1],                       // red
  [0, 0, 2, 0], [1, 0, 2, 0], [2, 0, 2, 0],
  [3, 0, 3, 1], [3, 1, 3, 1],
  [2, 2, 2, 0], [3, 2, 3, 0], [5, 2, 2, 0],
  [0, 3, 2, 0], [0, 5, 2, 1], [5, 4, 2, 0],
]);
const sol = solve(shot)!;
console.log('screenshot level: minimum', sol.length, 'moves');
assert.ok(sol.length > 5);
// Replaying the solution really reaches the exit, and every step is a legal move.
let s = stateOf(shot);
for (const m of sol) { assert.ok(moves(shot, s).some((x) => x.block === m.block && x.to === m.to)); s = apply(s, m); }
assert.ok(isSolved(shot, s));

// distances(): the start's distance equals the BFS answer.
const d = distances(shot, stateOf(shot))!;
assert.equal(d.dist[0], sol.length);
console.log('component size', d.states.length, 'hardest position in component', Math.max(...d.dist));

assert.equal(starsFor(10, 10), 3); assert.equal(starsFor(15, 10), 2); assert.equal(starsFor(16, 10), 1);
console.log('board tests passed');
