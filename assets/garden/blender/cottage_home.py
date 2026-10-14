"""Merge the apartment with the existing game's tiled roof and porch.

Run after apartment_interior.py. The same door/window meshes serve both sides.
"""
import bpy
import ast
import json
from pathlib import Path
from mathutils import Vector
from math import radians

REPO = Path(DUET_INTERIOR_ROOT)
SOURCE = REPO/'assets/garden/blender'
OUTPUT = REPO/'games/garden/public/models/interior'
manifest = json.loads((OUTPUT/'manifest.json').read_text())
parts = json.loads((SOURCE/'cottage-exterior-parts.json').read_text())
source_scene = bpy.data.scenes['Duet Garden - Apartment Interior BD178']
source_root = source_scene.objects['apartment_interior']
name = 'Duet Garden - Cottage Home BD178'
old = bpy.data.scenes.get(name)
scene = bpy.data.scenes.new(name+' - building')
bpy.context.window.scene = scene
if old:
    owned = list(old.objects)
    bpy.data.scenes.remove(old)
    for obj in reversed(owned):
        bpy.data.objects.remove(obj,do_unlink=True)
scene.name = name
scene.unit_settings.system = 'METRIC'

# Builder helpers create geometry in the currently selected scene.
tree = ast.parse((SOURCE/'apartment_interior.py').read_text(encoding='utf-8'))
defs = [node for node in tree.body if isinstance(node,(ast.Import,ast.ImportFrom,ast.FunctionDef))]
exec(compile(ast.Module(body=defs,type_ignores=[]),'home_helpers','exec'))
MATS = {m.name.removeprefix('BD178_').split('.')[0]:m for m in bpy.data.materials if m.name.startswith('BD178_')}
root = empty('cottage_home',asset='BD-178',units='island_units',interior_scale=parts['interior_scale'])
mapping = {}
for original in [source_root,*source_root.children_recursive]:
    obj = original.copy()
    if original.type=='MESH':
        obj.data = original.data.copy()
    obj.name = 'home_'+original.name
    scene.collection.objects.link(obj)
    obj.hide_render = False
    mapping[original] = obj
for original,obj in mapping.items():
    obj.parent = mapping.get(original.parent,root)
interior = mapping[source_root]
mount = parts['interior_position']
interior.location = (mount[0],-mount[2],mount[1])
interior.scale = (parts['interior_scale'],)*3

exterior_names = []
for part in parts['parts']:
    group = empty('cottage_'+part['name'],root,exterior_only=True)
    # Exported positions use Three.js axes: X, up Y, Z.
    group.location = (part['position'][0],-part['position'][2],part['position'][1])
    group.scale = (part['scale'][0],part['scale'][2],part['scale'][1])
    exterior_names.append(group.name)
    for i,geometry in enumerate(part['meshes']):
        positions = geometry['positions']
        verts = [(positions[j],-positions[j+2],positions[j+1]) for j in range(0,len(positions),3)]
        mesh = bpy.data.meshes.new(group.name+str(i))
        mesh.from_pydata(verts,[],[(j,j+1,j+2) for j in range(0,len(verts),3)])
        attribute = mesh.color_attributes.new(name='Cottage Palette',type='FLOAT_COLOR',domain='POINT')
        colors = geometry['colors']
        for j,color in enumerate(attribute.data):
            color.color = (*colors[j*3:j*3+3],1)
        mat = bpy.data.materials.new('Cottage Palette')
        mat.use_nodes = True
        bsdf = next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        bsdf.inputs['Roughness'].default_value = .92
        vertex = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        vertex.layer_name = 'Cottage Palette'
        mat.node_tree.links.new(vertex.outputs['Color'],bsdf.inputs['Base Color'])
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(group.name+'_mesh',mesh)
        scene.collection.objects.link(obj)
        obj.parent = group

# Exterior decoration is attached to the exact existing window frame, not to a
# second window. It can be hidden indoors without changing the shared sashes.
for window in manifest['windows']:
    frame = scene.objects['home_'+window['frame']]
    outside = -.12 if window['room']!='kitchen' else .12
    trim = empty('cottage_shutters_'+window['frame'],frame,exterior_only=True)
    exterior_names.append(trim.name)
    low = window['position'][2]-window['height']/2
    z = window['position'][2]
    w,h = window['width'],window['height']
    for sign in [-1,1]:
        x = sign*(w/2+.15)
        box('blue_shutter',trim,(x,outside,z),(.22,.045,h),'metal',.008)
        for j in range(10):
            box('shutter_slats',trim,(x,outside*1.16,low+.09+j*(h-.18)/9),(.20,.014,.025),'white')
    box('window_flower_box',trim,(0,outside*1.6,low-.13),(w+.08,.25,.23),'wood',.018)
    for j in range(5):
        box('flower_box_leaf',trim,((j-2)*w/6,outside*1.6,low+.01),(.045,.07,.14),'leaf2',.014)

for owner in [o for o in root.children_recursive if o.type=='EMPTY']:
    if owner.name!='home_floors':
        join_direct_meshes(owner)
