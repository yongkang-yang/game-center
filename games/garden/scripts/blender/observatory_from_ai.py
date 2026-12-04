"""Clean the Drive-hosted observatory v5 GLB into texture-free, flat-shaded, vertex-colored
full and LOD runtime models fitted to the Lv3 observatory plot.

Usage: .blender-venv/bin/python games/garden/scripts/blender/observatory_from_ai.py work/observatory/observatory_v5.glb
"""
import bpy
import os
import runpy
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[4]
raw = Path(sys.argv[-1])
output = root / 'games/garden/public/models/manor'
output.mkdir(parents=True, exist_ok=True)
sources = root / 'assets/garden/blender/manor'
sources.mkdir(parents=True, exist_ok=True)

sys.argv = ['clean_ai_model.py', str(raw), str(output / 'observatory.glb'), '--fit', '3.1x3.1', '--name', 'observatory']
runpy.run_path(str(root / 'games/garden/scripts/blender/clean_ai_model.py'), run_name='__main__')

def decimate_flat(ratio: float) -> int:
    tris = 0
    for o in [obj for obj in bpy.data.objects if obj.type == 'MESH']:
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new('budget-decimation', 'DECIMATE')
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)
        for p in o.data.polygons:
            p.use_smooth = False
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return tris

full_tris = decimate_flat(0.33)
for m in list(bpy.data.materials):
    if not m.users:
        bpy.data.materials.remove(m)
for im in list(bpy.data.images):
    bpy.data.images.remove(im)
bpy.ops.wm.save_as_mainfile(filepath=str(sources / 'observatory.blend'), compress=True)
bpy.ops.export_scene.gltf(
    filepath=str(output / 'observatory.glb'),
    export_format='GLB',
    export_animations=False,
    export_vertex_color='ACTIVE',
)
lod_tris = decimate_flat(0.23)
bpy.ops.export_scene.gltf(
    filepath=str(output / 'observatory.lod.glb'),
    export_format='GLB',
    export_animations=False,
    export_vertex_color='ACTIVE',
)
print('observatory full:', full_tris, os.path.getsize(output / 'observatory.glb'))
print('observatory lod:', lod_tris, os.path.getsize(output / 'observatory.lod.glb'))
