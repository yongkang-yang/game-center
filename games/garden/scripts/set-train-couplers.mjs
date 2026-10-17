// Moves the coupler anchors of the committed train GLBs (main and LOD) and train-spec.json to the values in
// COUPLERS, so the cars run close together. Geometry is untouched; only the two empty anchor nodes move.
//   node games/garden/scripts/set-train-couplers.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { readFileSync, writeFileSync } from 'node:fs';

// Coupler distance from the car's centre: just past each body's measured ends (locomotive ±1.14,
// cargo wagon ±0.87, flower wagon +0.89/-0.99), leaving a 0.13-0.23 m gap between cars.
export const COUPLERS = { locomotive: 1.22, cargo_wagon: 0.95, flower_wagon: 1.04 };

const dir = 'games/garden/public/models/industry';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
for (const [name, z] of Object.entries(COUPLERS)) {
  for (const lod of ['', '.lod']) {
    const path = `${dir}/${name}${lod}.glb`, doc = await io.read(path);
    for (const node of doc.getRoot().listNodes()) {
      if (node.getName() === 'coupler-front') node.setTranslation([0, 0.32, z]);
      if (node.getName() === 'coupler-rear') node.setTranslation([0, 0.32, -z]);
    }
    await io.write(path, doc);
    console.log(`${path}: couplers at ±${z}`);
  }
}
const specPath = `${dir}/train-spec.json`, spec = JSON.parse(readFileSync(specPath, 'utf8'));
for (const row of spec.assets) if (row.name in COUPLERS) { const z = COUPLERS[row.name]; row.couplerFront = [0, 0.32, z]; row.couplerRear = [0, 0.32, -z]; }
writeFileSync(specPath, JSON.stringify(spec, null, 2) + '\n');
console.log(`${specPath}: updated`);
