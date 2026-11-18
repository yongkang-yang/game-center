"""Clean the approved DUET-14 terminal and tower; reuse their supplied source geometry.

Download originals to the central manifest paths before running with .blender-venv/bin/python.
"""
from pathlib import Path
import hashlib
import json
import runpy
import shutil
import subprocess
import sys

import bpy

ROOT = Path(__file__).resolve().parents[4]
OUTPUT = ROOT / 'games/garden/public/models/airport'
BLENDS = ROOT / 'assets/garden/blender/airport'
BLENDS.mkdir(parents=True, exist_ok=True)
PREVIEW = ROOT / 'work/airport-preview-input'
PREVIEW.mkdir(parents=True, exist_ok=True)
sources = json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())['files']
sources = [s for s in sources if s['used_by'] == 'games/garden/scripts/blender/airport_buildings_from_ai.py']
if len(sources) != 2:
    raise ValueError('Expected exactly two approved airport-building originals')
for source in sources:
    raw = ROOT / source['path']
    if raw.stat().st_size != source['bytes'] or hashlib.sha256(raw.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError(f'{raw.name}: source checksum or size mismatch')
report = []
for source in sources:
    name = 'terminal' if 'terminal' in source['path'] else 'tower'
    fit = '4.8x2.4' if name == 'terminal' else '1.5x1.5'
    sys.argv = ['clean_ai_model.py', str(ROOT / source['path']), str(OUTPUT / f'{name}.glb'), '--fit', fit, '--name', f'airport-{name}']
    runpy.run_path(str(ROOT / 'games/garden/scripts/blender/clean_ai_model.py'), run_name='__main__')
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    modifier = mesh.modifiers.new('airport-detail-budget', 'DECIMATE'); modifier.ratio = min(1, 22000 / triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for p in mesh.data.polygons:
        p.use_smooth = False
    for material in list(bpy.data.materials):
        if not material.users:
            bpy.data.materials.remove(material)
    for image in list(bpy.data.images):
        bpy.data.images.remove(image)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLENDS / f'{name}.blend'), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE')
    shutil.copy2(OUTPUT / f'{name}.glb', PREVIEW / f'{name}.glb')
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    modifier = mesh.modifiers.new('airport-lod-budget', 'DECIMATE'); modifier.ratio = min(1, 7500 / triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.lod.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE')
    report.append({'name': name, 'dimensions_blender': list(mesh.dimensions), 'detail_triangles': triangles})
subprocess.run(['node', '--input-type=module', '-e',
    "import { packSnowModels } from './scripts/prepare-snow-models.mjs'; await packSnowModels('games/garden/public/models/airport', ['terminal.glb','terminal.lod.glb','tower.glb','tower.lod.glb']);"], cwd=ROOT, check=True)
(ROOT / 'work/airport-source/cleaned.json').write_text(json.dumps(report, indent=2) + '\n')
