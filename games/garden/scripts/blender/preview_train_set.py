"""Review-only metre-scale side-by-side lineup; outputs belong on the screenshot temp branch."""
import bpy,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parents[4]
bpy.ops.wm.read_factory_settings(use_empty=True)
for i,name in enumerate(['locomotive','cargo_wagon','flower_wagon']):
 before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'work/train-aligned'/f'{name}.glb'))
 for o in set(bpy.data.objects)-before:o.location.x+=(i-1)*1.65
out=ROOT/'work/train-preview/lineup.glb'
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_vertex_color='ACTIVE',export_texcoords=False)
