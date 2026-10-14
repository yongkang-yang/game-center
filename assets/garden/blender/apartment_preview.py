"""Render the BD178 interior, export live edits, and leave Blender on its overview."""
import bpy
import ast
import json
import math
import re
from pathlib import Path
from mathutils import Vector

REPO = Path(DUET_INTERIOR_ROOT)
SOURCE = REPO/'assets/garden/blender'
OUTPUT = REPO/'games/garden/public/models/interior'
scene = bpy.data.scenes['Duet Garden - Apartment Interior BD178']
bpy.context.window.scene = scene
root = scene.objects['apartment_interior']
LAYOUT = json.loads((SOURCE/'apartment-layout.json').read_text())
# Reuse the builder's export function without rebuilding an edited .blend.
tree = ast.parse((SOURCE/'apartment_interior.py').read_text(encoding='utf-8'))
export_def = next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='export_asset')
exec(compile(ast.Module(body=[export_def],type_ignores=[]),'interior_export','exec'))
visibility = {o.name:(o.hide_get(),o.hide_render) for o in root.children_recursive}
for o in root.children_recursive:
    o.hide_set(False);o.hide_render=False
export_asset('apartment-interior.glb',[root,*root.children_recursive])
architecture = [root,scene.objects['floorplan_origin'],*[o for name in ['floors','walls_lower','walls_upper','ceilings','doors_and_windows'] for o in [scene.objects[name],*scene.objects[name].children_recursive]]]
export_asset('apartment-structure.glb',architecture)
for o in root.children_recursive:
    hidden,render = visibility[o.name]
    o.hide_set(hidden);o.hide_render=render

scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
transforms = [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items]
if transforms==['NONE']:
    # OCIO choices are dynamic and are not listed by static RNA on Blender 5.2.
    try:
        scene.view_settings.view_transform='BD178_ENUM_QUERY'
    except TypeError as error:
        transforms=re.findall(r"'([^']+)'",str(error))
if 'AgX' in transforms:
    scene.view_settings.view_transform = next(t for t in transforms if t=='AgX')
scene.view_settings.exposure = -.35
scene.render.resolution_x,scene.render.resolution_y = 1400,1000
camera = scene.camera
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 13
camera.location = (11,-14,14)
camera.rotation_euler = (Vector((0,0,.5))-camera.location).to_track_quat('-Z','Y').to_euler()
scene.render.filepath = str(SOURCE/'apartment-interior-overview.png')
bpy.ops.render.render(write_still=True)

# A true orthographic plan view for checking adjacency and the entrance recess.
for obj in scene.objects['walls_upper'].children_recursive:
    obj.hide_render = True
for obj in root.children_recursive:
    if obj.get('furniture') and 'pendant' in obj['furniture']:
        for child in obj.children_recursive:
            child.hide_render = True
camera.location = (0,0,15)
camera.rotation_euler = (0,0,0)
camera.data.ortho_scale = 10
scene.render.resolution_x=scene.render.resolution_y=1200
scene.render.filepath = str(SOURCE/'apartment-interior-plan.png')
bpy.ops.render.render(write_still=True)
for o in root.children_recursive:
    o.hide_render = visibility[o.name][1]

# Room details reproduce the viewing side of each supplied photograph.
door_rotations={name:scene.objects[name].rotation_euler.copy() for name in json.loads((OUTPUT/'manifest.json').read_text())['doors']}
for name in door_rotations:
    scene.objects[name].rotation_euler.z=0
for obj in scene.objects['walls_upper'].children_recursive:
    obj.hide_render=False
for obj in [scene.objects['ceilings'],*scene.objects['ceilings'].children_recursive]:
    obj.hide_render=False
shots = {
    'bedroom':((-.55,.08,2.25),(-2.45,1.78,1.38),64),
    'living':((-.02,-.59,2.14),(2.08,2.05,1.06),68),
    'kitchen':((-1.68,-1.69,1.74),(-3.44,-1.68,1.03),74),
    'bathroom':((1.48,-2.77,1.90),(3.00,-2.45,1.18),80),
}
camera.data.type = 'PERSP'
scene.render.resolution_x,scene.render.resolution_y = 1100,800
for room,(eye,target,fov) in shots.items():
    if room not in globals().get('DUET_PREVIEW_ROOMS',list(shots)):
        continue
    camera.location = eye
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.angle = math.radians(fov)
    scene.render.filepath = str(SOURCE/('apartment-'+room+'.png'))
    bpy.ops.render.render(write_still=True)

for name,rotation in door_rotations.items():
    scene.objects[name].rotation_euler=rotation
for o in root.children_recursive:
    o.hide_render=visibility[o.name][1]

camera.data.type = 'ORTHO'
camera.data.ortho_scale = 13
camera.location = (11,-14,14)
camera.rotation_euler = (Vector((0,0,.5))-camera.location).to_track_quat('-Z','Y').to_euler()
scene.render.resolution_x,scene.render.resolution_y = 1400,1000
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.type='MATERIAL'
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
bpy.context.view_layer.objects.active=root
bpy.data.libraries.write(str(SOURCE/'apartment-interior.blend'),{scene},fake_user=True,compress=True)
print('Exported both GLBs and refreshed requested previews; Blender restored to overview.')
