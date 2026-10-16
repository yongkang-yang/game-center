"""BD-216 route C: clean supplied AI GLBs, never generate replacement models.
Usage: .blender-venv/bin/python games/garden/scripts/blender/clean_industry.py work/industry-source
       ... clean_industry.py work/industry-source --only warehouse
Verifies SHA256SUMS.txt, bakes base colour to flat face colours, removes textures/UVs,
centres the base, fits metre-scale footprints, decimates main + LOD, saves .blend and GLB.
Run `node scripts/import-industry-models.mjs` afterwards to compress before repository import.
Compression and byte/triangle budgets are checked by scripts/check-industry-models.mjs.
Vehicles are static assets for BD-217; this does not infer wheel or coupling interfaces.
"""
import bpy, sys, pathlib, hashlib, json, argparse, numpy as np
from mathutils import Matrix
ROOT=pathlib.Path(__file__).resolve().parents[4]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=pathlib.Path)
parser.add_argument('--only',help='Clean one asset without changing other source files')
args=parser.parse_args()
SRC=args.source.resolve()
OUT=ROOT/('work/industry-cleaned-'+args.only if args.only else 'work/industry-cleaned'); OUT.mkdir(parents=True,exist_ok=True)
BLEND=ROOT/'assets/garden/blender/industry'; BLEND.mkdir(parents=True,exist_ok=True)
CONFIG={
 'sawmill':(3.5,3.1,18000), 'brick_kiln':(3.0,2.9,18000), 'glass_workshop':(3.2,2.9,18000),
 'train_station':(3.4,2.6,18000), 'locomotive':(1.2,2.8,7000),
 'cargo_wagon':(1.2,2.1,4500), 'flower_wagon':(1.2,2.1,4500),
 'warehouse':(2.2,2.7,18000),
}
if args.only:
 if args.only not in CONFIG: parser.error('Unknown asset: '+args.only)
 CONFIG={args.only:CONFIG[args.only]}
