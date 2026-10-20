"""Inspect a .glb and render quick previews from fixed angles (Workbench, no GPU needed).

  .blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py model.glb out_dir/

Prints objects, triangle count, materials (and whether they use textures), animation clips, and size;
writes out_dir/<name>_{front,side,three_quarter,top}.png for the review step in AGENTS.md.
"""
import math, os, sys
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
four_views = '--four-views' in argv
args = [a for a in argv if a != '--four-views']
src, out = args[-2], args[-1]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
bpy.context.view_layer.update()  # imported node rotations/parents must be evaluated before framing
# glTF armatures create hidden Icosphere controls; exclude them from both framing and model counts.
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.visible_get()]
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
textured = [m.name for m in bpy.data.materials if m.node_tree and any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes)]
print(f'file: {os.path.basename(src)}  {os.path.getsize(src) / 1024:.0f} KB')
print(f'objects: {len(bpy.data.objects)}  meshes: {len(meshes)}  triangles: {tris}')
print(f'materials: {len(bpy.data.materials)}  with textures: {textured or "none"}')
print(f'animations: {[a.name for a in bpy.data.actions]}')

# frame the model and render four angles
lo = Vector((math.inf,) * 3); hi = Vector((-math.inf,) * 3)
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
center, size = (lo + hi) / 2, max((hi - lo).length, 0.01)
scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'; scene.display.shading.color_type = 'VERTEX' if any(o.data.color_attributes for o in meshes) else 'TEXTURE' if textured else 'MATERIAL'
scene.render.resolution_x, scene.render.resolution_y = 640, 480
scene.render.film_transparent = True
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
name = os.path.splitext(os.path.basename(src))[0]
views = {'front': (0, 0), 'back': (180, 0), 'left': (-90, 0), 'right': (90, 0)} if four_views else {'front': (0, 10), 'side': (90, 10), 'three_quarter': (40, 25), 'top': (0, 80)}
if four_views:
    # Blender's orthographic scale is the image width; leave enough vertical room on landscape output.
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.15 * max(1, scene.render.resolution_x / scene.render.resolution_y)
for view, (az, el) in views.items():
    a, e = math.radians(az), math.radians(el)
    # glTF +Z forward is Blender -Y after import; look at the model's front
    cam.location = center + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * size * 1.6
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(out, f'{name}-{view}.png' if four_views else f'{name}_{view}.png')
    bpy.ops.render.render(write_still=True)
print('previews in', out)
