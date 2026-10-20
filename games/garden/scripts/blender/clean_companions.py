"""Rebuild BD-188 user-supplied Hunyuan animals using the existing vertex-color pipeline.

Usage: .blender-venv/bin/python games/garden/scripts/blender/clean_companions.py <source-dir>
Raw sources are excluded from Git; source-manifest.json records their hashes and Drive IDs.
The source exports face +Z. Runtime movement is code-driven; no skeleton is invented.
"""
import json
from pathlib import Path
import runpy
import sys
import bpy

root = Path(__file__).resolve().parents[4]
source = Path(sys.argv[-1]).resolve()
out = root / 'games/garden/public/models/pets'
out.mkdir(parents=True, exist_ok=True)
blends = root / 'assets/garden/blender/pets'
blends.mkdir(parents=True, exist_ok=True)
for kind, height in [('squirrel', .65), ('rabbit', .65), ('orange-cat', .8), ('bird', .32)]:
    path = out / f'{kind}.glb'
    sys.argv = ['clean_ai_model.py', str(source / f'{kind}.glb'), str(path), '--height', str(height), '--name', kind]
    runpy.run_path(str(Path(__file__).with_name('clean_ai_model.py')), run_name='__main__')
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    for o in bpy.data.objects: o.select_set(o == mesh)
    def simplify(ratio):
        modifier = mesh.modifiers.new('budget-decimation', 'DECIMATE')
        modifier.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        for p in mesh.data.polygons: p.use_smooth = False
    simplify(.36)
    # Remove orphan image/material datablocks from the cleaned authoring source too.
    for material in list(bpy.data.materials):
        if material.users == 0: bpy.data.materials.remove(material)
    bpy.ops.wm.save_as_mainfile(filepath=str(blends / f'{kind}.blend'), compress=True)
    def export(path):
        bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                                  export_animations=False, export_vertex_color='ACTIVE')
        print(json.dumps({'file': path.name, 'triangles': sum(len(p.vertices) - 2 for p in mesh.data.polygons), 'bytes': path.stat().st_size}))
    export(path)
    simplify(.22)
    export(out / f'{kind}-lod.glb')