home_manifest = {**manifest,'root':'cottage_home','model':'cottage-home.glb',
    'units':'island_units','source_units':'metres',
    'source':'assets/garden/blender/cottage-home.blend','exterior_included':True,
    'interior_root':interior.name,'interior_scale':parts['interior_scale'],
    'ceilings':['home_'+n for n in manifest['ceilings']],
    'interior_position':parts['interior_position'],'exterior_nodes':exterior_names,
    'entry':'entry_front_hinge','cutaway_hide':['home_'+n for n in manifest['cutaway_hide']],
    'doors':['home_'+name for name in manifest['doors']],
    'rooms':{k:{**v,'node':'home_'+v['node'],'floor':'home_'+v['floor']} for k,v in manifest['rooms'].items()},
    'interactions':[{**part,'node':'home_'+part['node']} for part in manifest['interactions']],
    'windows':[{**window,'frame':'home_'+window['frame']} for window in manifest['windows']],
    'photos':[{**photo,'node':'home_'+photo['node']} for photo in manifest['photos']],
    'furniture_groups':['home_'+name for name in manifest['furniture_groups']],
    'equipment':{**manifest['equipment'],'node':'home_'+manifest['equipment']['node']},
    'assumptions':manifest['assumptions'][:-1]+['The existing tiled roof and porch style is retained; ground-floor openings follow the real apartment layout and share the same door/window meshes inside and outside.'],
}
mesh_objects = [obj for obj in root.children_recursive if obj.type=='MESH']
home_manifest['triangles'] = sum(sum(len(poly.vertices)-2 for poly in obj.data.polygons) for obj in mesh_objects)
home_manifest['mesh_objects'] = len(mesh_objects)
(OUTPUT/'home-manifest.json').write_bytes((json.dumps(home_manifest,ensure_ascii=False,indent=2)+'\n').encode('utf-8'))
export_asset('cottage-home.glb',[root,*root.children_recursive])

# Save a furnished cutaway for the user's Blender review.
for name in exterior_names+home_manifest['cutaway_hide']:
    parent = scene.objects[name]
    for obj in [parent,*parent.children_recursive]:
        obj.hide_set(True)
        obj.hide_render = True
camera_data = bpy.data.cameras.new('Cottage Home Camera')
camera = bpy.data.objects.new('Cottage Home Camera',camera_data)
scene.collection.objects.link(camera)
camera.location = (5,-6,6)
camera.rotation_euler = (Vector((0,0,.7))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 5.7
scene.camera = camera
scene.world = source_scene.world
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
for label,position,energy in [('Key',(4,-5,8),400),('Fill',(-4,-2,5),160)]:
    data = bpy.data.lights.new('Home '+label,'AREA')
    data.energy,data.size = energy,5
    light = bpy.data.objects.new('Home '+label,data)
    scene.collection.objects.link(light)
    light.location = position
    light.rotation_euler = (Vector((0,0,0))-light.location).to_track_quat('-Z','Y').to_euler()
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_cavity = True
scene.render.resolution_x,scene.render.resolution_y = 1400,1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective = 'CAMERA'
        area.spaces.active.shading.type = 'MATERIAL'
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.data.libraries.write(str(SOURCE/'cottage-home.blend'),{scene},fake_user=True,compress=True)
scene.render.filepath = str(SOURCE/'cottage-home-cutaway.png')
if globals().get('DUET_RENDER_PREVIEWS',True):
    bpy.ops.render.render(write_still=True)
entry = scene.objects['home_entry_front_hinge']
entry_rotation = entry.rotation_euler.copy()
entry.rotation_euler.z = 0
for name in exterior_names+home_manifest['cutaway_hide']:
    parent = scene.objects[name]
    for obj in [parent,*parent.children_recursive]:
        obj.hide_set(False)
        obj.hide_render = False
scene.render.filepath = str(SOURCE/'cottage-home-exterior.png')
camera_pose = (camera.location.copy(),camera.rotation_euler.copy(),camera_data.ortho_scale)
camera.location = (6,-8,6.3)
camera.rotation_euler = (Vector((0,0,1.6))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.ortho_scale = 7
if globals().get('DUET_RENDER_PREVIEWS',True):
    bpy.ops.render.render(write_still=True)
camera.location,camera.rotation_euler,camera_data.ortho_scale = camera_pose
entry.rotation_euler = entry_rotation
# The saved scene now opens at human eye height with complete walls and ceiling.
# The cutaway camera is kept as an optional modelling view, not the game view.
overview = camera.copy()
overview.data = camera.data.copy()
overview.name = 'Cottage Cutaway Review Camera'
scene.collection.objects.link(overview)
for fixture in [*manifest['fixtures'],{'position':[4.46,5.40,2.40]}]:
    data = bpy.data.lights.new('Home Interior Light','POINT')
    data.energy,data.shadow_soft_size = 10,.10
    light = bpy.data.objects.new('Home Interior Light',data)
    scene.collection.objects.link(light)
    light.parent = interior
    light.location = (fixture['position'][0]-3.98,-(fixture['position'][1]-3.10),fixture['position'][2]-.04)
bpy.context.view_layer.update()
camera_data.type = 'PERSP'
camera_data.angle = radians(72)
camera_data.clip_start = .002
camera.location = interior.matrix_world @ Vector((.48,-2.80,1.62))
target = interior.matrix_world @ Vector((.48,-1.1,1.62))
camera.rotation_euler = (target-camera.location).to_track_quat('-Z','Y').to_euler()
scene.render.filepath = str(SOURCE/'cottage-home-walk-in.png')
bpy.data.libraries.write(str(SOURCE/'cottage-home.blend'),{scene},fake_user=True,compress=True)
if globals().get('DUET_RENDER_PREVIEWS',True):
    bpy.ops.render.render(write_still=True)
print('Merged cottage with white walls and complete ceiling; saved eye-height entry camera.')
