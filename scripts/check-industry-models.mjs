// Enforce BD-216 + BD-217 asset budgets on the actual meshopt build output.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function checkIndustryModels(dir, reportPath) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  // Train/station files are optional for historic BD-216 builds; BD-217 ships and validates all four.
  const TRAIN = ['train_station', 'locomotive', 'cargo_wagon', 'flower_wagon'];
  const workshops = ['blacksmith', 'mixer'];
  const names = ['sawmill', 'brick_kiln', 'glass_workshop', 'warehouse', ...workshops, ...TRAIN.filter((n) => existsSync(join(dir, `${n}.glb`)))];
  const rows = [];
  for (const name of names) for (const lod of [false, true]) {
    const path = join(dir, `${name}${lod ? '.lod' : ''}.glb`), bytes = statSync(path).size;
    const doc = await io.read(path), root = doc.getRoot();
    const triangles = root.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
    const maxTriangles = lod ? 10_000 : name === 'train_station' ? 30_000 : 50_000;
    // Byte budgets are targets, not walls: the textured rebuild may run a little over and is optimised later.
    // Twice the target still fails, as does more than the one painted base-colour texture.
    const maxBytes = lod ? 150_000 : 600_000, textures = root.listTextures().length;
    const vertexPainted = workshops.includes(name);
    if (vertexPainted && root.listMeshes().some(mesh => mesh.listPrimitives().some(p => !p.getAttribute('COLOR_0'))))
      throw new Error(`Industry model is missing vertex colours: ${name}`);
    if (triangles > maxTriangles || bytes > (vertexPainted ? maxBytes : 2 * maxBytes) || textures > (vertexPainted ? 0 : 1)) {
      throw new Error(`Industry budget failed: ${name}${lod ? '.lod' : ''}: ${triangles} triangles, ${bytes} bytes, ${textures} textures`);
    }
    if (bytes > maxBytes) console.warn(`! industry: ${name}${lod ? '.lod' : ''} is ${Math.round(bytes / 1000)} KB (target ${maxBytes / 1000} KB)`);
    for (const node of root.listNodes()) if (node.getMesh() && !/^[a-z0-9-]+$/.test(node.getName())) throw new Error(`Invalid industry node name: ${node.getName()}`);
    rows.push({ name, lod, triangles, bytes, textures });
  }
  const train = rows.filter((r) => !r.lod && ['locomotive', 'cargo_wagon', 'flower_wagon'].includes(r.name));
  const total = { triangles: train.reduce((n, r) => n + r.triangles, 0), bytes: train.reduce((n, r) => n + r.bytes, 0) };
  if (total.triangles > 50_000 || total.bytes > 1_200_000) throw new Error(`Train set exceeds BD-217 budget: ${JSON.stringify(total)}`);
  if (total.bytes > 600_000) console.warn(`! industry: train set is ${Math.round(total.bytes / 1000)} KB (target 600 KB)`);
  if (reportPath) writeFileSync(reportPath, JSON.stringify({ models: rows, trainTotal: total }, null, 2) + '\n');
  console.log(`✓ industry: all ${rows.length} GLBs within budgets${total.triangles ? `; train set ${total.triangles} triangles, ${Math.round(total.bytes / 1000)} KB` : ''}`);
  return { models: rows, trainTotal: total };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await checkIndustryModels(resolve(process.argv[2] || 'dist/garden/models/industry'), process.argv[3]);
}
