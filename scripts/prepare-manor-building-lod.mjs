// Rebuild the distant manor from the approved shell. Protect painted window
// frames and roof tiles as well as silhouette when choosing edge collapses.
import { NodeIO } from '@gltf-transform/core';
import { compactPrimitive, prune, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';

const manor = new URL('../games/garden/public/models/manor/', import.meta.url);
const io = new NodeIO();
const name = process.argv[2];
if (!['cottage-lv3', 'cottage-guest', 'woodshop'].includes(name)) throw new Error('Expected a manor building name');
const doc = await io.read(fileURLToPath(new URL(`${name}.glb`, manor)));
const [primitive] = doc.getRoot().listMeshes()[0].listPrimitives();
// Hard face normals split almost every corner. The renderer shades this LOD
// per face, so vertices with the same position and paint can share an index.
primitive.setAttribute('NORMAL', null);
await doc.transform(weld());
await MeshoptSimplifier.ready;
const [indices] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(primitive.getIndices().getArray()),
  primitive.getAttribute('POSITION').getArray(), 3,
  primitive.getAttribute('COLOR_0').getArray(), 3,
  [.55, .65, .45], null, 8500 * 3, 1, ['Permissive'],
);
primitive.getIndices().setArray(indices);
compactPrimitive(primitive);
await doc.transform(prune());
await io.write(fileURLToPath(new URL(`${name}.lod.glb`, manor)), doc);
