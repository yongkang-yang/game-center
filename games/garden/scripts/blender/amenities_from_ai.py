"""Rebuild texture-free manor sources after verifying the Drive split-source manifest.

Usage: .blender-venv/bin/python games/garden/scripts/blender/amenities_from_ai.py /downloads/manor-trial
Raw GLBs stay outside Git. Reuses the texture-to-vertex-color conversion, then fits
assets to existing gameplay footprints. No textures or source images are kept in the cleaned assets.
"""
import bpy,sys,runpy,os,json,hashlib,math,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[4]
src=Path(sys.argv[-1]);output=root/'games/garden/public/models/manor';output.mkdir(parents=True,exist_ok=True)
sources=root/'assets/garden/blender/manor';sources.mkdir(parents=True,exist_ok=True)
for n,name,fit,ratio in [(346,'fountain','1.4x1.4',.1),(348,'woodshop','2.2x1.8',.25)]:
 raw=src/f'BD{n}-source.glb';manifest=json.load(open(src/f'BD{n}_source_manifest.json'))
 assert hashlib.sha256(raw.read_bytes()).hexdigest()==manifest['sha256']
 sys.argv=['clean_ai_model.py',str(raw),str(output/(name+'.glb')),'--fit',fit,'--name',name]
 runpy.run_path(str(root/'games/garden/scripts/blender/clean_ai_model.py'),run_name='__main__')
 o=next(o for o in bpy.data.objects if o.type=='MESH');bpy.context.view_layer.objects.active=o
 mod=o.modifiers.new('budget-decimation','DECIMATE');mod.ratio=ratio;bpy.ops.object.modifier_apply(modifier=mod.name)
 for p in o.data.polygons:p.use_smooth=False
 # Remove abandoned imported materials; cleaned .blend must contain no source textures.
 for m in list(bpy.data.materials):
  if not m.users:bpy.data.materials.remove(m)
 for im in list(bpy.data.images):bpy.data.images.remove(im)
 tris=sum(len(p.vertices)-2 for p in o.data.polygons)
 bpy.ops.wm.save_as_mainfile(filepath=str(sources/(name+'.blend')),compress=True)
 bpy.ops.export_scene.gltf(filepath=str(output/(name+'.glb')),export_format='GLB',export_animations=False,export_vertex_color='ACTIVE')
 print(name,tris,os.path.getsize(output/(name+'.glb')))
 if n==348:
  subprocess.run(['node',str(root/'scripts/prepare-manor-building-lod.mjs'),name],check=True)
  continue
 lod=o.modifiers.new('distant-lod','DECIMATE');lod.ratio=min(1,1750/tris if n in (344,345) else 3500/tris);bpy.ops.object.modifier_apply(modifier=lod.name)
 bpy.ops.export_scene.gltf(filepath=str(output/(name+'.lod.glb')),export_format='GLB',export_animations=False,export_vertex_color='ACTIVE')
