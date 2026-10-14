"""BD-178: real-plan interior only. Run in Blender with DUET_INTERIOR_ROOT.

The existing island cottage exterior is intentionally outside this asset.
Coordinates in helpers follow the drawing: x right, y down, z height (metres).
"""
import bpy
import bmesh
import json
import math
import random
from pathlib import Path
from mathutils import Vector

REPO = Path(DUET_INTERIOR_ROOT)
SOURCE = REPO/'assets/garden/blender'
OUTPUT = REPO/'games/garden/public/models/interior'
OUTPUT.mkdir(parents=True,exist_ok=True)
LAYOUT = json.loads((SOURCE/'apartment-layout.json').read_text())
SCENE_NAME = 'Duet Garden - Apartment Interior BD178'
old = bpy.data.scenes.get(SCENE_NAME)
scene = bpy.data.scenes.new(SCENE_NAME+' - building')
bpy.context.window.scene = scene
if old:
    owned = list(old.objects)
    bpy.data.scenes.remove(old)
    for obj in reversed(owned):
        bpy.data.objects.remove(obj,do_unlink=True)
scene.name = SCENE_NAME
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1


def material(name,color,roughness=.75,alpha=1,metallic=0,emission=0):
    mat = bpy.data.materials.new('BD178_'+name)
    rgb = [int(color[i:i+2],16)/255 for i in (0,2,4)]
    rgb = [v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
    mat.diffuse_color = (*rgb,alpha)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*rgb,alpha)
    node.inputs['Roughness'].default_value = roughness
    node.inputs['Metallic'].default_value = metallic
    node.inputs['Alpha'].default_value = alpha
    if emission:
        node.inputs['Emission Color'].default_value = (*rgb,1)
        node.inputs['Emission Strength'].default_value = emission
    if alpha<1:
        try:
            mat.surface_render_method = 'BLENDED'
        except (TypeError,AttributeError):
            pass
    return mat


COLORS = {
    'wall':'FAFAF7','ceiling':'FFFFFF','trim':'FFEFDF','floor':'C5AF94',
    'floor2':'CFBA9D','floor3':'BDA68C','wood':'BC8653','wood2':'AD784B',
    'white':'F8F1E7','linen':'FFEFDF','sand':'B9AB9C','blanket':'8C7775',
    'black':'373D3C','metal':'53656A','glass':'B9D4D1','mirror':'B8C7C8',
    'leaf':'427B44','leaf2':'78AB54','olive':'77805A','olive2':'8B9270',
    'olive3':'626B49','tile':'D9D0BC','grout':'BEB6A6','soil':'785338',
    'pot':'BD7353','paper':'F5E9D4','bulb':'FFDF9D','screen':'293339',
}
MATS = {k:material(k,v,alpha=.18 if k=='glass' else 1,
                   metallic=.65 if k in ('mirror','metal') else 0,
                   roughness=.18 if k in ('glass','mirror') else .8,
                   emission=1.5 if k=='bulb' else 0) for k,v in COLORS.items()}


def empty(name,parent=None,at=(0,0,0),**extras):
    o = bpy.data.objects.new(name,None)
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = (at[0],-at[1],at[2])
    for k,v in extras.items():
        o[k] = v
    return o


root = empty('apartment_interior',asset='BD-178',units='metres',exterior_included=False)
origin = empty('floorplan_origin',root,(-3.98,-3.10,0))
floors = empty('floors',origin)
walls_lower = empty('walls_lower',origin)
walls_upper = empty('walls_upper',origin)
ceilings = empty('ceilings',origin,cutaway_hide=True)
openings = empty('doors_and_windows',origin)
rooms = {key:empty('room_'+key,origin,room=key,label=data['label']) for key,data in LAYOUT['rooms'].items()}
rooms['equipment'] = empty('room_equipment',origin,room='equipment',label='设备柜')
FIXTURES = []
INTERACTIONS = []
WINDOWS = []