checks={name:digest for digest,name in (l.split() for l in (SRC/'SHA256SUMS.txt').read_text().splitlines())}
report=[]
for name,(width,depth,target) in CONFIG.items():
 path=SRC/(name+'.glb'); digest=hashlib.sha256(path.read_bytes()).hexdigest()
 if digest!=checks[path.name]: raise RuntimeError('SHA256 mismatch: '+name)
 bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(path))
 objects=[o for o in bpy.data.objects if o.type=='MESH']
 if len(objects)!=1: raise RuntimeError('Review multi-mesh input: '+name)
 o=objects[0]; bpy.context.view_layer.objects.active=o; o.select_set(True)
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 # Bake before removing UV seams or decimation. Blender image pixels for sRGB images
 # are encoded values: explicitly convert to linear, as in clean_ai_model.py.
 m=o.active_material; bsdf=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 img=bsdf.inputs['Base Color'].links[0].from_node.image
 w,h=img.size; px=np.empty(w*h*4,np.float32); img.pixels.foreach_get(px); px=px.reshape(h,w,4)
 uv=np.empty(len(o.data.loops)*2,np.float32);o.data.uv_layers.active.data.foreach_get('uv',uv);uv=uv.reshape(-1,2)
 u=np.clip((uv[:,0]%1)*w,0,w-1).astype(int);v=np.clip((uv[:,1]%1)*h,0,h-1).astype(int)
 col=px[v,u,:3]; col=np.where(col<=.04045,col/12.92,((col+.055)/1.055)**2.4)
 # Average the texel corners into vertex colours so Blender carries them through decimation.
 vi=np.empty(len(o.data.loops),np.int32);o.data.loops.foreach_get('vertex_index',vi)
 acc=np.zeros((len(o.data.vertices),3));cnt=np.zeros(len(o.data.vertices));np.add.at(acc,vi,col);np.add.at(cnt,vi,1)
 pc=np.ones((len(o.data.vertices),4),np.float32);pc[:,:3]=acc/np.maximum(cnt,1)[:,None]
 ca=o.data.color_attributes.new('Col','FLOAT_COLOR','POINT');ca.data.foreach_set('color',pc.ravel())
 while o.data.uv_layers:o.data.uv_layers.remove(o.data.uv_layers[0])
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.remove_doubles(threshold=1e-6);bpy.ops.object.mode_set(mode='OBJECT')
 vs=np.array([v.co[:] for v in o.data.vertices]);lo=vs.min(0);hi=vs.max(0)
 scale=min(width/(hi[0]-lo[0]),depth/(hi[1]-lo[1]))
 o.data.transform(Matrix.Diagonal((scale,scale,scale,1))@Matrix.Translation((-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,-lo[2])))
 # Same object and colours for both resolutions. Flat shading, no image material remains.
 mat=bpy.data.materials.new(name.replace('_','-')+'-paint');mat.use_nodes=True
 b=mat.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=.9
 cn=mat.node_tree.nodes.new('ShaderNodeVertexColor');cn.layer_name='Col';mat.node_tree.links.new(cn.outputs['Color'],b.inputs['Base Color'])
 o.data.materials.clear();o.data.materials.append(mat);o.name=name.replace('_','-')+'-body';o.data.name=o.name
 base=o.data.copy()
 counts={}
 for lod,limit in [(False,target),(True,3500)]:
  o.data=base.copy()
  mod=o.modifiers.new('budget-decimate','DECIMATE');mod.ratio=min(1,limit/sum(len(p.vertices)-2 for p in o.data.polygons));mod.use_collapse_triangulate=True
  bpy.ops.object.modifier_apply(modifier=mod.name)
  # One solid colour per polygon; round colours to a restrained palette. Flat normals.
  attr=o.data.color_attributes['Col'];colors=np.empty(len(attr.data)*4,np.float32);attr.data.foreach_get('color',colors);colors=colors.reshape(-1,4)
  face=o.data.color_attributes.new('Flat','BYTE_COLOR','CORNER');out=np.ones((len(o.data.loops),4),np.float32)
  for p in o.data.polygons:
   c=colors[list(p.vertices),:3].mean(0);c=np.round(np.clip(c,.025,.88)*24)/24
   out[list(p.loop_indices),:3]=c;p.use_smooth=False
  face.data.foreach_set('color',out.ravel());o.data.color_attributes.remove(attr);face.name='Col';o.data.color_attributes.active_color=face
  key=name+('.lod' if lod else '');counts['lod' if lod else 'main']=sum(len(p.vertices)-2 for p in o.data.polygons)
  if not lod: main_mesh=o.data
  bpy.ops.export_scene.gltf(filepath=str(OUT/(key+'.glb')),export_format='GLB',use_selection=True,export_animations=False,export_vertex_color='ACTIVE',export_texcoords=False,export_cameras=False,export_lights=False)
 o.data=main_mesh
 for image in list(bpy.data.images): bpy.data.images.remove(image)
 for mesh in list(bpy.data.meshes):
  if mesh!=main_mesh: bpy.data.meshes.remove(mesh)
 for material in list(bpy.data.materials):
  if material!=mat: bpy.data.materials.remove(material)
 bpy.context.preferences.filepaths.save_version=0
 bpy.ops.wm.save_as_mainfile(filepath=str(BLEND/(name+'.blend')),compress=True)
 report.append({'name':name,'sourceSha256':digest,'sourceBytes':path.stat().st_size,'triangles':counts,'fit':[width,depth],'dimensionsGltf':[o.dimensions.x,o.dimensions.z,o.dimensions.y]})
 print('CLEANED',name,counts,flush=True)
manifest=ROOT/'games/garden/public/models/industry/source-manifest.json'
if args.only and manifest.exists():
 previous=json.loads(manifest.read_text())['assets']
 report=[a for a in previous if a['name']!=args.only]+report
(OUT/'source-manifest.json').write_text(json.dumps({'sourceFolder':'https://drive.google.com/drive/folders/1Aj7CGdseytl2oguDRgZ1czFvl5_Y17lU','assets':report},indent=2)+'\n')
