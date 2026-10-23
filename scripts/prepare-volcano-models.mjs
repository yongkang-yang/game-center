// Derive distributable detail/LOD models from the approved, unchanged BD-227 sources.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { join } from 'node:path';
export async function prepareVolcanoModels(dir) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const files = ['island_base', 'volcano', 'barrel_props', ...[1, 2, 3].flatMap(n => [`mine_lv${n}`, `airship_lv${n}`, `mooring_lv${n}`, `oil_rig_v${n}`])].map(name => `${name}.glb`);
  for (const file of files) {
    for (const lod of [false, true]) {
      const doc = await io.read(join(dir, file));
      const budget = lod ? 7500 : file === 'barrel_props.glb' ? 10000 : 50000;
      const count = () => doc.getRoot().listMeshes().reduce((sum, m) => sum + m.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
      // Flat normals prevent equivalent corners from welding; regenerate facet normals at runtime.
      for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
      await doc.transform(weld());
      if (count() > budget) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: budget / count(), error: .05, lockBorder: false }));
      await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
      const out = join(dir, file.replace('.glb', lod ? '.lod.glb' : '.glb'));
      await io.write(out, doc);
      const bytes = statSync(out).size, tris = count(), cap = lod ? 150000 : file === 'barrel_props.glb' ? 250000 : 600000;
      if (tris > budget || bytes > cap || doc.getRoot().listTextures().length) throw new Error(`${file}: exceeds volcano model budget (${tris} triangles, ${bytes} bytes)`);
      console.log(`  volcano ${file}${lod ? ' LOD' : ''}: ${tris} triangles / ${bytes} bytes`);
    }
  }
}
