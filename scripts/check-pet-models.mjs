// Verify the compressed runtime animal budget, without mutating source files.
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
export async function checkPetModels(directory) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const results = [];
  for (const kind of ['squirrel', 'rabbit', 'orange-cat', 'bird']) for (const lod of [false, true]) {
    const file = `${kind}${lod ? '-lod' : ''}.glb`, path = resolve(directory, file), doc = await io.read(path), root = doc.getRoot();
    const primitives = root.listMeshes().flatMap((m) => m.listPrimitives());
    const triangles = primitives.reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
    const bytes = statSync(path).size;
    if (triangles > (lod ? 10000 : 50000) || bytes > (lod ? 150 : 800) * 1024) throw new Error(`${file} exceeds the animal budget: ${triangles} triangles, ${bytes} bytes`);
    if (root.listTextures().length || root.listSkins().length || root.listAnimations().length) throw new Error(`${file} must be a static vertex-color model`);
    if (primitives.some((p) => !p.getAttribute('COLOR_0') || p.getAttribute('TEXCOORD_0'))) throw new Error(`${file} needs vertex colors and no texture UVs`);
    const bottom = getBounds(root.listScenes()[0]).min[1];
    if (Math.abs(bottom) > .015) throw new Error(`${file} is not grounded: ${bottom}`);
    results.push({ file, triangles, bytes });
  }
  console.log('✓ pets:', JSON.stringify(results));
  return results;
}
if (process.argv[1]?.endsWith('/check-pet-models.mjs')) await checkPetModels(process.argv[2] ?? 'dist/garden/models/pets');
