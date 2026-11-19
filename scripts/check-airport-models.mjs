// Validate actual meshopt build output, never infer budgets from the source GLB.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { join } from 'node:path';
export async function checkAirportModels(dir) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const buildings = ['terminal', 'tower', 'hangar'].flatMap(name => [[`${name}.glb`, 50000, 600000], [`${name}.lod.glb`, 10000, 150000]]);
  for (const [name, maxTriangles, maxBytes] of [['passenger.glb', 50000, 600000], ['passenger.lod.glb', 10000, 150000], ...buildings]) {
    const path = join(dir, name), doc = await io.read(path), root = doc.getRoot();
    let triangles = 0;
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
      triangles += (primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION').getCount()) / 3;
      if (!primitive.getAttribute('COLOR_0')) throw new Error(`${name}: missing vertex colours`);
    }
    const bytes = statSync(path).size;
    if (triangles > maxTriangles || bytes > maxBytes || root.listTextures().length || root.listAnimations().length)
      throw new Error(`${name}: airport asset budget/format failure (${triangles} triangles, ${bytes} bytes)`);
    if (name.startsWith('passenger') && !root.listMaterials().some(m => m.getName() === 'aircraft-livery-colour')) throw new Error(`${name}: missing separate livery material`);
    for (const node of root.listNodes()) if (!/^[a-z0-9-]+$/.test(node.getName())) throw new Error(`${name}: invalid node name`);
    console.log(`✓ airport ${name}: ${triangles} triangles, ${bytes} bytes, no textures`);
  }
}
