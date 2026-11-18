import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { join } from 'node:path';
import { statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function checkSnowModels(directory) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const names = ['island_base', 'mountain', ...[1, 2, 3].flatMap(n => [`mine_lv${n}`, `station_lv${n}`, `gondola_lv${n}`])];
  const result = [];
  for (const name of names) for (const lod of [false, true]) {
    const file = `${name}${lod ? '.lod' : ''}.glb`, path = join(directory, file), doc = await io.read(path);
    const triangles = doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((v, p) => v + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
    const bytes = statSync(path).size, maxBytes = lod ? 150000 : name.startsWith('gondola') ? 250000 : 600000;
    const maxTriangles = lod ? 10000 : name.startsWith('gondola') ? 20000 : 50000;
    if (triangles > maxTriangles || bytes > maxBytes || doc.getRoot().listTextures().length) throw new Error(`Snow asset budget exceeded: ${file} (${triangles} triangles, ${bytes} bytes)`);
    result.push({ file, triangles, bytes });
  }
  console.log(`✓ snow: ${result.length} texture-free detail/LOD files passed per-asset budgets`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await checkSnowModels(process.argv[2] ?? 'games/garden/public/models/snow');
}
