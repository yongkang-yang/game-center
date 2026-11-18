import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function checkTropicalModels(directory) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const names = ['island_base', 'jungle_hill', 'plane_base', 'plane_cargopod', 'plane_engine', 'cargo_dock', ...[1, 2, 3].flatMap(n => [`seed_lv${n}`, `herb_lv${n}`, `depot_lv${n}`])];
  const result = [];
  for (const name of names) for (const lod of [false, true]) {
    const file = `${name}${lod ? '.lod' : ''}.glb`, path = join(directory, file), doc = await io.read(path), root = doc.getRoot();
    const triangles = root.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
    const bytes = statSync(path).size;
    if (triangles > (lod ? 10000 : 50000) || bytes > (lod ? 150000 : 600000) || root.listTextures().length || root.listAnimations().length) throw new Error(`${file}: tropical budget/format failure`);
    for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (!p.getAttribute('COLOR_0')) throw new Error(`${file}: missing vertex color`);
    result.push({ name, file, triangles, bytes, lod });
  }
  for (const lod of [false, true]) {
    const modules = result.filter(r => r.lod === lod && r.name.startsWith('plane_'));
    if (modules.reduce((n, r) => n + r.triangles, 0) > (lod ? 10000 : 50000) || modules.reduce((n, r) => n + r.bytes, 0) > (lod ? 150000 : 600000)) throw new Error('Combined freighter module budget exceeded');
  }
  console.log(`✓ tropical: ${result.length} texture-free detail/LOD files and combined freighter budgets passed`);
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkTropicalModels(process.argv[2] ?? 'games/garden/public/models/tropical');
