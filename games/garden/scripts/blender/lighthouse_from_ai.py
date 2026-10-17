"""BD-291 route C: clean the USER'S supplied lighthouse, never rebuild the island.

  .blender-venv/bin/python games/garden/scripts/blender/lighthouse_from_ai.py \
    assets/garden/blender/lighthouse-ai.glb --lamp 0,4.3,-0.05

Inspect the supplied model first and set --lamp to its actual lantern-room centre
AFTER normalising to 5.6 m height, in glTF coordinates (x right, y up, z front).
Outputs uncompressed GLBs (build.mjs owns compression) and the editable .blend.
The lamp marker has identical coordinates in both LODs; runtime light is separate.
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
parser.add_argument('--lamp', required=True, help='verified x,y,z at game scale')
parser.add_argument('--height', type=float, default=5.6)
parser.add_argument('--triangles', type=int, default=14000)
parser.add_argument('--lod-triangles', type=int, default=3500)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None)
assert 1000 <= args.lod_triangles <= args.triangles <= 50000
root = Path(__file__).resolve().parents[4]
output = root / 'games/garden/public/models/lighthouse'
source_dir = root / 'assets/garden/blender'
output.mkdir(parents=True, exist_ok=True)
source_dir.mkdir(parents=True, exist_ok=True)
lamp = tuple(float(x) for x in args.lamp.split(','))
assert len(lamp) == 3 and 0 < lamp[1] < args.height, 'verify lamp centre inside the tower height'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path(args.source).resolve()))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert meshes, 'supplied GLB has no tower mesh'

# Bake every material to loop colours BEFORE dropping UVs/decimation. Support textured,
# solid-colour and already vertex-coloured exports, rather than assuming one mesh/material.
for obj in meshes:
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.matrix_world = obj.matrix_world.copy()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mesh = obj.data
    old = mesh.color_attributes.active_color
    baked = np.ones((len(mesh.loops), 4), dtype=np.float32)
    if old:
        for polygon in mesh.polygons:
            for li in polygon.loop_indices:
                index = mesh.loops[li].vertex_index if old.domain == 'POINT' else li
                baked[li] = old.data[index].color
    for polygon in mesh.polygons:
        material = obj.material_slots[polygon.material_index].material if obj.material_slots else None
        bsdf = next((n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if material and material.use_nodes else None
        socket = bsdf.inputs['Base Color'] if bsdf else None
        image = socket.links[0].from_node.image if socket and socket.links and socket.links[0].from_node.type == 'TEX_IMAGE' else None
        if image and mesh.uv_layers.active:
            # Cache image pixels instead of reading a multi-MB buffer for each polygon.
            if image.name not in globals().setdefault('pixel_cache', {}):
                w, h = image.size
                px = np.empty(w * h * 4, np.float32)
                image.pixels.foreach_get(px)
                pixel_cache[image.name] = px.reshape(h, w, 4)
            px = pixel_cache[image.name]
            h, w, _ = px.shape
            for li in polygon.loop_indices:
                uv = mesh.uv_layers.active.data[li].uv
                colour = px[min(h - 1, int((uv.y % 1) * h)), min(w - 1, int((uv.x % 1) * w))].copy()
                colour[:3] = np.where(colour[:3] <= .04045, colour[:3] / 12.92, ((colour[:3] + .055) / 1.055) ** 2.4)
                baked[li] = colour
        elif not old:
            colour = socket.default_value if socket else material.diffuse_color if material else (0.92, 0.84, 0.68, 1)
            for li in polygon.loop_indices:
                baked[li] = colour
        polygon.use_smooth = False
    baked[:, 3] = 1
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    attribute = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attribute.data.foreach_set('color', baked.ravel())
    mesh.color_attributes.active_color = attribute
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    material = bpy.data.materials.get('lighthouse-vertex-colour') or bpy.data.materials.new('lighthouse-vertex-colour')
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
    for polygon in mesh.polygons:
        polygon.material_index = 0

bpy.ops.object.select_all(action='DESELECT')
for obj in meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
tower = bpy.context.object
tower.name = 'lighthouse-body'
positions = np.array([v.co[:] for v in tower.data.vertices])
lo, hi = positions.min(0), positions.max(0)
scale = args.height / (hi[2] - lo[2])
tower.data.transform(Matrix.Diagonal((scale, scale, scale, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
tower.location = (0, 0, 0)
# Reuse the supplied lantern panes as an independently controlled emitting material. The original
# glass is opaque geometry; a runtime bulb inside it would otherwise be completely hidden.
panes = tower.data.materials[0].copy()
panes.name = 'lighthouse-lantern-colour'
tower.data.materials.append(panes)
colour = tower.data.color_attributes.active_color
pane_count = 0
for polygon in tower.data.polygons:
    z = sum(tower.data.vertices[i].co.z for i in polygon.vertices) / len(polygon.vertices)
    c = np.mean([colour.data[li if colour.domain == 'CORNER' else tower.data.loops[li].vertex_index].color[:3] for li in polygon.loop_indices], axis=0)
    if lamp[1] - .25 < z < lamp[1] + .17 and c[0] > .45 and c[1] > .28 and c[0] > c[2] * 1.7 and c[1] > c[2] * 1.2:
        polygon.material_index = 1
        pane_count += 1
assert pane_count, 'inspect the actual lantern panes before exporting'
print('lantern faces', pane_count)
# The 4096px source albedo contains weathering and baked shadows. Sampling it literally
# makes isolated dark faces in-game. Classify architectural regions at the verified game
# scale, then use a small warm palette. Geometry, not darkness, identifies door/rail accents:
# a dark stain on the white shaft must never become a preserved "accent".
# All colours below are LINEAR, matching Blender Col and glTF COLOR_0.
PALETTE = {
    'wall': np.array((.82, .79, .72)),
    'stone': np.array((.60, .55, .47)),
    'rail': np.array((.25, .18, .13)),
    'wood': np.array((.29, .16, .085)),
    'red': np.array((.48, .075, .05)),
    'glass': np.array((.88, .64, .29)),
    'window': np.array((.85, .48, .11)),
}

def clean_surfaces(obj):
    mesh = obj.data
    colour = mesh.color_attributes.active_color
    # Polygon centres need updating after the normalisation transform / decimation.
    centres = np.array([np.mean([mesh.vertices[i].co[:] for i in p.vertices], axis=0) for p in mesh.polygons])
    sampled = np.array([np.mean([colour.data[li].color[:3] for li in p.loop_indices], axis=0) for p in mesh.polygons])
    regions = []
    for p, (x, y, z), c in zip(mesh.polygons, centres, sampled):
        h = z / args.height
        door = -.65 < y < -args.height * .0625 and abs(x) < .29 and .32 < z < 1.23
        window = abs(y) > args.height * .0625 and abs(x) < .18 and (1.40 < z < 2.02 or 2.65 < z < 3.25)
        hardware = .08 < x < .19 and -.69 < y < -.61 and .64 < z < .76
        amber = c[0] > .28 and c[0] > c[2] * 1.9 and c[1] > c[2] * 1.3
        if p.material_index == 1:
            region = 'glass'
        elif hardware or (window and amber):
            region = 'window'
        elif door:
            region = 'window' if amber and c[0] > .55 else 'wood'
        elif h < .065:
            region = 'stone'
        elif h < .70:
            region = 'wall'
        elif h < .755 and (x*x + y*y) ** .5 > .63:
            region = 'rail'
        else:
            region = 'red'
        regions.append(region)
    # A local angular/height median suppresses single-face outliers. Even that median
    # only contributes 6% to the dominant paint, with an absolute 0.006/channel bound:
    # broad weathered areas cannot survive as grey islands. Accents stay solid palette
    # colours, and each polygon gets ONE colour, including after topology reduction.
    buckets = {}
    for i, ((x, y, z), region) in enumerate(zip(centres, regions)):
        if region == 'wall':
            key = (int(z / .5), int((np.arctan2(y, x) + np.pi) / (np.pi / 4)))
            buckets.setdefault(key, []).append(i)
    clean = np.ones((len(mesh.loops), 4), dtype=np.float32)
    for i, (p, region) in enumerate(zip(mesh.polygons, regions)):
        c = PALETTE[region].copy()
        if region == 'wall':
            x, y, z = centres[i]
            key = (int(z / .5), int((np.arctan2(y, x) + np.pi) / (np.pi / 4)))
            median = np.median(sampled[buckets[key]], axis=0)
            local = c + np.clip((median - c) * .06, -.006, .006)
            c = local + np.clip((sampled[i] - median) * .06, -.006, .006)
            # The complete shaft stays within the same narrow warm-white envelope.
            c = np.clip(c, PALETTE['wall'] - .006, PALETTE['wall'] + .006)
        clean[list(p.loop_indices), :3] = c
        p.use_smooth = False
    colour.data.foreach_set('color', clean.ravel())
    print(obj.name, 'clean regions', {r: regions.count(r) for r in PALETTE})

clean_surfaces(tower)
# Drop imported parents/cameras/lights; tower is the sole asset, plus an explicit lamp anchor.
tower.parent = None
for obj in list(bpy.data.objects):
    if obj != tower:
        bpy.data.objects.remove(obj, do_unlink=True)
marker = bpy.data.objects.new('lighthouse-lamp-anchor', None)
bpy.context.scene.collection.objects.link(marker)
marker.location = (lamp[0], -lamp[2], lamp[1])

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
    marker.select_set(True)
    bpy.context.view_layer.objects.active = obj
    clean_surfaces(obj)
    bpy.ops.export_scene.gltf(filepath=str(output / name), export_format='GLB', use_selection=True,
        export_animations=False, export_vertex_color='ACTIVE', export_normals=True)
    print(name, 'triangles', triangles(obj))

reduce(tower, args.triangles)
export(tower, 'lighthouse.glb')
lod = tower.copy()
lod.data = tower.data.copy()
lod.name = 'lighthouse-lod'
bpy.context.scene.collection.objects.link(lod)
# Preserve the supplied rounded finial and doorway exactly. A uniform collapse creates a diagonal
# across the door and turns the top sphere into a spike; the larger plain tower can take the reduction.
protected = lod.copy()
protected.data = lod.data.copy()
protected.name = 'lighthouse-lod-protected'
bpy.context.scene.collection.objects.link(protected)
def preserve(point):
    return point.z > args.height * .9214 or (args.height * .009 < point.z < args.height * .277
        and abs(point.x) < args.height * .0822 and point.y < -args.height * .0625)
for obj, keep_protected in [(lod, False), (protected, True)]:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    remove = [face for face in bm.faces if preserve(face.calc_center_median()) != keep_protected]
    bmesh.ops.delete(bm, geom=remove, context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
protected_triangles = triangles(protected)
assert protected_triangles < args.lod_triangles, 'LOD budget must retain the verified door and finial'
reduce(lod, args.lod_triangles - protected_triangles)
bpy.ops.object.select_all(action='DESELECT')
lod.select_set(True)
protected.select_set(True)
bpy.context.view_layer.objects.active = lod
bpy.ops.object.join()
print('protected LOD triangles', protected_triangles)
export(lod, 'lighthouse-lod.glb')
lod.hide_viewport = True
lod.hide_render = True
bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(source_dir / 'lighthouse.blend'), compress=True)
print('Verify compressed output: full <=600 KB, distant <=150 KB; inspect_and_preview.py both exports.')
