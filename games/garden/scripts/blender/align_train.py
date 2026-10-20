"""BD-217: supplied meshes, reproducible vertex paint + measured interfaces (no replacement bodies).
Run after clean_industry.py for the four train assets. Splits wheels/cargo, applies the
rail gauge and contact plane, adds metre-scale pivots/anchors and exports both LODs.
Blender uses -Y forward; glTF exports Y-up / +Z forward. See train-spec.json.
--textured: start from clean_industry_textured.py output and keep the painted base-colour texture (UVs
carried through the split; the added underframe/axles get a plain iron material); no vertex colours exported.
"""
import bpy,sys,pathlib,json,subprocess,math,numpy as np
from mathutils import Vector
ROOT=pathlib.Path(__file__).resolve().parents[4]
OUT=ROOT/'work/train-aligned';OUT.mkdir(parents=True,exist_ok=True)
spec={'units':'metres','up':'+Y','forward':'+Z','origin':'longitudinal midpoint, track centre, rail contact Y=0','gauge':.72,'wheelRadius':.19,'wheelCentreX':.405,'couplerY':.32,'axleZ':.64,'assets':[]}
# Always start from the hash-verified original, so repeating this script cannot apply alignment twice.
TEX='--textured' in sys.argv
for asset in ([] if '--reuse-cleaned' in sys.argv or TEX else ['locomotive','cargo_wagon','flower_wagon','train_station']):
 subprocess.run([sys.executable,str(ROOT/'games/garden/scripts/blender/clean_industry.py'),str(ROOT/'assets/garden/blender/industry/source'),'--only',asset],check=True)
