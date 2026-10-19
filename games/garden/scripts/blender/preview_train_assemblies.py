"""Review the three required mixes, using the exported anchors and the runtime coupling geometry."""
import bpy,pathlib,math,numpy as np
ROOT=pathlib.Path(__file__).resolve().parents[4];OUT=ROOT/'work/train-assemblies';OUT.mkdir(parents=True,exist_ok=True)
for label,names in [('engine-cargo',['locomotive','cargo_wagon']),('engine-flower',['locomotive','flower_wagon']),('three-cars',['locomotive','cargo_wagon','flower_wagon'])]:
 bpy.ops.wm.read_factory_settings(use_empty=True);offset=0;previous=None
 for name in names:
  if previous:offset+={'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[previous]+{'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name]
  before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'work/train-aligned'/f'{name}.glb'));items=set(bpy.data.objects)-before
  parent=bpy.data.objects.new(name.replace('_','-')+'-assembly',None);bpy.context.collection.objects.link(parent)
  for o in items:
   if o.parent is None:o.parent=parent
  parent.location.y=offset
  material=next(o for o in items if o.type=='MESH').data.materials[0]
  for sign in [-1,1]:
   start=sign*(.9 if name=='locomotive' else .65);end=sign*({'locomotive':1.22,'cargo_wagon':.95,'flower_wagon':1.04}[name])
   bpy.ops.mesh.primitive_cylinder_add(vertices=6,radius=.045,depth=abs(end-start),location=(0,offset-(start+end)/2,.32),rotation=(math.pi/2,0,0))
   rod=bpy.context.object;rod.name='coupling-rod';rod.data.materials.append(material);attr=rod.data.color_attributes.new('Col','BYTE_COLOR','CORNER');attr.data.foreach_set('color',np.tile([.087,.125,.14,1],len(rod.data.loops)).astype(np.float32));rod.data.color_attributes.active_color=attr
  previous=name
 bpy.ops.export_scene.gltf(filepath=str(OUT/f'{label}.glb'),export_format='GLB',export_vertex_color='ACTIVE',export_texcoords=False)
