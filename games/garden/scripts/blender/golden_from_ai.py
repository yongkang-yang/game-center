"""Clean the AI-generated golden retriever (route C in AGENTS.md) into a static, vertex-coloured mesh.

  .blender-venv/bin/python games/garden/scripts/blender/golden_from_ai.py <ai.glb> assets/garden/blender/golden-retriever-ai.glb [--sheet]

Default: the file holds one dog already facing glTF +Z (Blender −Y), like the current golden (50k triangles,
kept as is). --sheet: the first AI export was a turnaround sheet of six dogs facing −X; keep only the sound
left-facing side view (centroid x in −0.272..−0.005, y > 0) and turn it.
Then: weld coincident vertices, paws centred on the origin, 0.724 tall, the base-colour texture sampled into a
linear per-vertex colour (no textures in game), smooth normals. Rig and clips: games/garden/scripts/build-golden.sh.
"""
import bpy, math, sys, numpy as np
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SHEET = '--sheet' in argv
src, out = [a for a in argv if not a.startswith('--')][-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=[x for x in bpy.data.objects if x.type=='MESH'][0]
img=None
bsdf=next(n for n in o.active_material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
img=bsdf.inputs['Base Color'].links[0].from_node.image  # (the other texture is a normal map)
print('texture', img.size[:])
bpy.context.view_layer.objects.active=o; o.select_set(True)
if SHEET:
  bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
keep=[] if SHEET else [o]
for p in ([x for x in bpy.data.objects if x.type=='MESH'] if SHEET else []):
    vs=[p.matrix_world@v.co for v in p.data.vertices]; c=sum(vs,Vector())/len(vs)
    if c.y>0 and -0.272<c.x<-0.005: keep.append(p)
    else: bpy.data.objects.remove(p)
# drop specks that float away from the body: keep parts touching the bbox of big parts
big=[p for p in keep if len(p.data.polygons)>40] if SHEET else keep
bv=[p.matrix_world@v.co for p in big for v in p.data.vertices]
lo=Vector(map(min,*bv)); hi=Vector(map(max,*bv))
for p in (list(keep) if SHEET else []):
    vs=[p.matrix_world@v.co for v in p.data.vertices]; c=sum(vs,Vector())/len(vs)
    if not all(lo[i]-0.003<=c[i]<=hi[i]+0.003 for i in range(3)): bpy.data.objects.remove(p); keep.remove(p)
bpy.ops.object.select_all(action='DESELECT')
for p in keep: p.select_set(True)
bpy.context.view_layer.objects.active=keep[0]; bpy.ops.object.join(); o=bpy.context.active_object
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0004 if SHEET else 1e-6); bpy.ops.object.mode_set(mode='OBJECT')
# face -X -> face -Y (glTF +Z), feet on ground, centred, height 0.724
if SHEET: o.data.transform(Matrix.Rotation(math.radians(90),4,'Z'))
vs=np.array([v.co[:] for v in o.data.vertices]); lo=vs.min(0); hi=vs.max(0)
legs=vs[vs[:,2]<lo[2]+0.06*(hi[2]-lo[2])]  # paws only (the tail tip hangs low too)
cx=(legs[:,0].min()+legs[:,0].max())/2; cy=(legs[:,1].min()+legs[:,1].max())/2
s=0.724/(hi[2]-lo[2])
o.data.transform(Matrix.Scale(s,4)@Matrix.Translation((-cx,-cy,-lo[2])))
vs=np.array([v.co[:] for v in o.data.vertices]); print('dims', vs.min(0).round(3), vs.max(0).round(3), 'tris', sum(len(p.vertices)-2 for p in o.data.polygons))
# texture -> per-corner colour
w,h=img.size; px=np.empty(w*h*4,np.float32); img.pixels.foreach_get(px); px=px.reshape(h,w,4)
uv=np.empty(len(o.data.loops)*2,np.float32); o.data.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
u=np.clip((uv[:,0]%1)*w,0,w-1).astype(int); v=np.clip((uv[:,1]%1)*h,0,h-1).astype(int)
col=px[v,u].copy(); col[:,:3]=np.where(col[:,:3]<=0.04045,col[:,:3]/12.92,((col[:,:3]+0.055)/1.055)**2.4); col[:,3]=1  # sRGB texture -> linear vertex colour
print('old colour layers',[c.name for c in o.data.color_attributes])
while o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes[0])
if SHEET:
    ca=o.data.color_attributes.new('Col','FLOAT_COLOR','CORNER'); ca.data.foreach_set('color',col.ravel())
else:  # one colour per vertex (average of its corners) so smooth vertices stay shared: much smaller file
    vi=np.empty(len(o.data.loops),np.int32); o.data.loops.foreach_get('vertex_index',vi)
    acc=np.zeros((len(o.data.vertices),4)); cnt=np.zeros(len(o.data.vertices)); np.add.at(acc,vi,col); np.add.at(cnt,vi,1)
    pc=(acc/np.maximum(cnt,1)[:,None]).astype(np.float32); pc[:,3]=1
    ca=o.data.color_attributes.new('Col','FLOAT_COLOR','POINT'); ca.data.foreach_set('color',pc.ravel())
o.data.color_attributes.active_color=ca
while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
m=bpy.data.materials.new('golden_fur'); m.use_nodes=True
b=m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=0.85
cn=m.node_tree.nodes.new('ShaderNodeVertexColor'); cn.layer_name='Col'; m.node_tree.links.new(cn.outputs['Color'], b.inputs['Base Color'])
o.data.materials.clear(); o.data.materials.append(m)
for p in o.data.polygons: p.use_smooth=not SHEET
o.name='golden_body'
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_animations=False, export_vertex_color='ACTIVE')
