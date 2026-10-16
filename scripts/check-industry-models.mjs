// Enforce BD-216 + BD-217 static asset budgets on the actual meshopt build output.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export async function checkIndustryModels(dir, reportPath) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  // The station and train (BD-217) aren't used yet, so they aren't shipped; whenever they are added back
  // to public/models/industry they're checked against the same budgets.
  const TRAIN = ['train_station', 'locomotive', 'cargo_wagon', 'flower_wagon'];
  const names = ['sawmill', 'brick_kiln', 'glass_workshop', 'warehouse', ...TRAIN.filter((n) => existsSync(join(dir, `${n}.glb`)))];
  const rows = [];
  for (const name of names) for (const lod of [false, true]) {
    const path = join(dir, `${name}${lod ? '.lod' : ''}.glb`), bytes = statSync(path).size;
    const doc = await io.read(path), root = doc.getRoot();
    const triangles = root.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
    const maxTriangles = lod ? 10_000 : name === 'train_station' ? 30_000 : 50_000;
    const maxBytes = lod ? 150_000 : 600_000;
    if (triangles > maxTriangles || bytes > maxBytes || root.listTextures().length) {
      throw new Error(`Industry budget failed: ${name}${lod ? '.lod' : ''}: ${triangles} triangles, ${bytes} bytes, ${root.listTextures().length} textures`);
    }
    for (const node of root.listNodes()) if (node.getMesh() && !/^[a-z0-9-]+$/.test(node.getName())) throw new Error(`Invalid industry node name: ${node.getName()}`);
    rows.push({ name, lod, triangles, bytes, textures: 0 });
  }
  const train = rows.filter((r) => !r.lod && ['locomotive', 'cargo_wagon', 'flower_wagon'].includes(r.name));
  const total = { triangles: train.reduce((n, r) => n + r.triangles, 0), bytes: train.reduce((n, r) => n + r.bytes, 0) };
  if (total.triangles > 50_000 || total.bytes > 600_000) throw new Error(`Train set exceeds BD-217 budget: ${JSON.stringify(total)}`);
  if (reportPath) writeFileSync(reportPath, JSON.stringify({ models: rows, trainTotal: total }, null, 2) + '\n');
  console.log(`✓ industry: all ${rows.length} GLBs within budgets${total.triangles ? `; static train set ${total.triangles} triangles, ${Math.round(total.bytes / 1000)} KB` : ''}`);
  return { models: rows, trainTotal: total };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await checkIndustryModels(resolve(process.argv[2] || 'dist/garden/models/industry'), process.argv[3]);
}
