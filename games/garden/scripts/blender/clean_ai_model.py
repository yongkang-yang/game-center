"""Clean an AI-generated model (route C in AGENTS.md: farm animals, farm buildings, decorations, trees) into a static,
vertex-coloured mesh at game scale.

  .blender-venv/bin/python games/garden/scripts/blender/clean_ai_model.py <ai.glb> games/garden/public/models/farm/<kind>.glb --height 1.8 --name cow

The AI export is one textured mesh already facing glTF +Z (Blender -Y). Like golden_from_ai.py: weld coincident
vertices, feet centred on the origin, scaled to `--height` garden units (the game places it at scale 1), the
base-colour texture sampled into one linear colour per vertex (no textures in the game), smooth normals.
The triangle count is kept as delivered (the animal budget is 50k).

Farm buildings go through the same steps, sized to their footprint instead of a height:
  ... clean_ai_model.py <ai.glb> games/garden/public/models/farm/barn.glb --fit 2.9x2.2 --name barn
(`--fit WxD`: the largest uniform scale that keeps the model within W by D garden units, centred on its base;
`--stretch-y 1.4` then makes a too-low building that much taller, e.g. the pigsty's fence next to the pigs).

Moving parts (the game animates them by node name): `--part windmill-rotor:x0,x1,y0,y1,z0,z1:px,py,pz` splits the faces
inside that box (garden units, glTF axes: x right, y up, z front) into their own node with its origin at the pivot.
"""
import bpy, sys, numpy as np
from mathutils import Matrix
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
src, out = [a for i, a in enumerate(argv) if not a.startswith('--') and (i == 0 or not argv[i - 1].startswith('--'))][:2]
FIT, NAME = opt('--fit'), opt('--name', 'animal')
HEIGHT = float(opt('--height', 0)); STRETCH = float(opt('--stretch-y', 1))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
bsdf = next(n for n in o.active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
img = bsdf.inputs['Base Color'].links[0].from_node.image
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-6); bpy.ops.object.mode_set(mode='OBJECT')
vs = np.array([v.co[:] for v in o.data.vertices]); lo = vs.min(0); hi = vs.max(0)
if FIT:  # a building: centre its whole footprint, fit it into W x D
    W, D = map(float, FIT.split('x'))
    cx = (lo[0] + hi[0]) / 2; cy = (lo[1] + hi[1]) / 2
    s = min(W / (hi[0] - lo[0]), D / (hi[1] - lo[1]))
else:    # an animal: centre the feet, scale to the height
    feet = vs[vs[:, 2] < lo[2] + 0.06 * (hi[2] - lo[2])]
    cx = (feet[:, 0].min() + feet[:, 0].max()) / 2; cy = (feet[:, 1].min() + feet[:, 1].max()) / 2
    s = HEIGHT / (hi[2] - lo[2])
o.data.transform(Matrix.Diagonal((s, s, s * STRETCH, 1)) @ Matrix.Translation((-cx, -cy, -lo[2])))
vs = np.array([v.co[:] for v in o.data.vertices])
print('dims', vs.min(0).round(3), vs.max(0).round(3), 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons))
# texture -> one linear colour per vertex (average of its corners)
w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
uv = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
u = np.clip((uv[:, 0] % 1) * w, 0, w - 1).astype(int); v = np.clip((uv[:, 1] % 1) * h, 0, h - 1).astype(int)
col = px[v, u].copy(); col[:, :3] = np.where(col[:, :3] <= 0.04045, col[:, :3] / 12.92, ((col[:, :3] + 0.055) / 1.055) ** 2.4); col[:, 3] = 1
while o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes[0])
vi = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', vi)
acc = np.zeros((len(o.data.vertices), 4)); cnt = np.zeros(len(o.data.vertices)); np.add.at(acc, vi, col); np.add.at(cnt, vi, 1)
pc = (acc / np.maximum(cnt, 1)[:, None]).astype(np.float32); pc[:, 3] = 1
ca = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', pc.ravel())
o.data.color_attributes.active_color = ca
while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
m = bpy.data.materials.new(f'{NAME}-body'); m.use_nodes = True
b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.85
cn = m.node_tree.nodes.new('ShaderNodeVertexColor'); cn.layer_name = 'Col'; m.node_tree.links.new(cn.outputs['Color'], b.inputs['Base Color'])
o.data.materials.clear(); o.data.materials.append(m)
for p in o.data.polygons: p.use_smooth = True
o.name = f'{NAME}-body'
for spec in [a for i, a in enumerate(argv) if i and argv[i - 1] == '--part']:
    pname, box, piv = spec.split(':'); b = [float(x) for x in box.split(',')]; pv = [float(x) for x in piv.split(',')]
    inside = lambda c: b[0] <= c.x <= b[1] and b[2] <= c.z <= b[3] and b[4] <= -c.y <= b[5]  # Blender -> glTF axes
    for v in o.data.vertices: v.select = inside(v.co)
    for e in o.data.edges: e.select = all(o.data.vertices[i].select for i in e.vertices)
    for p in o.data.polygons: p.select = all(o.data.vertices[i].select for i in p.vertices)
    for x in bpy.data.objects: x.select_set(x is o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    part = next(x for x in bpy.data.objects if x.name.startswith(o.name + '.'))  # separate() names it <body>.001
    part.name = pname; part.data.name = pname
    print('part', pname, 'faces', len(part.data.polygons))
    bpy.context.scene.cursor.location = (pv[0], -pv[2], pv[1])
    for x in bpy.data.objects: x.select_set(x is part)
    bpy.context.view_layer.objects.active = part
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
for im in list(bpy.data.images): bpy.data.images.remove(im)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=False, export_animations=False, export_vertex_color='ACTIVE')
print('wrote', out)
