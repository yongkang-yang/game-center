"""Re-export snow LODs from the tracked cleaned sources without re-reading raw Drive files."""
from pathlib import Path
import subprocess

import bpy

ROOT = Path(__file__).resolve().parents[4]
OUTPUT = ROOT / 'games/garden/public/models/snow'
for source in sorted((ROOT / 'assets/garden/blender/snow').glob('*.blend')):
    bpy.ops.wm.open_mainfile(filepath=str(source))
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    bpy.context.view_layer.objects.active = mesh
    triangles = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    budget = 6000 if source.stem.startswith('gondola') else 7500
    modifier = mesh.modifiers.new('snow-mobile-lod', 'DECIMATE')
    modifier.ratio = min(1, budget / triangles)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{source.stem}.lod.glb'), export_format='GLB',
                              export_animations=False, export_vertex_color='ACTIVE')
subprocess.run(['node', '--input-type=module', '-e',
    "import { packSnowModels } from './scripts/prepare-snow-models.mjs'; await packSnowModels('games/garden/public/models/snow');"],
    cwd=ROOT, check=True)
