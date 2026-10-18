// Write work/industry-stage/source-manifest.json for the textured industry rebuild: the verified source
// hash and size, the triangle counts actually produced, and the texture sizes. Run after
// clean_industry_textured.py (and align_train.py --textured), before import-industry-models.mjs.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const triangles = async (f) => (await io.read(f)).getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const fit = { sawmill: [3.5, 3.1], brick_kiln: [3.0, 2.9], glass_workshop: [3.2, 2.9], warehouse: [2.2, 2.7], train_station: [3.4, 2.6], locomotive: [1.2, 2.8], cargo_wagon: [1.2, 2.1], flower_wagon: [1.2, 2.1] };
const aligned = new Set(['train_station', 'locomotive', 'cargo_wagon', 'flower_wagon']);
const assets = [];
for (const name of Object.keys(fit)) {
  const src = readFileSync(`assets/garden/blender/industry/source/${name}.glb`);
  const out = aligned.has(name) ? 'work/train-aligned' : `work/industry-cleaned-${name}`;
  assets.push({ name, sourceSha256: createHash('sha256').update(src).digest('hex'), sourceBytes: src.length,
    triangles: { main: await triangles(`${out}/${name}.glb`), lod: await triangles(`${out}/${name}.lod.glb`) }, fit: fit[name],
    texture: name === 'train_station' ? [1024, 512] : aligned.has(name) ? [512, 256] : [1024, 512],
    pipeline: 'clean_industry_textured.py' + (aligned.has(name) ? ' + align_train.py --textured' : '') });
}
writeFileSync('work/industry-stage/source-manifest.json', JSON.stringify({ sourceFolder: 'https://drive.google.com/drive/folders/1Aj7CGdseytl2oguDRgZ1czFvl5_Y17lU', assets }, null, 2) + '\n');
console.log(assets.map((a) => `${a.name} ${a.triangles.main}/${a.triangles.lod}`).join('  '));
