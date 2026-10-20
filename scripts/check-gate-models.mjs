import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, Matrix4, Triangle, Vector3 } from 'three';
import { statSync } from 'node:fs';
import { join } from 'node:path';

/** Check the shipped bytes, including the full train passage rather than just the opening centre. */
export async function checkGateModels(dir) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const corridor = new Box3(new Vector3(-.45, .08, -2.6), new Vector3(.45, 1.4, 2.6));
  const rows = [];
  for (const level of [1, 2, 3]) for (const lod of [false, true]) {
    const name = `nantianmen-lv${level}${lod ? '.lod' : ''}.glb`;
    const path = join(dir, name), bytes = statSync(path).size, doc = await io.read(path), root = doc.getRoot();
    if (root.listTextures().length) throw new Error(`Gate must use vertex colours: ${name}`);
    let triangles = 0;
    for (const node of root.listNodes()) {
      const matrix = new Matrix4().fromArray(node.getWorldMatrix());
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        const positions = primitive.getAttribute('POSITION'), indices = primitive.getIndices();
        if (!primitive.getAttribute('COLOR_0')) throw new Error(`Missing gate colours: ${name}`);
        const count = indices?.getCount() ?? positions.getCount(); triangles += count / 3;
        for (let i = 0; i < count; i += 3) {
          const points = [0, 1, 2].map((k) => new Vector3().fromArray(positions.getElement(indices ? indices.getScalar(i + k) : i + k, [])).applyMatrix4(matrix));
          if (corridor.intersectsTriangle(new Triangle(...points))) throw new Error(`Train passage blocked: ${name}`);
        }
      }
    }
    if (triangles > (lod ? 8000 : 45000) || bytes > (lod ? 150000 : 600000)) throw new Error(`Gate budget exceeded: ${name}: ${triangles} tris, ${bytes} bytes`);
    rows.push({ name, triangles, bytes });
  }
  console.log(`✓ gate: ${rows.map((r) => `${r.name}: ${r.triangles} triangles, ${r.bytes} bytes`).join('; ')}`);
  return rows;
}
