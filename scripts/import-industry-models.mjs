// Compress supplied, cleaned route-C models before they enter public/models.
// Source .blend files remain in assets/garden/blender/industry; raw GLBs stay in work/.
// User requested repository-ready files within the issue's byte budgets.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { checkIndustryModels } from './check-industry-models.mjs';
const src = resolve(process.argv[2] || 'work/industry-cleaned');
const out = resolve(process.argv[3] || 'games/garden/public/models/industry');
await mkdir(out, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const file of await readdir(src)) {
  if (!file.endsWith('.glb')) continue;
  const doc = await io.read(join(src, file));
  // Keep animation pivots stable: quantization may recenter mesh nodes, especially LOD.
  // Put the quantized geometry below a mesh-less pivot, which retains the measured rail interface.
  for (const node of doc.getRoot().listNodes()) if (/^wheel-(left|right)-[0-9]+$/.test(node.getName()) && node.getMesh()) {
    const shape = doc.createNode('rolling-shape-' + node.getName().slice(6)).setMesh(node.getMesh());
    node.setMesh(null).addChild(shape);
  }
  // the train split writes one vertex per face corner: weld shared corners back before compressing
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await writeFile(join(out, file), await io.writeBinary(doc));
}
await copyFile(join(src, 'source-manifest.json'), join(out, 'source-manifest.json'));
await checkIndustryModels(out, join(out, 'budgets.json'));
