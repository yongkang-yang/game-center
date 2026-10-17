// Budget/format checks on actual meshopt output, alongside the existing industry checks.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

export async function checkLighthouseModels(dir) {
  const names = ['lighthouse.glb', 'lighthouse-lod.glb'];
  // The supplied tower is now installed. Runtime still has a network-failure fallback, but a build
  // must never silently omit both committed exports and ship that placeholder as the finished asset.
  if (!names.some((name) => existsSync(join(dir, name)))) {
    throw new Error('Missing supplied lighthouse exports');
  }
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const rows = [];
  for (const [i, name] of names.entries()) {
    const path = join(dir, name), bytes = statSync(path).size;
    const doc = await io.read(path), root = doc.getRoot();
    let triangles = 0, whiteShaftFaces = 0, warmWindowFaces = 0, warmBackWindowFaces = 0;
    for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
      triangles += (primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION').getCount()) / 3;
      const colours = primitive.getAttribute('COLOR_0'), positions = primitive.getAttribute('POSITION');
      if (!colours) throw new Error(`Lighthouse needs vertex colours: ${name}`);
      const indices = primitive.getIndices(), count = indices?.getCount() ?? positions.getCount();
      const matrix = root.listNodes().find((n) => n.getMesh() === mesh).getWorldMatrix();
      for (let j = 0; j < count; j += 3) {
        const corners = [0, 1, 2].map((k) => indices ? indices.getScalar(j + k) : j + k);
        const points = corners.map((k) => {
          const p = positions.getElement(k, []);
          return [0, 1, 2].map((a) => matrix[a] * p[0] + matrix[4 + a] * p[1] + matrix[8 + a] * p[2] + matrix[12 + a]);
        });
        const face = corners.map((k) => colours.getElement(k, []));
        if (face.some((c) => c.slice(0, 3).some((v, k) => Math.abs(v - face[0][k]) > .003)))
          throw new Error(`Lighthouse face colours must be flat: ${name}`);
        const [x, y, z] = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / 3);
        if (y > 1.5 && y < 3.25 && Math.abs(x) < .18 && z > .35 &&
            face.every((c) => c[0] > .7 && c[1] > .35 && c[2] < .16)) warmWindowFaces++;
        if (y > 2.65 && y < 3.25 && Math.abs(x) < .18 && z < -.35 &&
            face.every((c) => c[0] > .7 && c[1] > .35 && c[2] < .16)) warmBackWindowFaces++;
        // Broad shaft, excluding the door and front/back windows. Check actual linear COLOR_0,
        // so a texture rebake or the old dark LOD override cannot quietly return.
        if (y > 1.5 && y < 3.65 && (Math.abs(z) < .25 || Math.abs(x) > .35)) {
          whiteShaftFaces++;
          if (face.some((c) => c.slice(0, 3).some((v, k) => Math.abs(v - [.82, .79, .72][k]) > .012)))
            throw new Error(`Lighthouse shaft must stay clean warm white: ${name}`);
        }
      }
    }
    const marker = root.listNodes().find((n) => n.getName() === 'lighthouse-lamp-anchor');
    if (!marker) throw new Error(`Missing lamp anchor: ${name}`);
    if (!root.listMaterials().some((m) => m.getName() === 'lighthouse-lantern-colour')) throw new Error(`Missing controllable lantern panes: ${name}`);
    const anchor = marker.getWorldTranslation();
    if (anchor.some((v, k) => Math.abs(v - [0, 4.3, -.05][k]) > 1e-5)) throw new Error(`Invalid lamp anchor: ${name}`);
    if (triangles > (i ? 10000 : 50000) || bytes > (i ? 150000 : 600000) || root.listTextures().length)
      throw new Error(`Lighthouse budget failed: ${name}, ${triangles} triangles, ${bytes} bytes, ${root.listTextures().length} textures`);
    for (const node of root.listNodes()) if (!/^[a-z0-9-]+$/.test(node.getName())) throw new Error(`Invalid lighthouse node: ${node.getName()}`);
    if (whiteShaftFaces < 20) throw new Error(`Missing verified white shaft: ${name}`);
    if (warmWindowFaces < 3 || warmBackWindowFaces < 3) throw new Error(`Missing warm gold tower windows: ${name}`);
    rows.push({ name, bytes, triangles, anchor, whiteShaftFaces, warmWindowFaces, warmBackWindowFaces });
  }
  if (rows[0].anchor.some((x, i) => Math.abs(x - rows[1].anchor[i]) > 1e-5)) throw new Error('Lighthouse LOD anchors must match');
  console.log(`✓ lighthouse: ${rows.map((r) => `${r.name}: ${r.triangles} triangles, ${r.bytes} bytes`).join('; ')}`);
  return rows;
}
