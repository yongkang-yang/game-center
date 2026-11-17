"""Clean the 15 approved BD229 source models without authoring replacement geometry.

Run with .blender-venv/bin/python after restoring the central manifest's source paths.
"""
from pathlib import Path
import hashlib
import json
import runpy
import shutil
import subprocess
import sys

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[4]
OUTPUT = ROOT / 'games/garden/public/models/tropical'
BLENDS = ROOT / 'assets/garden/blender/tropical'
PREVIEW = ROOT / 'work/tropical-preview-input'
for path in [OUTPUT, BLENDS, PREVIEW]:
    path.mkdir(parents=True, exist_ok=True)
sources = [s for s in json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())['files']
           if s['used_by'] == 'games/garden/scripts/blender/tropical_from_ai.py']
if len(sources) != 15:
    raise ValueError('Expected the 15 archived tropical source models')
for source in sources:
    raw = ROOT / source['path']
    if raw.stat().st_size != source['bytes'] or hashlib.sha256(raw.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError(f'{raw.name}: checksum/size mismatch')
report = []
for source in sources:
    name = Path(source['path']).name.removeprefix('BD229_i4_').removesuffix('.glb').lower()
    fit = ('12x12' if name == 'island_base' else '6x5' if name == 'jungle_hill' else '4.2x4.8' if name == 'plane_base'
           else '.8x1.2' if name == 'plane_cargopod' else '3x3.6' if name == 'plane_engine' else '2.4x1.4' if name == 'cargo_dock'
           else '2.5x2.3' if name.startswith('depot') else '2.4x2.2')
    sys.argv = ['clean_ai_model.py', str(ROOT / source['path']), str(OUTPUT / f'{name}.glb'), '--fit', fit, '--name', f'tropical-{name.replace("_", "-")}']
    runpy.run_path(str(ROOT / 'games/garden/scripts/blender/clean_ai_model.py'), run_name='__main__')
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    budget = 30000 if name in ['island_base', 'jungle_hill'] else 18000 if name == 'plane_base' else 8000 if name.startswith('plane') else 20000
    modifier = mesh.modifiers.new('tropical-detail-budget', 'DECIMATE'); modifier.ratio = min(1, budget / triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for p in mesh.data.polygons:
        p.use_smooth = False
    for material in list(bpy.data.materials):
        if not material.users:
            bpy.data.materials.remove(material)
    for image in list(bpy.data.images):
        bpy.data.images.remove(image)
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    row = {'name': name, 'triangles': triangles, 'fit': fit, 'dimensions_blender': list(mesh.dimensions)}
    if name == 'island_base':
        tree = BVHTree.FromPolygons([v.co for v in mesh.data.vertices], [p.vertices[:] for p in mesh.data.polygons])
        heights = []
        for x in np.linspace(-4, 4, 9):
            for z in np.linspace(-3, 3, 7):
                hit = tree.ray_cast((float(x), float(-z), 100), (0, 0, -1))[0]
                if hit:
                    heights.append(hit.z)
        row['deck'] = float(np.median(heights)); row['pads'] = {}
        for pad, x, z in [('seed', -3, 1.2), ('herb', 2.5, 1.2), ('depot', 3, -2.2), ('jungle', -2, -2.5), ('runway', 0, 4.6)]:
            hit = tree.ray_cast((x, -z, 100), (0, 0, -1))[0]
            row['pads'][pad] = float(hit.z - row['deck']) if hit else 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLENDS / f'{name}.blend'), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE')
    shutil.copy2(OUTPUT / f'{name}.glb', PREVIEW / f'{name}.glb')
    lod = mesh.modifiers.new('tropical-lod-budget', 'DECIMATE')
    lod_budget = 4000 if name == 'plane_base' else 2000 if name == 'plane_cargopod' else 3000 if name == 'plane_engine' else 7500
    lod.ratio = min(1, lod_budget / triangles); bpy.ops.object.modifier_apply(modifier=lod.name)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.lod.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE')
    report.append(row)
subprocess.run(['node', '--input-type=module', '-e',
    "import { packSnowModels } from './scripts/prepare-snow-models.mjs'; await packSnowModels('games/garden/public/models/tropical');"], cwd=ROOT, check=True)
(ROOT / 'work/tropical-source/cleaned.json').write_text(json.dumps(report, indent=2) + '\n')
