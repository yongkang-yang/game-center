"""Clean the three supplied BD-227 mines without generating replacement geometry.

Usage: blender --background --python volcano_mines_from_ai.py -- SOURCE_DIRECTORY
The tracked source manifest records each concatenated Drive GLB's SHA-256.
Raw sources and previews remain outside the repository. No .blend is exported.
"""
import hashlib
import json
from pathlib import Path
import runpy
import sys

import bpy

ROOT = Path(__file__).resolve().parents[4]
SOURCE = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
OUTPUT = ROOT / 'games/garden/public/models/island'
OUTPUT.mkdir(parents=True, exist_ok=True)
MANIFEST = json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())

for level in (1, 2, 3):
    name = f'mine_lv{level}'
    raw = SOURCE / f'{name}.glb'
    metadata = next(item for item in MANIFEST['files']
                    if item['path'] == f'work/volcano-source/{name}.glb')
    if hashlib.sha256(raw.read_bytes()).hexdigest() != metadata['sha256']:
        raise ValueError(f'{name}: source checksum mismatch')
    sys.argv = ['clean_ai_model.py', str(raw), str(OUTPUT / f'{name}.glb'),
                '--fit', '3.2x3.5', '--name', f'volcano-mine-lv{level}']
    runpy.run_path(str(ROOT / 'games/garden/scripts/blender/clean_ai_model.py'), run_name='__main__')
    mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    modifier = mesh.modifiers.new('mine-budget', 'DECIMATE')
    modifier.ratio = 0.6
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for polygon in mesh.data.polygons:
        polygon.use_smooth = False
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.glb'), export_format='GLB',
                              export_animations=False, export_vertex_color='ACTIVE')
