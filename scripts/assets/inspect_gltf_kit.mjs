// Read-only survey of a folder of third-party glTF/GLB models before anything is imported.
// Prints one JSON line per model: triangles, size on disk, bounding box, materials and the textures they use.
//   node scripts/assets/inspect_gltf_kit.mjs <folder> [out.json]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/core';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

const [dir, out] = process.argv.slice(2);
if (!dir) { console.error('usage: node scripts/assets/inspect_gltf_kit.mjs <folder> [out.json]'); process.exit(1); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const rows = [];
for (const f of readdirSync(dir).sort()) {
  const ext = extname(f).toLowerCase();
  if (ext !== '.gltf' && ext !== '.glb') continue;
  const path = join(dir, f);
  const doc = await io.read(path);
  const root = doc.getRoot();
  let tris = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const idx = prim.getIndices(), pos = prim.getAttribute('POSITION');
    tris += Math.floor((idx ? idx.getCount() : pos.getCount()) / 3);
  }
  const bin = join(dir, basename(f, ext) + '.bin');
  let bytes = statSync(path).size;
  try { bytes += statSync(bin).size; } catch { /* .glb or embedded buffer */ }
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const b = scene ? getBounds(scene) : null;
  const materials = root.listMaterials().map((m) => ({
    name: m.getName(),
    color: m.getBaseColorFactor().map((v) => +v.toFixed(3)),
    baseColorTexture: m.getBaseColorTexture()?.getURI() || null,
    normalTexture: m.getNormalTexture()?.getURI() || null,
    alphaMode: m.getAlphaMode(),
  }));
  const hasVertexColor = root.listMeshes().some((mesh) => mesh.listPrimitives().some((p) => !!p.getAttribute('COLOR_0')));
  rows.push({
    file: f, triangles: tris, bytes,
    size: b ? b.max.map((v, i) => +(v - b.min[i]).toFixed(2)) : null,
    minY: b ? +b.min[1].toFixed(2) : null,
    hasVertexColor, materials,
  });
}
for (const r of rows) console.log(JSON.stringify({ file: r.file, tris: r.triangles, kb: Math.round(r.bytes / 1024), size: r.size, tex: [...new Set(r.materials.flatMap((m) => [m.baseColorTexture, m.normalTexture]).filter(Boolean))] }));
if (out) writeFileSync(out, JSON.stringify(rows, null, 2));
