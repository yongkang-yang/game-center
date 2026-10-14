// Stress test: many parallel lines of extractor -> long belt -> trash. Reports sim cost per step.
import { newFactory, place, step, MAP } from '../src/sim/factory';
const f = newFactory(3);
f.unlocked = new Set(['belt', 'extractor', 'trash']);
let belts = 0;
for (let row = 2; row < MAP - 2; row += 2) {
  f.resources[row * MAP + 1] = 'CuCuCuCu';
  place(f, 'extractor', 1, row, 1);
  for (let x = 2; x < MAP - 3; x++) if (place(f, 'belt', x, row, 1)) belts++;
  place(f, 'trash', MAP - 3, row, 1);
}
for (let i = 0; i < 60 * 30; i++) step(f, 1 / 60);       // fill belts
let items = 0; for (const e of f.entities.values()) items += e.items.length;
const t0 = performance.now(); const N = 600;
for (let i = 0; i < N; i++) step(f, 1 / 60);
const ms = (performance.now() - t0) / N;
console.log(`entities ${f.entities.size}, belts ${belts}, items ${items}: ${ms.toFixed(3)} ms per step (${(ms * 60).toFixed(1)} ms per second of game)`);
