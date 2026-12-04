"""Clean and export the archived beach port Lv3 model and its distant variant."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

import bpy

ROOT = Path(__file__).resolve().parents[4]
manifest = json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())
source = next(row for row in manifest['files'] if row['used_by'] == Path(__file__).relative_to(ROOT).as_posix())
raw = ROOT / source['path']
if raw.stat().st_size != source['bytes'] or hashlib.sha256(raw.read_bytes()).hexdigest() != source['sha256']:
    raise ValueError(f'{raw.name}: source checksum or size mismatch')

models = ROOT / 'games/garden/public/models/beach'
blends = ROOT / 'assets/garden/blender/beach'
models.mkdir(parents=True, exist_ok=True)
blends.mkdir(parents=True, exist_ok=True)
main = models / 'port-lv3.glb'
sys.argv = ['clean_ai_model.py', str(raw), str(main), '--fit', '2.8x2.7', '--stretch-y', '1.17', '--name', 'beach-port-lv3']
runpy.run_path(str(Path(__file__).with_name('clean_ai_model.py')), run_name='__main__')

mesh = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH')
bpy.context.view_layer.objects.active = mesh
mesh.data.name = 'beach-port-lv3'

# Lift the source's baked occlusion without flattening the differences between oak and painted trim.
for sample in mesh.data.color_attributes.active_color.data:
    red, green, blue, alpha = sample.color
    sample.color = (
        min(1.0, 0.024 + 1.07 * red ** 0.72),
        min(1.0, 0.022 + 1.04 * green ** 0.72),
        min(1.0, 0.020 + blue ** 0.72),
        alpha,
    )


def decimate(target):
    triangles = sum(len(face.vertices) - 2 for face in mesh.data.polygons)
    if triangles > target:
        modifier = mesh.modifiers.new('triangle-budget', 'DECIMATE')
        modifier.ratio = target / triangles
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def export(path):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', export_animations=False,
                              export_normals=False, export_vertex_color='ACTIVE')


decimate(16000)
for face in mesh.data.polygons:
    face.use_smooth = False
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(blends / 'port-lv3.blend'), compress=True)
export(main)
decimate(4000)
export(models / 'port-lv3.lod.glb')
