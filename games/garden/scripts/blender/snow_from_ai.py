"""Clean the approved BD-228 models; never author replacement source geometry.

Run with .blender-venv/bin/python snow_from_ai.py [work/snow-source].
Original sources stay ignored and are verified against the central source manifest.
Textures become vertex colors; exported detail and LOD GLBs are texture-free.
"""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import sys
import subprocess

ROOT = Path(__file__).resolve().parents[4]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', nargs='?', default=str(ROOT / 'work/snow-source'))
parser.add_argument('--check-sources', action='store_true', help='Verify archived input files without exporting models')
args = parser.parse_args()
SOURCE = Path(args.source).resolve()
manifest = json.loads((ROOT / 'assets/garden/source-manifest.json').read_text())
MANIFEST = [item for item in manifest['files'] if item['used_by'] == 'games/garden/scripts/blender/snow_from_ai.py']
if len(MANIFEST) != 11:
    raise ValueError('Expected all 11 approved snow sources in the central manifest')
for item in MANIFEST:
    raw = SOURCE / Path(item['path']).name
    if raw.stat().st_size != item['bytes'] or hashlib.sha256(raw.read_bytes()).hexdigest() != item['sha256']:
        raise ValueError(f'{raw.name}: source checksum/size mismatch')
if args.check_sources:
    print('Verified 11 archived snow sources against the central manifest')
    raise SystemExit(0)

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

OUTPUT = ROOT / 'games/garden/public/models/snow'
BLENDS = ROOT / 'assets/garden/blender/snow'
OUTPUT.mkdir(parents=True, exist_ok=True)
BLENDS.mkdir(parents=True, exist_ok=True)
REPORT = []

for item in MANIFEST:
    filename = Path(item['path']).name
    name = filename.removeprefix('BD228_i3_').removesuffix('.glb').lower()
    raw = SOURCE / filename
    fit = '20x20' if name == 'island_base' else '11x9' if name == 'mountain' else '3.5x3.5' if name.startswith('mine') else '3.6x3.4' if name.startswith('station') else '1.8x1.8'
    sys.argv = ['clean_ai_model.py', str(raw), str(OUTPUT / f'{name}.glb'),
                '--fit', fit, '--name', f'snow-{name.replace("_", "-")}']
    runpy.run_path(str(ROOT / 'games/garden/scripts/blender/clean_ai_model.py'), run_name='__main__')
    mesh = next(obj for obj in bpy.data.objects if obj.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    budget = 12000 if name.startswith('gondola') else 22000 if name.startswith('station') else 18000 if name.startswith('mine') else 30000
    modifier = mesh.modifiers.new('snow-budget', 'DECIMATE')
    modifier.ratio = min(1, budget / triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for p in mesh.data.polygons:
        p.use_smooth = False
    for material in list(bpy.data.materials):
        if not material.users:
            bpy.data.materials.remove(material)
    for image in list(bpy.data.images):
        bpy.data.images.remove(image)
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    row = {'name': name, 'triangles': triangles, 'fit': fit}
    if name == 'island_base':
        # Sample the supplied snow deck instead of guessing that the source origin is its surface.
        tree = BVHTree.FromPolygons([v.co for v in mesh.data.vertices], [p.vertices[:] for p in mesh.data.polygons])
        heights = []
        for x in np.linspace(-5, 5, 11):
            for z in np.linspace(-4, 4, 9):
                hit = tree.ray_cast((float(x), float(-z), 100), (0, 0, -1))[0]
                if hit:
                    heights.append(hit.z)
        row['deck'] = float(np.median(heights))
        row['pads'] = {}
        for pad, x, z in [('mine', -4, 2), ('station', 4, 3), ('mountain', -1, -3)]:
            hit = tree.ray_cast((x, -z, 100), (0, 0, -1))[0]
            row['pads'][pad] = float(hit.z - row['deck']) if hit else 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLENDS / f'{name}.blend'), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.glb'), export_format='GLB',
                              export_animations=False, export_vertex_color='ACTIVE')
    lod = mesh.modifiers.new('snow-distant-lod', 'DECIMATE')
    lod.ratio = min(1, (6000 if name.startswith('gondola') else 7500) / triangles)
    bpy.ops.object.modifier_apply(modifier=lod.name)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{name}.lod.glb'), export_format='GLB',
                              export_animations=False, export_vertex_color='ACTIVE')
    REPORT.append(row)

(SOURCE / 'cleaned.json').write_text(json.dumps(REPORT, indent=2) + '\n')
print(json.dumps(REPORT, indent=2))

# Generate compact, reproducible repository runtime files as part of the same cleanup pipeline.
subprocess.run(['node', '--input-type=module', '-e',
    "import { packSnowModels } from './scripts/prepare-snow-models.mjs'; await packSnowModels('games/garden/public/models/snow');"],
    cwd=ROOT, check=True)