def interactive(name,parent,at,room,label,angle,kind='cabinet',axis='+Y',default_open=False):
    o = empty(name,parent,at,interactive=True,interaction_id=name,hinge_axis=axis,
              open_degrees=angle,default_open=default_open,room=room,label=label)
    INTERACTIONS.append({'id':name,'node':o.name,'room':room,'label':label,'kind':kind,
                         'axis':axis,'open_degrees':angle,'default_open':default_open,
                         'structure':kind in ('door','window')})
    if default_open:
        o.rotation_euler.z = math.radians(angle)
    return o


def box(name,parent,at,size,mat='white',bevel=0,angle=0):
    # Build locally without a context-dependent operator for every floorboard.
    mesh = bpy.data.meshes.new(name)
    verts = [(sx*size[0]/2,sy*size[1]/2,sz*size[2]/2) for sz in [-1,1] for sy in [-1,1] for sx in [-1,1]]
    mesh.from_pydata(verts,[],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)])
    if bevel:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=bevel,segments=1,affect='EDGES',clamp_overlap=True)
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
    o = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = (at[0],-at[1],at[2])
    o.rotation_euler.z = -angle
    o.data.materials.append(MATS[mat])
    return o


def polygon_slab(name,parent,points,mat='floor',bottom=-.12,top=0):
    points = [(x,-y) for x,y in points]
    area = sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]+points[:1]))
    if area<0:
        points.reverse()
    n = len(points)
    verts = [(x,y,z) for z in [bottom,top] for x,y in points]
    faces = [tuple(reversed(range(n))),tuple(n+i for i in range(n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(MATS[mat])
    o = bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.parent = parent
    return o


for room,data in LAYOUT['rooms'].items():
    polygon_slab('floor_'+room,floors,data['polygon'],'tile' if room=='bathroom' else 'floor')['room'] = room

# Continuous white slabs cover the room boundaries and door thresholds. The
# balcony stays outdoors; the underside is a real face visible when looking up.
polygon_slab('ceiling_main',ceilings,[[-.18,-.18],[8.14,-.18],[8.14,4.65],[7.70,4.65],[7.70,6.70],[5.0,6.70],[5.0,6.36],[-.18,6.36]],
             'ceiling',bottom=LAYOUT['wall_height'],top=LAYOUT['wall_height']+.10)

DOORS = []


def wall(name,a,b,thickness=.10,holes=(),cutaway=True):
    length = math.hypot(b[0]-a[0],b[1]-a[1])
    direction = ((b[0]-a[0])/length,(b[1]-a[1])/length)
    angle = math.atan2(direction[1],direction[0])
    lows = empty(name+'_lower',walls_lower,wall=name)
    highs = empty(name+'_upper',walls_upper,wall=name,cutaway_hide=cutaway)
    edges = sorted({0,length,*[max(0,min(length,c+s*w/2)) for c,w,low,high,kind in holes for s in [-1,1]]})
    for start,end in zip(edges,edges[1:]):
        mid = (start+end)/2
        hole = next((h for h in holes if abs(mid-h[0])<h[1]/2),None)
        intervals = [(0,LAYOUT['wall_height'])] if hole is None else [(0,hole[2]),(hole[3],LAYOUT['wall_height'])]
        for low,high in intervals:
            for z0,z1,owner in [(low,min(high,.95),lows),(max(low,.95),high,highs)]:
                if z1-z0>.001:
                    box(name+'_wall',owner,(a[0]+mid*direction[0],a[1]+mid*direction[1],(z0+z1)/2),(end-start,thickness,z1-z0),'wall',angle=angle)
            if low==0 and high>.07:
                box(name+'_skirting',lows,(a[0]+mid*direction[0],a[1]+mid*direction[1],.04),(end-start,thickness+.018,.08),'trim',angle=angle)
    for c,w,low,high,kind in holes:
        x,y = a[0]+c*direction[0],a[1]+c*direction[1]
        frame_name = name+'_'+kind+('_'+str(round(c*100)) if kind=='window' else '')
        frame = empty(frame_name,openings,(x,y,0),opening=kind,width=w,wall=name)
        frame.rotation_euler.z = -angle
        for sx in [-1,1]:
            box('frame_jamb',frame,(sx*(w-.06)/2,0,(low+high)/2),(.06,thickness+.025,high-low),'trim',.008)
        box('frame_header',frame,(0,0,high-.035),(w,thickness+.025,.07),'trim',.008)
        if kind=='window':
            box('window_sill',frame,(0,0,low-.015),(w+.08,thickness+.16,.05),'white',.01)
            box('window_mullion',frame,(0,0,(low+high)/2),(.04,.05,high-low),'trim')
            room = 'kitchen' if name=='west' else ('bedroom' if c<4 else 'living')
            WINDOWS.append({'frame':frame.name,'room':room,'position':[x,y,(low+high)/2],
                            'width':w,'height':high-low,'wall_angle':angle})
            for side,label in [(1,'左窗扇'),(-1,'右窗扇')]:
                leaf_w = (w-.10)/2
                hinge = interactive(frame_name+('_left' if side==1 else '_right'),frame,
                                    (-side*(w/2-.04),0,0),room,LAYOUT['rooms'][room]['label']+label,
                                    side*(35 if name=='north' else -35),kind='window')
                centre = side*leaf_w/2
                box('window_glass',hinge,(centre,0,(low+high)/2),(leaf_w-.05,.015,high-low-.12),'glass')
                for xx in [0,side*leaf_w]:
                    box('sash_vertical',hinge,(xx,0,(low+high)/2),(.035,.045,high-low-.07),'trim',.004)
                for z in [low+.045,high-.045]:
                    box('sash_horizontal',hinge,(centre,0,z),(leaf_w,.045,.035),'trim',.004)
                box('window_handle',hinge,(side*(leaf_w-.07),-.042,(low+high)/2),(.018,.035,.13),'black',.005)
        else:
            side = -1 if name=='bedroom_south' else 1
            swing = 1 if name in ('entry_front','living_entry','entry_bathroom') else -1
            room = {'bedroom_south':'bedroom','entry_bathroom':'bathroom','kitchen_entry':'kitchen','living_entry':'living','north':'balcony','storage_north':'storage','entry_front':'entry'}[name]
            hinge = interactive(name+'_hinge',frame,(-side*(w/2-.035),0,0),room,LAYOUT['rooms'][room]['label']+'门',90*swing,kind='door',default_open=True)
            hinge['opening_width'],hinge['default_open_degrees'] = w,90*swing
            if kind=='balcony_door':
                for xx in [side*.025,side*(w-.10)]:
                    box('balcony_door_stile',hinge,(xx,0,high/2),(.05,.045,high-.03),'white',.008)
                for z in [.07,high-.04]:
                    box('balcony_door_rail',hinge,(side*(w-.08)/2,0,z),(w-.08,.045,.10),'white',.008)
                box('balcony_door_glass',hinge,(side*(w-.08)/2,0,high/2),(w-.17,.015,high-.20),'glass')
            else:
                box('door_leaf',hinge,(side*(w-.08)/2,0,(high+.03)/2),(w-.08,.045,high-.03),'white',.012)
                box('door_panel',hinge,(side*(w-.08)/2,-.027,1.30),(w-.19,.012,.95),'trim',.008)
            box('door_handle',hinge,(side*(w-.17),-.055,1.02),(.12,.028,.022),'black',.009)
            hinge.rotation_euler.z = math.radians(90*swing)
            DOORS.append(hinge.name)


wall('north',(-.18,-.09),(8.14,-.09),.18,[(2.73,1.30,.90,2.20,'window'),(5.18,1.30,.90,2.20,'window'),(7.13,1.20,0,2.22,'balcony_door')],False)
wall('west',(-.09,0),(-.09,6.36),.18,[(4.78,1.45,1.02,2.23,'window')],False)
wall('east',(8.05,0),(8.05,4.65),.18)
wall('south_left',(-.18,6.27),(3.84,6.27),.18)
wall('entry_front',(3.84,6.27),(5.19,6.27),.18,[(.62,.86,0,2.10,'entry_door')])
wall('bathroom_front',(5.00,6.61),(7.70,6.61),.18)
wall('bathroom_east',(7.61,4.65),(7.61,6.70),.18)
wall('living_step',(7.52,4.56),(8.14,4.56),.18)
wall('bedroom_living',(3.75,0),(3.75,4.05))
wall('bedroom_south',(0,3.39),(3.70,3.39),.10,[(3.24,.82,0,2.08,'bedroom_door')])
wall('kitchen_entry',(2.55,3.44),(2.55,6.18),.10,[(1.11,.82,0,2.08,'kitchen_door')])
wall('living_entry',(3.80,4.10),(5.19,4.10),.10,[(.60,.86,0,2.08,'living_door')])
wall('entry_bathroom',(5.14,4.15),(5.14,6.52),.10,[(1.62,.78,0,2.08,'bathroom_door')])
wall('living_bathroom',(5.19,4.52),(7.52,4.52))
wall('storage_north',(2.60,4.99),(3.84,4.99),.10,[(.56,.82,0,2.08,'storage_door')])
wall('storage_east',(3.79,4.99),(3.79,6.18))
wall('equipment_side',(5.64,4.57),(5.64,5.32))
wall('equipment_front',(5.19,5.37),(5.69,5.37),.10)


if globals().get('DUET_INTERIOR_FURNISHED',True):
    exec(compile((SOURCE/'apartment_furniture.py').read_text(encoding='utf-8'),'apartment_furniture.py','exec'))


def inside_polygon(x,y,poly):
    result = False
    for a,b in zip(poly,poly[1:]+poly[:1]):
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:
            result = not result
    return result


random.seed(178)
for room,data in LAYOUT['rooms'].items():
    group = empty('floor_finish_'+room,floors,room=room)
    poly = data['polygon']
    xmin,xmax = min(p[0] for p in poly),max(p[0] for p in poly)
    ymin,ymax = min(p[1] for p in poly),max(p[1] for p in poly)
    if room=='bathroom':
        y = ymin+.012
        while y<ymax-.02:
            x = xmin+.012
            h = min(.47,ymax-y-.012)
            while x<xmax-.02:
                w = min(.47,xmax-x-.012)
                box('bathroom_floor_tile',group,(x+w/2,y+h/2,.010),(w-.007,h-.007,.014),'tile',.003)
                x += .47
            y += .47
    else:
        y = ymin+.006
        row = 0
        while y<ymax-.01:
            h = min(.19,ymax-y-.006)
            x = xmin+.006
            while x<xmax-.01:
                w = min(random.uniform(.72,1.20),xmax-x-.006)
                if all(inside_polygon(px,py,poly) for px,py in [(x+.002,y+.002),(x+w-.002,y+.002),(x+.002,y+h-.002),(x+w-.002,y+h-.002)]):
                    box('oak_floorboard',group,(x+w/2,y+h/2,.009),(w-.003,h-.003,.012),random.choice(['floor','floor','floor2','floor3']))
                x += w
            y += .19
            row += 1


def join_direct_meshes(parent):
    meshes = [o for o in parent.children if o.type=='MESH']
    if len(meshes)<2:
        return
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    meshes[0].name = parent.name+'_mesh'


# Furniture groups retain their identifiers while rigid meshes share one object.
for owner in [o for o in root.children_recursive if o.type=='EMPTY']:
    if owner!=floors:
        join_direct_meshes(owner)


def export_asset(filename,objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT/filename),export_format='GLB',use_selection=True,
                              use_active_scene=True,export_animations=False,export_extras=True,
                              export_yup=True,export_lights=False,export_cameras=False)


export_asset('apartment-interior.glb',[root,*root.children_recursive])
architecture = [root,origin,*[o for parent in [floors,walls_lower,walls_upper,ceilings,openings] for o in [parent,*parent.children_recursive]]]
export_asset('apartment-structure.glb',architecture)
mesh_objects = [o for o in root.children_recursive if o.type=='MESH']
manifest = {
    'issue':'BD-178','units':'metres','up':'+Y','forward':'+Z','root':'apartment_interior',
    'exterior_included':False,'model':'apartment-interior.glb','structure_model':'apartment-structure.glb',
    'source':'assets/garden/blender/apartment-interior.blend',
    'rooms':{k:{**v,'node':'room_'+k,'floor':'floor_'+k} for k,v in LAYOUT['rooms'].items()},
    'equipment':{'node':'room_equipment','polygon':[[5.19,4.57],[5.64,4.57],[5.64,5.32],[5.19,5.32]]},
    'doors':DOORS,'fixtures':FIXTURES,'palette':COLORS,
    'interactions':INTERACTIONS,
    'windows':WINDOWS,
    'photos':[{'node':'bedroom_photo_frame','room':'bedroom','embedded':True,'label':'我和小鱼的合照'}],
    'ceilings':[ceilings.name], 'wall_height':LAYOUT['wall_height'],
    'cutaway_hide':[ceilings.name,*[o.name for o in walls_upper.children if o.get('cutaway_hide')]],
    'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in mesh_objects),
    'mesh_objects':len(mesh_objects),'furniture_groups':[o.name for o in root.children_recursive if o.get('furniture')],
    'assumptions':LAYOUT['assumptions'],
}
(OUTPUT/'manifest.json').write_bytes((json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode('utf-8'))


camera_data = bpy.data.cameras.new('BD178 Interior Preview Camera')
camera = bpy.data.objects.new('BD178 Interior Preview Camera',camera_data)
scene.collection.objects.link(camera)
camera.location = (11,-14,14)
camera.rotation_euler = (Vector((0,0,.5))-camera.location).to_track_quat('-Z','Y').to_euler()
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 13
scene.camera = camera
scene.render.resolution_x,scene.render.resolution_y = 1400,1000
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.light = 'STUDIO'
scene.display.shading.show_shadows = True
scene.display.shading.show_cavity = True
scene.display.shading.background_type = 'WORLD'
scene.world = bpy.data.worlds.new('BD178 Interior World')
scene.world.color = (.85,.82,.76)
scene.world.use_nodes = True
background = next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND')
background.inputs['Color'].default_value = (.85,.88,.95,1)
background.inputs['Strength'].default_value = .35
for name,at,energy,size in [('Key',(4,-6,11),1450,7),('Fill',(-5,-2,7),1000,6),('Window',(0,7,7),1500,7)]:
    data = bpy.data.lights.new('BD178 '+name,'AREA')
    data.energy = energy
    data.shape = 'DISK'
    data.size = size
    obj = bpy.data.objects.new('BD178 '+name,data)
    scene.collection.objects.link(obj)
    obj.location = at
    obj.rotation_euler = (Vector((0,0,0))-obj.location).to_track_quat('-Z','Y').to_euler()
scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = 0
for obj in [ceilings,*walls_upper.children]:
    if obj.get('cutaway_hide'):
        for child in [obj,*obj.children_recursive]:
            child.hide_render = True
            child.hide_set(True)
bpy.ops.object.select_all(action='DESELECT')
root.select_set(True)
bpy.context.view_layer.objects.active = root
for area in bpy.context.screen.areas:
    if area.type in ('VIEW_3D','CONSOLE'):
        area.type = 'VIEW_3D'
        area.spaces.active.region_3d.view_perspective = 'CAMERA'
        area.spaces.active.region_3d.view_camera_zoom = 8
        area.spaces.active.shading.type = 'SOLID'
        area.spaces.active.shading.color_type = 'MATERIAL'
bpy.data.libraries.write(str(SOURCE/'apartment-interior.blend'),{scene},fake_user=True,compress=True)
scene.render.filepath = str(SOURCE/'apartment-interior-overview.png')
if globals().get('DUET_RENDER_PREVIEWS',True):
    bpy.ops.render.render(write_still=True)
print(json.dumps({'scene':scene.name,'rooms':list(rooms),'doors':DOORS,'source':str(SOURCE/'apartment-interior.blend'),'triangles':manifest['triangles'],'mesh_objects':manifest['mesh_objects']}))
