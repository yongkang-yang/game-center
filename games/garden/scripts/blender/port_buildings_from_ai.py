"""Clean the user-supplied DUET-42 workshops and DUET-14 hangar.

Keep the archived originals at their manifest paths, then run this file with
.blender-venv/bin/python. The production build meshopt-compresses the GLBs.
"""
import hashlib
import json
from pathlib import Path
import runpy
import sys

import bpy


ROOT = Path(__file__).resolve().parents[4]
SCRIPT = Path(__file__).relative_to(ROOT).as_posix()
BUILDINGS = {
    'blacksmith': ('industry', '2.8x2.5'),
    'mixer': ('industry', '2.8x2.5'),
    'hangar': ('airport', '4.45x2.8'),
}

manifest = json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())
sources = {Path(row['path']).stem.split('_')[1]: row
           for row in manifest['files'] if row['used_by'] == SCRIPT}
if sources.keys() != BUILDINGS.keys():
    raise ValueError('Expected the two workshop originals and the hangar original')

for source in sources.values():
    raw = ROOT / source['path']
    if raw.stat().st_size != source['bytes'] or hashlib.sha256(raw.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError(f'{raw.name}: source checksum or size mismatch')


def decimate(mesh, target):
    triangles = sum(len(face.vertices) - 2 for face in mesh.data.polygons)
    if triangles > target:
        modifier = mesh.modifiers.new('triangle-budget', 'DECIMATE')
        modifier.ratio = target / triangles
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def export(path):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB',
                              export_animations=False, export_normals=False, export_vertex_color='ACTIVE')


for name, (region, footprint) in BUILDINGS.items():
    models = ROOT / 'games/garden/public/models' / region
    blends = ROOT / 'assets/garden/blender' / region
    detail = models / f'{name}.glb'
    node = f'{region}-{name}'
    sys.argv = ['clean_ai_model.py', str(ROOT / sources[name]['path']), str(detail),
                '--fit', footprint, '--name', node]
    runpy.run_path(str(Path(__file__).with_name('clean_ai_model.py')), run_name='__main__')
    mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH')
    mesh.data.name = node
    bpy.context.view_layer.objects.active = mesh
    decimate(mesh, 22000)
    for face in mesh.data.polygons:
        face.use_smooth = False
    for material in list(bpy.data.materials):
        if not material.users:
            bpy.data.materials.remove(material)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blends / f'{name}.blend'), compress=True)
    export(detail)
    decimate(mesh, 6500)
    export(models / f'{name}.lod.glb')
