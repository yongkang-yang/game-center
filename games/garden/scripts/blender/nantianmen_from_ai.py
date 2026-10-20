"""BD-232 route C: clean the user-approved 南天门 GLBs (Lv1/Lv2/Lv3) for the railway terminus.

  .blender-venv/bin/python games/garden/scripts/blender/nantianmen_from_ai.py \
    assets/garden/blender/nantianmen-lv1-ai.glb --level 1 --scale 4.6 --deck-z 0.104 --opening-x -0.01

The gate is the train's stop: the opening must clear the ~0.9 m wide, ~1.4 m tall train. Normalise so
the passage floor (deck) sits at y=0, the opening centres on x=0 and the steps face +Z (the line end),
then scale by --scale. Verify the exported clearance with inspect_and_preview.py before integrating.
Optional --clear-corridor x0,x1,z0,z1 deletes small loose parts (hanging ornaments) inside the passage.
Outputs uncompressed GLBs (build.mjs owns compression) and the editable .blend.
"""
import argparse
import sys
from pathlib import Path
import bpy
import bmesh
import numpy as np
from mathutils import Matrix

parser = argparse.ArgumentParser()
parser.add_argument('source')
parser.add_argument('--level', type=int, required=True, choices=(1, 2, 3))
parser.add_argument('--scale', type=float, required=True)
parser.add_argument('--deck-z', type=float, required=True, help='passage floor height in source coordinates')
parser.add_argument('--opening-x', type=float, default=0.0, help='opening centre x in source coordinates')
parser.add_argument('--x-stretch', type=float, default=1.0, help='extra width factor when the arch is tight')
parser.add_argument('--clear-corridor', default='', help='x0,x1,z0,z1 in SOURCE coords: delete small loose parts inside')
parser.add_argument('--triangles', type=int, default=45000)
parser.add_argument('--lod-triangles', type=int, default=8000)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None)
assert 2000 <= args.lod_triangles <= args.triangles <= 50000
root = Path(__file__).resolve().parents[4]
output = root / 'games/garden/public/models/gate'
source_dir = root / 'assets/garden/blender'
output.mkdir(parents=True, exist_ok=True)
source_dir.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(args.source).resolve()))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert meshes, 'supplied GLB has no mesh'

# Bake materials to loop colours BEFORE dropping UVs/decimation. One bake per mesh (each level
# ships one mesh, one material); the bake must NOT sit inside a per-polygon loop.
pixel_cache = {}
for obj in meshes:
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.matrix_world = obj.matrix_world.copy()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh = obj.data
    nloops = len(mesh.loops)
    old = mesh.color_attributes.active_color
    material = next((s.material for s in obj.material_slots if s.material), None)
    bsdf = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if material and material.use_nodes else None
    socket = bsdf.inputs['Base Color'] if bsdf else None
    image = socket.links[0].from_node.image if socket and socket.links and socket.links[0].from_node.type == 'TEX_IMAGE' else None
    if image and mesh.uv_layers.active:
        if image.name not in pixel_cache:
            w, h = image.size
            px = np.empty(w * h * 4, np.float32)
            image.pixels.foreach_get(px)
            pixel_cache[image.name] = px.reshape(h, w, 4)
        px = pixel_cache[image.name]
        h, w, _ = px.shape
        uvs = np.empty(nloops * 2, np.float32)
        mesh.uv_layers.active.data.foreach_get('uv', uvs)
        uvs = uvs.reshape(-1, 2)
        ix = np.minimum(w - 1, ((uvs[:, 0] % 1) * w).astype(np.int64))
        iy = np.minimum(h - 1, ((uvs[:, 1] % 1) * h).astype(np.int64))
        colour = px[iy, ix]
        baked = np.ones((nloops, 4), dtype=np.float32)
        baked[:, :3] = np.where(colour[:, :3] <= .04045, colour[:, :3] / 12.92, ((colour[:, :3] + .055) / 1.055) ** 2.4)
        print('baked texture', image.name, w, 'x', h, flush=True)
    elif old:
        cols = np.empty(len(old.data) * 4, np.float32)
        old.data.foreach_get('color', cols)
        cols = cols.reshape(-1, 4)
        if old.domain == 'POINT':
            vi = np.empty(nloops, np.int64)
            mesh.loops.foreach_get('vertex_index', vi)
            baked = cols[vi].copy()
        else:
            baked = cols[:nloops].copy()
        print('kept source vertex colours', flush=True)
    else:
        colour = socket.default_value if socket else material.diffuse_color if material else (0.92, 0.84, 0.68, 1)
        baked = np.tile(np.array(colour, dtype=np.float32), (nloops, 1))
        print('flat material colour', flush=True)
    baked[:, 3] = 1
    mesh.polygons.foreach_set('use_smooth', np.zeros(len(mesh.polygons), bool))
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    attribute = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attribute.data.foreach_set('color', baked.astype(np.float32).ravel())
    mesh.color_attributes.active_color = attribute
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    material = bpy.data.materials.get('nantianmen-vertex-colour') or bpy.data.materials.new('nantianmen-vertex-colour')
    material.use_nodes = True
    material.node_tree.nodes.clear()
    shader = material.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
    shader.inputs['Roughness'].default_value = .88
    vertex = material.node_tree.nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Col'
    material.node_tree.links.new(vertex.outputs['Color'], shader.inputs['Base Color'])
    out = material.node_tree.nodes.new('ShaderNodeOutputMaterial')
    material.node_tree.links.new(shader.outputs['BSDF'], out.inputs['Surface'])
    mesh.materials.clear()
    mesh.materials.append(material)
    mesh.polygons.foreach_set('material_index', np.zeros(len(mesh.polygons), np.int32))

