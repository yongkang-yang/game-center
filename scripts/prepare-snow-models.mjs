import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Reconstruct flat normals in Three.js; welding after stripping normals preserves the source silhouette. */
export async function prepareSnowModel(doc) {
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) p.setAttribute('NORMAL', null);
  await doc.transform(weld());
}
export async function packSnowModels(directory, selectedFiles) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  for (const file of readdirSync(directory).filter(f => f.endsWith('.glb') && (!selectedFiles || selectedFiles.includes(f)))) {
    const path = join(directory, file), doc = await io.read(path);
    if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')) continue;
    await prepareSnowModel(doc);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 12 }));
    await io.write(path, doc);
  }
}
