"""Render candidate portraits from the delivered GLBs, not separate placeholder geometry."""
import argparse,bpy,math,sys
from pathlib import Path
from mathutils import Vector
p=argparse.ArgumentParser();p.add_argument('--repo',type=Path,required=True);a=p.parse_args(sys.argv[sys.argv.index('--')+1:]);root=a.repo/'assets/garden/quaternius/library'
for source in sorted((root/'fish-variants').glob('*.glb')):
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(source))
 s=bpy.context.scene
 for o in s.objects:
  if o.animation_data:o.animation_data_clear()
 s.frame_set(0);bpy.context.view_layer.update()
 deps=bpy.context.evaluated_depsgraph_get()
 coords=[]
 for obj in list(s.objects):
  if obj.type!='MESH':continue
  evaluated=obj.evaluated_get(deps);mesh=evaluated.to_mesh()
  indices={i for poly in mesh.polygons for i in poly.vertices}
  coords.extend(evaluated.matrix_world @ mesh.vertices[i].co for i in indices)
  evaluated.to_mesh_clear()
 lo=Vector(tuple(min(c[i] for c in coords) for i in range(3)));hi=Vector(tuple(max(c[i] for c in coords) for i in range(3)));center=(lo+hi)/2;size=max(hi-lo)
 for direction,power in [((-3,-2,4),300),((-1,3,2),180)]:
  bpy.ops.object.light_add(type='AREA',location=center+Vector(direction)*size)
  o=bpy.context.object;o.data.energy=power*size*size;o.data.size=3*size;o.rotation_euler=(center-o.location).to_track_quat('-Z','Y').to_euler()
 world=bpy.data.worlds.new('Studio');world.use_nodes=True;world.node_tree.nodes['Background'].inputs[1].default_value=.7;s.world=world
 direction=Vector((-2,-.6,.8)) # side view, fish (+Z in glTF = Blender -Y) facing right
 bpy.ops.object.camera_add(location=center+direction*size);cam=bpy.context.object;cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=size*1.18;s.camera=cam
 s.render.engine='CYCLES';s.cycles.samples=20;s.render.resolution_x=384;s.render.resolution_y=384;s.render.resolution_percentage=100;s.render.film_transparent=True
 s.render.filepath=str(source.with_suffix('.png'));bpy.ops.render.render(write_still=True)
 # Imported skin bind bounds can include unrendered modelling extents. Fit the
 # camera to the rendered silhouette so every portrait has consistent padding.
 portrait=bpy.data.images.load(s.render.filepath,check_existing=False)
 pixels=list(portrait.pixels);w,h=portrait.size
 occupied=[(i%w,i//w) for i in range(w*h) if pixels[i*4+3]>.05]
 if occupied:
  x0=min(x for x,y in occupied);x1=max(x for x,y in occupied)
  y0=min(y for x,y in occupied);y1=max(y for x,y in occupied)
  shift=Vector((((x0+x1)/2/w-.5)*cam.data.ortho_scale,((y0+y1)/2/h-.5)*cam.data.ortho_scale,0))
  cam.location+=cam.matrix_world.to_3x3() @ shift
  cam.data.ortho_scale*=max((x1-x0+1)/w,(y1-y0+1)/h)/.82
  bpy.ops.render.render(write_still=True)
 bpy.data.images.remove(portrait)
