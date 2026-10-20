"""Clean the supplied passenger GLB; preserve its geometry and bake a small solid palette.

Usage: .blender-venv/bin/python games/garden/scripts/blender/passenger_from_ai.py SOURCE
The source is in the Drive folder in source-manifest.json, never Git. Build owns meshopt.
No new airplane geometry, textures, logos or official airline identity are authored here.
"""
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix

root = Path(__file__).resolve().parents[4]
source = Path(sys.argv[-1]).resolve()
output = root / 'games/garden/public/models/airport'
output.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert meshes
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
    material = bpy.data.materials.get('aircraft-body-colour') or bpy.data.materials.new('aircraft-body-colour')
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
plane = bpy.context.object
plane.name = 'passenger-plane'
plane.parent = None
for obj in list(bpy.data.objects):
    if obj != plane:
        bpy.data.objects.remove(obj, do_unlink=True)
positions = np.array([v.co[:] for v in plane.data.vertices])
lo, hi = positions.min(0), positions.max(0)
# Source inspection confirms the nose faces Blender -Y (glTF +Z).
scale = 4.8 / (hi[1] - lo[1])
plane.data.transform(Matrix.Diagonal((scale, scale, scale, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
plane.location = (0, 0, 0)
livery = plane.data.materials[0].copy()
livery.name = 'aircraft-livery-colour'
plane.data.materials.append(livery)

def palette(obj):
    mesh = obj.data
    colours = mesh.color_attributes.active_color
    for p in mesh.polygons:
        sampled = np.mean([colours.data[li].color[:3] for li in p.loop_indices], axis=0)
        r, g, b = sampled
        x, y, z = np.mean([mesh.vertices[i].co[:] for i in p.vertices], axis=0)
        # Whole tail/wing-tip paint regions avoid a fragmented texture-derived fuselage stripe.
        accent = (y > 1.25 and z > 1.05) or abs(x) > 1.7
        dark = max(sampled) < .2 and not accent
        # The supplied paint has no logos; keep windows, cream body and muted teal paint.
        c = (.065, .13, .16) if dark else (.19, .42, .39) if accent else (.84, .82, .74)
        p.material_index = 1 if accent else 0
        p.use_smooth = False
        for li in p.loop_indices:
            colours.data[li].color = (*c, 1)

def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)

def reduce(obj, budget):
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new('budget-decimate', 'DECIMATE')
    mod.ratio = min(1, (budget - 60) / triangles(obj))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    assert triangles(obj) <= budget

def export(obj, name):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    palette(obj)
    bpy.ops.export_scene.gltf(filepath=str(output / name), export_format='GLB', use_selection=True,
        export_animations=False, export_vertex_color='ACTIVE', export_normals=True)
    print(name, triangles(obj))

palette(plane)
reduce(plane, 14000)
export(plane, 'passenger.glb')
lod = plane.copy()
lod.data = plane.data.copy()
lod.name = 'passenger-lod'
bpy.context.scene.collection.objects.link(lod)
reduce(lod, 3000)
export(lod, 'passenger.lod.glb')
# Save only cleaned mesh/material data, without the 4K source images.
for image in list(bpy.data.images):
    bpy.data.images.remove(image)
for material in list(bpy.data.materials):
    if material.users == 0:
        bpy.data.materials.remove(material)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'assets/garden/blender/passenger-plane.blend'))