# Work on the already UV-baked, texture-free supplied main mesh; never synthesize a vehicle.
for name in ['locomotive','cargo_wagon','flower_wagon','train_station']:
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.ops.import_scene.gltf(filepath=str(ROOT/f'work/industry-cleaned-{name}'/f'{name}.glb'))
 if TEX:
  assert bpy.data.images, f'{name}: run clean_industry_textured.py first (no texture in the cleaned input)'
  for mt in bpy.data.materials:
   b=next((n for n in mt.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) if mt.node_tree else None
   # the importer wires COLOR_0 into the shader: base colour must come from the texture only
   if b and b.inputs['Base Color'].links and b.inputs['Base Color'].links[0].from_node.type!='TEX_IMAGE':
    tex=next((n for n in mt.node_tree.nodes if n.type=='TEX_IMAGE'),None)
    if tex:mt.node_tree.links.new(tex.outputs['Color'],b.inputs['Base Color'])
 o=next(o for o in bpy.data.objects if o.type=='MESH');bpy.context.view_layer.objects.active=o
 bpy.ops.object.select_all(action='DESELECT');o.select_set(True)
 # Convert Blender XYZ to train interface coordinates X, -Y forward, Z up.
 if name=='train_station':
  row={'name':name,'path':'industry/'+name+'.glb','origin':'base centre','bounds':{}}
  for lod in [False,True]:
   if TEX and lod and bpy.data.images: bpy.data.images[0].scale(512,512)
   if not (TEX and not lod):mod=o.modifiers.new('station-budget','DECIMATE');mod.ratio=(.72 if not lod else .22) if not TEX else .45;bpy.ops.object.modifier_apply(modifier=mod.name)
   vs=np.array([v.co[:] for v in o.data.vertices]);a=vs.min(0);b=vs.max(0);row['bounds']['lod' if lod else 'main']={'min':[float(a[0]),float(a[2]),float(-b[1])],'max':[float(b[0]),float(b[2]),float(-a[1])]}
   bpy.ops.export_scene.gltf(filepath=str(OUT/(name+('.lod' if lod else '')+'.glb')),export_format='GLB',export_animations=False,export_texcoords=TEX,export_vertex_color='NONE' if TEX else 'ACTIVE',export_image_format='JPEG',export_image_quality=80)
  if TEX: bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/garden/blender/industry'/f'{name}.blend'),compress=True)
  spec['assets'].append(row)
  continue
 length=2.8 if name=='locomotive' else 2.1
 coords=np.array([v.co[:] for v in o.data.vertices]);lo=coords.min(0);hi=coords.max(0)
 coords[:,1]*=length/(hi[1]-lo[1]);coords[:,0]*=1.06/(hi[0]-lo[0]);coords[:,2]-=lo[2]
 # Lower chassis/wheel zone measured from source views. Bring every wheel to .38 m diameter.
 cut={'locomotive':.49,'cargo_wagon':.49,'flower_wagon':.43}[name]
 coords[:,2]=np.where(coords[:,2]<cut,coords[:,2]*(.38/cut),.38+(coords[:,2]-cut)*.85)
 for v,co in zip(o.data.vertices,coords):v.co=co
 # Split the supplied triangles. Region limits intentionally remain in this script for reproducibility.
 # Wheels at ±.64 for wagons; locomotive retains its original six-wheel silhouette.
 zs=[-.64,0,.64] if name=='locomotive' else [-.64,.64]
 source_z={'locomotive':[-.60,0,.60],'cargo_wagon':[-.50,.50],'flower_wagon':[-.62,.55]}[name]
 source_y={'locomotive':.22,'cargo_wagon':.14,'flower_wagon':.14}[name]
 source_rz={'locomotive':.27,'cargo_wagon':.19,'flower_wagon':.17}[name]
 source_ry={'locomotive':.22,'cargo_wagon':.14,'flower_wagon':.14}[name]
 buckets={};m=o.data;source_col=m.color_attributes.active_color
 for p in m.polygons:
  c=sum((m.vertices[i].co for i in p.vertices),Vector())/len(p.vertices);x,y,z=c;f=-y;near=min(source_z,key=lambda k:abs(f-k));key='body'
  if abs(x)>(.17 if name=='flower_wagon' else .23) and ((f-near)/source_rz)**2+((z-source_y)/source_ry)**2<1.18**2:key=f'wheel-{"left" if x<0 else "right"}-{source_z.index(near)}'
  elif name in ['cargo_wagon','flower_wagon']:
   # Whole intersecting faces go with the payload; centroid-only cuts left crate/flower spikes.
   limit=.43 if name=='cargo_wagon' else .40
   if any(abs(m.vertices[i].co.x)<limit and abs(m.vertices[i].co.y)<.77 and .35<m.vertices[i].co.z<(1.5 if name=='cargo_wagon' else .89) for i in p.vertices):key='cargo'
   if name=='flower_wagon' and any(abs(m.vertices[i].co.x)<.3 and .75<abs(m.vertices[i].co.y)<1.01 and .50<m.vertices[i].co.z<.99 for i in p.vertices):key='cargo'
   if name=='flower_wagon' and key=='body':
    red,green,blue,_=source_col.data[p.loop_start].color
    if red>=green*.98 and blue>=green*.8 and any(abs(m.vertices[i].co.x)<.4 and abs(m.vertices[i].co.y)<.77 and m.vertices[i].co.z>.75 for i in p.vertices):key='cargo'
  if name=='flower_wagon' and key=='body' and .38<abs(x) and .50<abs(f) and .55<z<.99:continue
  if abs(x)<.20 and abs(f)>(1.12 if name=='locomotive' else .84) and z<.65:continue
  # Retire loose lower-body shards left by the independent AI wheel/chassis meshes.
  if key=='body' and z<(.30 if name=='flower_wagon' else .15):continue
  buckets.setdefault(key,[]).append(p)
 material=o.data.materials[0];source_col=m.color_attributes.active_color
 for key,polys in buckets.items():
  verts=[];faces=[];colors=[];uvs=[]
  for p in polys:
   start=len(verts);verts.extend([m.vertices[i].co[:] for i in p.vertices]);faces.append(tuple(range(start,start+len(p.vertices))))
   colors.extend([source_col.data[i].color[:] for i in p.loop_indices])
   if TEX:uvs.extend([m.uv_layers.active.data[i].uv[:] for i in p.loop_indices])
  mesh=bpy.data.meshes.new(key);mesh.from_pydata(verts,[],faces);mesh.materials.append(material)
  if TEX:
   # the split mesh's loops follow the face order above, so the UVs line up loop for loop
   layer=mesh.uv_layers.new(name='UVMap');layer.data.foreach_set('uv',np.array(uvs,dtype=np.float32).ravel())
  attr=mesh.color_attributes.new('Col','BYTE_COLOR','CORNER');attr.data.foreach_set('color',np.array(colors,dtype=np.float32).ravel());mesh.color_attributes.active_color=attr
  if TEX:
   # from_pydata gave every face its own corners: weld them so shared edges shade smoothly and compress
   import bmesh;bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(mesh);bm.free()
   if hasattr(mesh,'set_sharp_from_angle'):mesh.set_sharp_from_angle(angle=.35)
  obj=bpy.data.objects.new(name.replace('_','-')+'-body' if key=='body' else key,mesh);bpy.context.collection.objects.link(obj)
  if key.startswith('wheel'):
   _,side,i=key.split('-');pivot=Vector(((-1 if side=='left' else 1)*.405,-zs[int(i)],.19))
   vs=np.array([v.co[:] for v in mesh.vertices]);a=vs.min(0);b=vs.max(0);mid=(a+b)/2
   for v in mesh.vertices:
    v.co.x=(v.co.x-mid[0])*.65
    v.co.y=(v.co.y+source_z[int(i)])*(.19/source_rz)
    v.co.z=(v.co.z-source_y)*(.19/source_ry)
    # Keep wheel contact and gauge exact even for coarse triangles crossing the segmentation boundary.
    radial=math.hypot(v.co.y,v.co.z)
    if radial>.19:v.co.y*=.19/radial;v.co.z*=.19/radial
   obj.location=pivot
  elif key=='cargo':obj['detachable']=True
 bpy.data.objects.remove(o,do_unlink=True)
 for obj in bpy.data.objects:
  if obj.type=='MESH' and '-body' in obj.name:obj.name=name.replace('_','-')+'-body'
 # Small route-A mechanical interfaces: a continuous underframe and transverse axles.
 # Vehicle bodies and wheel faces still come from the supplied meshes.
 iron=bpy.data.materials.new('rail-iron');iron.use_nodes=True;ib=iron.node_tree.nodes['Principled BSDF'];ib.inputs['Base Color'].default_value=(.055,.075,.065,1);ib.inputs['Roughness'].default_value=.8
 vine=bpy.data.materials.new('trellis-vine');vine.use_nodes=True;vb=vine.node_tree.nodes['Principled BSDF'];vb.inputs['Base Color'].default_value=(.19,.23,.085,1);vb.inputs['Roughness'].default_value=.9
 def paint_interface(obj,key):
  obj.name=key;obj.data.materials.clear();obj.data.materials.append(iron if TEX else material)
  if TEX and key.startswith('trellis'):obj.data.materials[0]=vine
  attr=obj.data.color_attributes.new('Col','BYTE_COLOR','CORNER');attr.data.foreach_set('color',np.tile([.055,.075,.065,1],len(obj.data.loops)).astype(np.float32));obj.data.color_attributes.active_color=attr
 bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,.325));frame=bpy.context.object;frame.dimensions=(.64,2.22 if name=='locomotive' else 1.65,.15);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);paint_interface(frame,'underframe')
 if name=='flower_wagon':
  for px in [-.45,.45]:
   for pz in [-.72,.72]:
    bpy.ops.mesh.primitive_cube_add(size=1,location=(px,-pz,.70));post=bpy.context.object;post.dimensions=(.065,.065,.62);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);paint_interface(post,f'trellis-post-{px}-{pz}'.replace('.','-'));post.data.color_attributes.active_color.data.foreach_set('color',np.tile([.19,.23,.085,1],len(post.data.loops)).astype(np.float32))
 if name=='flower_wagon':
  for i,(px,py,w,d) in enumerate([(-.45,0,.065,1.5),(.45,0,.065,1.5),(0,-.72,.96,.065),(0,.72,.96,.065)]):
   bpy.ops.mesh.primitive_cube_add(size=1,location=(px,py,1.01));beam=bpy.context.object;beam.dimensions=(w,d,.06);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);paint_interface(beam,f'trellis-beam-{i}');beam.data.color_attributes.active_color.data.foreach_set('color',np.tile([.19,.23,.085,1],len(beam.data.loops)).astype(np.float32))
 for i,z in enumerate(zs):
  bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=.035,depth=.81,location=(0,-z,.19),rotation=(0,math.pi/2,0));paint_interface(bpy.context.object,f'axle-shaft-{i}')
 for key,z in [('coupler-front',{'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name]),('coupler-rear',-{'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name])]:
  empty=bpy.data.objects.new(key,None);bpy.context.collection.objects.link(empty);empty.location=(0,-z,.32)
 assert all(f'wheel-{side}-{i}' in buckets for side in ['left','right'] for i in range(len(zs))), 'Missing wheel region'
 if name!='locomotive': assert 'cargo' in buckets, 'Missing detachable cargo'
 for i,z in enumerate(zs):
  empty=bpy.data.objects.new(f'axle-{i}',None);bpy.context.collection.objects.link(empty);empty.location=(0,-z,.19)
 for obj in bpy.data.objects:
  obj.name=obj.name.replace('.', '-')
  if obj.type=='MESH':
   for p in obj.data.polygons:p.use_smooth=TEX
 meshes=[obj for obj in bpy.data.objects if obj.type=='MESH'];original={obj:obj.data.copy() for obj in meshes}
 row={'name':name,'path':'industry/'+name+'.glb','length':length,'couplerFront':[0,.32,{'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name]],'couplerRear':[0,.32,-{'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name]],'wheelPivots':[[x,.19,z] for x in [-.405,.405] for z in zs],'cargoNode':'cargo' if name!='locomotive' else None,'bounds':{}}
 for lod in [False,True]:
  if TEX and lod and bpy.data.images: bpy.data.images[0].scale(256,256)
  for obj in meshes:
   obj.data=original[obj].copy()
   if lod:
    bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('rail-lod','DECIMATE');mod.ratio=.6 if TEX else .35;mod.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=mod.name)
  bpy.context.view_layer.update()
  vs=np.array([(obj.matrix_world@v.co)[:] for obj in meshes for v in obj.data.vertices]);a=vs.min(0);b=vs.max(0);row['bounds']['lod' if lod else 'main']={'min':[float(a[0]),float(a[2]),float(-b[1])],'max':[float(b[0]),float(b[2]),float(-a[1])]}
  bpy.ops.export_scene.gltf(filepath=str(OUT/(name+('.lod' if lod else '')+'.glb')),export_format='GLB',export_animations=False,export_texcoords=TEX,export_vertex_color='NONE' if TEX else 'ACTIVE',export_extras=True,export_image_format='JPEG',export_image_quality=80)
 for obj in meshes:obj.data=original[obj]
 bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/garden/blender/industry'/f'{name}.blend'),compress=True)
 spec['assets'].append(row)
(ROOT/'games/garden/public/models/industry/train-spec.json').write_text(json.dumps(spec,indent=2)+'\n')
(OUT/'source-manifest.json').write_text((ROOT/'games/garden/public/models/industry/source-manifest.json').read_text())
