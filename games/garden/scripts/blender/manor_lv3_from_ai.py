"""Rebuild texture-free manor sources after verifying the Drive split-source manifest.

Usage: .blender-venv/bin/python games/garden/scripts/blender/manor_from_ai.py /downloads/manor-trial
Raw GLBs stay outside Git. Reuses the texture-to-vertex-color conversion, then fits
assets to existing gameplay footprints. Pond floor is removed, not drawn over fish.
"""
import bpy,sys,runpy,os,json,hashlib,math,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[4]
src=Path(sys.argv[-1]);output=root/'games/garden/public/models/manor';output.mkdir(parents=True,exist_ok=True)
sources=root/'assets/garden/blender/manor';sources.mkdir(parents=True,exist_ok=True)
for n,name,fit,ratio in [(342,'cottage-lv3','3.84x4.6',.45),(343,'pond-lv3','4.0x3.0',.30),(344,'pond-boardwalk','1.5x1.2',.1),(345,'pond-boat','0.65x1.0',.10),(349,'cottage-guest','2.0x2.0',.25)]:
 raw=src/f'BD{n}-source.glb';manifest=json.load(open(src/f'BD{n}_source_manifest.json'))
 assert hashlib.sha256(raw.read_bytes()).hexdigest()==manifest['sha256']
 sys.argv=['clean_ai_model.py',str(raw),str(output/(name+'.glb')),'--fit',fit,'--name',name]
 runpy.run_path(str(root/'games/garden/scripts/blender/clean_ai_model.py'),run_name='__main__')
 o=next(o for o in bpy.data.objects if o.type=='MESH');bpy.context.view_layer.objects.active=o
 if n==342:
  # Keep the fixed world root and protected footprint. Front steps remain inside front=3.05.
  for v in o.data.vertices:v.co.y-=.65
 if n==343:
  # glTF forward is Blender -Y. Fit the perimeter to the existing asymmetric basin.
  import bmesh
  bm=bmesh.new();bm.from_mesh(o.data)
  # The delivered dry pond has a solid floor. Remove only the low inner floor;
  # keep the central rock island and high rear waterfall ledges.
  remove=[]
  for f in bm.faces:
   c=f.calc_center_median();r=math.hypot(c.x/1.296,c.y/1.5)
   if r<.78 and c.z<.10 and math.hypot(c.x,c.y)>.30:remove.append(f)
  bmesh.ops.delete(bm,geom=remove,context='FACES');bm.to_mesh(o.data);bm.free()
  for v in o.data.vertices:
   x,z=v.co.x/1.296,-v.co.y/1.5
   # Oval shore stays aligned to the basin; wider west/south edges are fixed game rules.
   v.co.x=x*(2.42 if x<0 else 1.67);v.co.y=-z*(1.97 if z>0 else 1.32)
   v.co.z+=.16
 if n in (344,345):
  # Long axis along glTF +Z, centered on base. Placement rotates it across the west shore.
  pass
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
 if n in (342,349):
  subprocess.run(['node',str(root/'scripts/prepare-manor-building-lod.mjs'),name],check=True)
  continue
 lod=o.modifiers.new('distant-lod','DECIMATE');lod.ratio=min(1,1750/tris if n in (344,345) else 3500/tris);bpy.ops.object.modifier_apply(modifier=lod.name)
 bpy.ops.export_scene.gltf(filepath=str(output/(name+'.lod.glb')),export_format='GLB',export_animations=False,export_vertex_color='ACTIVE')
