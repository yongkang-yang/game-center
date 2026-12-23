import assert from 'node:assert/strict';
import { buildPlant, plantMaterial, PLANT_SCALE } from '../src/scene/plants';
import { CROPS, SPECIES, STAGE_AT, type Stage } from '../src/sim';

// Many beds can be visible together. Bound geometry across seeds and life-cycle states,
// including cut regrowth and dry plants, without fixing the artistic vertex layout.
for (const { id: species } of [...SPECIES, ...CROPS]) {
  const budget = species === 'hydrangea' ? 4000 : 2900;
  for (const seed of [1, 7, 31, 100, 101, 102]) for (const stage of [0, 1, 2, 3, 4] as Stage[]) {
    for (const thirsty of [false, true]) for (const cut of [false, true]) {
      const { mesh, height } = buildPlant({ species, seed, stage, t: stage === 4 ? 1 : STAGE_AT[stage] + 0.04, thirsty, cut });
      const geometry = mesh.geometry;
      assert.ok((geometry.index?.count ?? geometry.getAttribute('position').count) / 3 <= budget, `${species} exceeds bed budget`);
      const bounds = geometry.boundingBox!;
      assert.ok(bounds.min.x * PLANT_SCALE >= -0.62 && bounds.max.x * PLANT_SCALE <= (thirsty ? 0.8 : 0.62), 'bounded bed footprint on X');
      assert.ok(bounds.min.z * PLANT_SCALE >= -0.62 && bounds.max.z * PLANT_SCALE <= 0.62, 'bounded bed footprint on Z');
      assert.equal(mesh.material, plantMaterial, 'all beds share the plant material');
      assert.equal(mesh.children.length, 0, 'flowers remain a single draw call');
      assert.ok(Number.isFinite(height) && height > 0 && height < (species === 'sunflower' || species === 'corn' ? 2 : 1.5), 'finite, pickable plant height');
      for (const attribute of ['position', 'normal', 'color']) {
        assert.ok(Array.from(geometry.getAttribute(attribute).array).every(Number.isFinite), `${species}: finite ${attribute}`);
      }
      geometry.dispose();
    }
  }
}
// A stage transition should not replace a tall generic sprout with a smaller plant.
for (const { id: species } of [...SPECIES, ...CROPS]) {
  const grow = (stage: Stage, t: number) => {
    const { mesh, height } = buildPlant({ species, seed: 137, stage, t, thirsty: false });
    mesh.geometry.dispose();
    return height;
  };
  assert.ok(grow(2, STAGE_AT[2]) >= grow(1, STAGE_AT[2] - 0.001), `${species} shrank on leafing out`);
  assert.ok(grow(3, STAGE_AT[3]) > grow(2, STAGE_AT[3] - 0.001), `${species} needs a visible bud`);
}
assert.equal(plantMaterial.map, null, 'no new texture downloads');
console.log('flower geometry: life cycle, finite bounds, shared material and per-bed budgets passed');

// A thirsty plant leans right. These two seeds previously let the enlarged rose
// reach into its neighbour, even though each plant alone fit a generous limit.
for (const species of ['rose', 'bluerose'] as const) {
  const left = buildPlant({ species, seed: 7, stage: 4, t: 1, thirsty: true }).mesh;
  const right = buildPlant({ species, seed: 51, stage: 4, t: 1, thirsty: false }).mesh;
  assert.ok(left.geometry.boundingBox!.max.x * PLANT_SCALE < 1.23 + right.geometry.boundingBox!.min.x * PLANT_SCALE, 'dry rose stays clear of the next bed');
  left.geometry.dispose(); right.geometry.dispose();
}
