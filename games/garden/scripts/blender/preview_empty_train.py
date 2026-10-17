"""Renderable supplied wagons with their independently removed cargo nodes, for acceptance."""
import bpy,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[4]
for name in ['cargo_wagon','flower_wagon']:
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(ROOT/'work/train-aligned'/f'{name}.glb'))
 cargo=bpy.data.objects.get('cargo');assert cargo;bpy.data.objects.remove(cargo,do_unlink=True)
 bpy.ops.export_scene.gltf(filepath=str(ROOT/'work/train-preview'/f'{name}-empty.glb'),export_format='GLB',export_vertex_color='ACTIVE',export_texcoords=False)