bpy.ops.object.select_all(action='DESELECT')
for obj in meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
gate = bpy.context.object
gate.name = f'nantianmen-lv{args.level}'

# Remove small loose hanging ornaments inside the passage corridor (source coordinates, pre-normalisation).
if args.clear_corridor:
    x0, x1, z0, z1 = (float(v) for v in args.clear_corridor.split(','))
    # Delete only faces fully inside the box (small hanging ornaments); structure crossing
    # the box boundary is kept, so pillars, lintels and plaques survive.
    bm = bmesh.new(); bm.from_mesh(gate.data)
    drop = [f for f in bm.faces
            if all(x0 <= v.co.x <= x1 and z0 <= v.co.z <= z1 for v in f.verts)]
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='FACES')
    bm.to_mesh(gate.data); bm.free()
    print('cleared corridor faces', len(drop))

# Normalise: opening centre → x=0, deck → z=0 (Blender z-up pre-export), scale.
s = args.scale
stretch = args.x_stretch
gate.data.transform(Matrix.Diagonal((s * stretch, s, s, 1)) @ Matrix.Translation((-args.opening_x, 0, -args.deck_z)))
gate.location = (0, 0, 0)
gate.parent = None
for obj in list(bpy.data.objects):
    if obj != gate:
        bpy.data.objects.remove(obj, do_unlink=True)

def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)

def reduce(obj, budget):
    if triangles(obj) <= budget:
        return
    bpy.context.view_layer.objects.active = obj
    modifier = obj.modifiers.new('budget-decimate', 'DECIMATE')
    modifier.ratio = (budget - 40) / triangles(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    assert triangles(obj) <= budget

def export(obj, name):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=str(output / name), export_format='GLB', use_selection=True,
        export_animations=False, export_vertex_color='ACTIVE', export_normals=True)
    print(name, 'triangles', triangles(obj))

reduce(gate, args.triangles)
export(gate, f'nantianmen-lv{args.level}.glb')
lod = gate.copy()
lod.data = gate.data.copy()
lod.name = f'nantianmen-lv{args.level}-lod'
bpy.context.scene.collection.objects.link(lod)
reduce(lod, args.lod_triangles)
export(lod, f'nantianmen-lv{args.level}.lod.glb')
lod.hide_viewport = True
lod.hide_render = True
bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(source_dir / f'nantianmen-lv{args.level}.blend'), compress=True)
print('Verify: opening clears the 0.9x1.4 m train at y=0; inspect_and_preview.py both exports.')
