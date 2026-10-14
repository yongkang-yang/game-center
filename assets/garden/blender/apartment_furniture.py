"""Photograph-inspired low-poly furniture for the BD178 interior.

Can run after apartment_interior.py, or independently in its existing scene.
DUET_FURNITURE_ROOMS optionally selects rooms for incremental modelling.
"""
import bpy
import bmesh
import math
import random
import ast
from pathlib import Path
from mathutils import Vector

if 'box' not in globals():
    source = Path(DUET_INTERIOR_ROOT)/'assets/garden/blender/apartment_interior.py'
    tree = ast.parse(source.read_text(encoding='utf-8'))
    helpers = [n for n in tree.body if isinstance(n,(ast.Import,ast.ImportFrom,ast.FunctionDef))]
    exec(compile(ast.Module(body=helpers,type_ignores=[]),'interior_helpers','exec'))
    scene = bpy.data.scenes['Duet Garden - Apartment Interior BD178']
    bpy.context.window.scene = scene
    rooms = {k:scene.objects['room_'+k] for k in ['bedroom','living','kitchen','bathroom','balcony','entry','storage','equipment']}
    MATS = {m.name.removeprefix('BD178_').split('.')[0]:m for m in bpy.data.materials if m.name.startswith('BD178_')}
    FIXTURES = []
    INTERACTIONS = []


def asset(room,kind,x,y):
    return empty('furniture_'+room+'_'+kind,rooms[room],(x,y,0),room=room,furniture=kind)


def cabinet_body(parent,at,size,front=1,mat='white'):
    x,y,z = at
    w,d,h = size
    t = .035
    for xx in [-w/2+t/2,w/2-t/2]:
        box('cabinet_side',parent,(x+xx,y,z),(t,d,h),mat,.008)
    for zz in [-h/2+t/2,h/2-t/2]:
        box('cabinet_top_bottom',parent,(x,y,z+zz),(w,d,t),mat,.008)
    box('cabinet_back',parent,(x,y-front*(d/2-t/2),z),(w,t,h),mat,.005)
    box('cabinet_shelf',parent,(x,y,z),(w-t*2,d-t*2,.025),mat,.005)


def cabinet_panel(parent,name,room,label,at,size,angle,mat='linen'):
    x,y,z = at
    w,d,h = size
    hinge = interactive(name,parent,(x-w/2,y,z),room,label,angle)
    box('cabinet_door_leaf',hinge,(w/2,0,0),size,mat,.007)
    front = 1 if angle<0 else -1
    beam('cabinet_handle',hinge,(w-.08,front*.035,-.02),(w-.08,front*.035,.10),.011,'black')
    return hinge


def ell(name,parent,at,radii,mat='white',segments=12,rings=6):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm,u_segments=segments,v_segments=rings,radius=1)
    for v in bm.verts:
        for i in range(3):
            v.co[i] *= radii[i]
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = (at[0],-at[1],at[2])
    o.data.materials.append(MATS[mat])
    return o


def beam(name,parent,a,b,r,mat='black',r2=None,segments=8):
    av,bv = Vector((a[0],-a[1],a[2])),Vector((b[0],-b[1],b[2]))
    delta = bv-av
    mesh = bpy.data.meshes.new(name)
    verts = [(radius*math.cos(i*math.tau/segments),radius*math.sin(i*math.tau/segments),z) for radius,z in [(r,-delta.length/2),(r if r2 is None else r2,delta.length/2)] for i in range(segments)]
    faces = [tuple(reversed(range(segments))),tuple(range(segments,segments*2))]
    faces += [(i,(i+1)%segments,(i+1)%segments+segments,i+segments) for i in range(segments)]
    mesh.from_pydata(verts,[],faces)
    o = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = (av+bv)/2
    o.rotation_euler = delta.to_track_quat('Z','Y').to_euler()
    o.data.materials.append(MATS[mat])
    return o


def ring(name,parent,at,radius,tube=.012,mat='black'):
    mesh = bpy.data.meshes.new(name)
    verts = [((radius+tube*math.cos(j*math.tau/4))*math.cos(i*math.tau/16),(radius+tube*math.cos(j*math.tau/4))*math.sin(i*math.tau/16),tube*math.sin(j*math.tau/4)) for i in range(16) for j in range(4)]
    faces = [(i*4+j,((i+1)%16)*4+j,((i+1)%16)*4+(j+1)%4,i*4+(j+1)%4) for i in range(16) for j in range(4)]
    mesh.from_pydata(verts,[],faces)
    o = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = (at[0],-at[1],at[2])
    o.data.materials.append(MATS[mat])
    return o


def leaf(parent,a,b,width,mat='leaf'):
    av,bv = Vector((a[0],-a[1],a[2])),Vector((b[0],-b[1],b[2]))
    d = bv-av
    side = d.cross(Vector((0,0,1)))
    if side.length<.01:
        side = Vector((1,0,0))
    side.normalize()
    mid = av+d*.48
    verts = [av,mid+side*width,bv,mid-side*width,mid+Vector((0,0,width*.22)),mid-Vector((0,0,.005))]
    mesh = bpy.data.meshes.new('Folded leaf')
    mesh.from_pydata(verts,[],[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(1,0,5),(2,1,5),(3,2,5),(0,3,5)])
    mesh.materials.append(MATS[mat])
    obj = bpy.data.objects.new('faceted_leaf',mesh)
    scene.collection.objects.link(obj)
    obj.parent = parent


def plant(room,name,x,y,scale=.65,z=0,hanging=False):
    p = asset(room,name,x,y)
    p.location.z = z
    beam('pot',p,(0,0,.01),(0,0,.25*scale),.13*scale,'pot',.18*scale,10)
    beam('soil',p,(0,0,.235*scale),(0,0,.248*scale),.16*scale,'soil',segments=10)
    if hanging:
        for k in range(3):
            a = k*math.tau/3
            beam('plant_hanger',p,(math.cos(a)*.15*scale,math.sin(a)*.15*scale,.24*scale),(0,0,.64*scale),.006,'black')
        for k in range(3):
            a = k*2.4
            for j in range(7):
                v = (.16*scale*math.cos(a),(.16+.02*j)*scale*math.sin(a),(.24-.11*j)*scale)
                end = (v[0]+.12*scale*math.cos(a+j),v[1]+.12*scale*math.sin(a+j),v[2]-.10*scale)
                beam('trailing_stem',p,v,(v[0],v[1],v[2]-.11*scale),.005,'leaf')
                leaf(p,v,end,.048*scale,'leaf2' if j%2 else 'leaf')
    else:
        for k in range(8):
            a = k*2.399
            height = (.60+.08*(k%4))*scale
            start = (0,0,.22*scale)
            mid = (.19*scale*math.cos(a),.19*scale*math.sin(a),height)
            tip = (.46*scale*math.cos(a),.46*scale*math.sin(a),height+.18*scale)
            beam('plant_stem',p,start,mid,.007*scale,'leaf')
            leaf(p,mid,tip,.12*scale,'leaf2' if k%2 else 'leaf')
    return p


def radiator(room,x,y,width=1.30,angle=0):
    p = asset(room,'radiator',x,y)
    p.rotation_euler.z = -angle
    box('radiator_body',p,(0,0,.48),(width,.10,.54),'white',.015)
    for i in range(round(width/.065)):
        xx = -width/2+.04+i*.065
        box('radiator_rib',p,(xx,-.06,.48),(.012,.014,.47),'trim',.003)
    beam('radiator_pipe',p,(width/2+.04,0,.23),(width/2+.04,0,.65),.014,'white')


def lamp(parent,x,y,z=.55):
    beam('lamp_base',parent,(x,y,z),(x,y,z+.025),.09,'black')
    beam('lamp_stem',parent,(x,y,z+.02),(x,y,z+.30),.011,'black')
    beam('fabric_lampshade',parent,(x,y,z+.22),(x,y,z+.43),.145,'blanket',.095,10)


def chair(room,name,x,y,angle=0):
    p = asset(room,name,x,y)
    p.rotation_euler.z = -angle
    for xx in [-.19,.19]:
        for yy in [-.20,.20]:
            beam('chair_leg',p,(xx,yy,.02),(xx*.94,yy*.94,.47),.021,'black')
        beam('chair_back_post',p,(xx,.20,.42),(xx,.24,.93),.022,'black')
    box('chair_seat_frame',p,(0,0,.44),(.46,.46,.07),'black',.012)
    box('chair_cushion',p,(0,-.015,.495),(.43,.42,.055),'linen',.02)
    box('chair_back_top',p,(0,.24,.90),(.45,.042,.045),'black',.008)
    for xx in [-.10,0,.10]:
        beam('chair_back_slat',p,(xx,.215,.56),(xx,.24,.87),.018,'black')
    return p


def couple_photo(parent):
    image = bpy.data.images.load(str(Path(DUET_INTERIOR_ROOT)/'assets/garden/blender/textures/bedroom-couple-photo.jpg'),check_existing=False)
    image.name = 'BD178 Bedroom Couple Photo'
    image.pack()
    mat = bpy.data.materials.new('BD178_couple_photo')
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = 1
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    mat.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])
    w = .41
    h = w*image.size[1]/image.size[0]
    # Facing +X toward the bed; +Y is screen-right, +Z is the photograph's top.
    mesh = bpy.data.meshes.new('Bedroom photo plane')
    mesh.from_pydata([(.026,-w/2,2.02-h/2),(.026,w/2,2.02-h/2),(.026,w/2,2.02+h/2),(.026,-w/2,2.02+h/2)],[],[(0,1,2,3)])
    uv = mesh.uv_layers.new(name='Photo UV')
    for loop,coordinate in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):
        loop.uv = coordinate
    mesh.materials.append(mat)
    obj = bpy.data.objects.new('bedroom_couple_photo',mesh)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj['photo'] = 'user_supplied_couple_photo'
    box('picture_frame',parent,(-.015,0,2.02),(.045,w+.07,h+.07),'wood2',.01)
    box('picture_mount',parent,(.013,0,2.02),(.008,w+.035,h+.035),'paper')


def bedroom():
    p = asset('bedroom','bed',1.32,1.65)
    box('bed_base',p,(0,0,.24),(2.16,1.90,.45),'linen',.055)
    box('mattress',p,(0,0,.55),(2.12,1.85,.20),'white',.06)
    box('duvet',p,(.03,0,.68),(2.05,1.81,.14),'linen',.055)
    box('headboard',p,(-1.10,0,.54),(.12,1.92,1.05),'linen',.025)
    for yy in [-.43,.43]:
        pillow = box('linen_pillow',p,(-.69,yy,.79),(.55,.72,.16),'sand',.065)
        pillow.rotation_euler.y = -.10
    box('knitted_throw',p,(.63,0,.775),(.50,1.84,.035),'blanket',.012)
    box('throw_drape',p,(.63,.935,.56),(.50,.035,.40),'blanket',.012)
    for yy in [-.80,-.64,-.48,-.32,-.16,0,.16,.32,.48,.64,.80]:
        box('throw_weave',p,(.63,yy,.795),(.47,.009,.005),'sand')
    for yy in [.37,2.94]:
        q = asset('bedroom','floating_nightstand',.33,yy)
        box('oak_nightstand',q,(0,0,.54),(.55,.48,.06),'wood',.018)
        box('nightstand_bracket',q,(-.18,0,.40),(.035,.26,.22),'black',.006)
        lamp(q,0,0,.58)
    plant('bedroom','nightstand_plant',.53,.44,.30,.57)
    plant('bedroom','large_leaf_plant',3.23,.62,.90)
    shelf = asset('bedroom','picture_shelf',.16,1.63)
    box('shelf',shelf,(0,0,1.72),(.30,1.55,.055),'wood',.01)
    photo = empty('bedroom_photo_frame',shelf,photo='user_supplied_couple_photo',label='我和小鱼的合照')
    couple_photo(photo)
    for i in range(3):
        box('shelf_book',shelf,(.03,.47+i*.045,1.86),(.14,.036,.25),'sand' if i%2 else 'wood2',.006)
    plant('bedroom','shelf_ivy',.18,.96,.40,1.75,True)
    radiator('bedroom',2.55,.10,1.34)
    p = asset('bedroom','woven_pendant',1.25,1.65)
    beam('pendant_cable',p,(0,0,2.30),(0,0,2.55),.006,'black')
    for k in range(16):
        a = k*math.tau/16
        beam('woven_shade_strip',p,(.26*math.cos(a),.26*math.sin(a),1.99),(.16*math.cos(a),.16*math.sin(a),2.32),.018,'wood')
    for z,r in [(2.00,.26),(2.10,.23),(2.21,.19),(2.32,.16)]:
        ring('woven_shade_ring',p,(0,0,z),r,.014,'wood2')
    ell('bedroom_bulb',p,(0,0,2.14),(.055,.055,.075),'bulb')
    FIXTURES.append({'room':'bedroom','position':[1.25,1.65,2.14]})


def living():
    p = asset('living','sectional_sofa',4.40,1.48)
    box('sofa_base',p,(0,0,.23),(.95,2.38,.37),'olive3',.055)
    box('sofa_back',p,(-.39,0,.61),(.24,2.43,.72),'olive',.055)
    for yy in [-1.10,1.10]:
        box('sofa_arm',p,(0,yy,.51),(.97,.24,.61),'olive',.045)
    for yy in [-.66,0,.66]:
        box('sofa_seat_cushion',p,(.07,yy,.48),(.76,.62,.17),'olive2',.035)
        q = box('sofa_back_cushion',p,(-.25,yy,.70),(.19,.61,.46),'olive',.035)
        q.rotation_euler.y = -.15
    box('chaise_base',p,(.48,-.81,.22),(1.10,.76,.34),'olive3',.05)
    box('chaise_cushion',p,(.49,-.81,.46),(1.11,.76,.17),'olive2',.045)
    for yy in [-.80,.25]:
        q = box('sofa_scatter_pillow',p,(-.03,yy,.70),(.25,.44,.40),'linen' if yy>0 else 'sand',.045)
        q.rotation_euler.y = -.20
    rug = asset('living','rug',5.34,1.48)
    box('woven_rug',rug,(0,0,.018),(2.20,2.55,.025),'sand',.025)
    for i in range(10):
        box('rug_weave',rug,(-.95+i*.21,0,.033),(.008,2.43,.004),'linen')
    table = asset('living','round_coffee_table',5.37,1.37)
    beam('round_table_top',table,(0,0,.41),(0,0,.46),.43,'linen',segments=16)
    for k in range(3):
        a = k*math.tau/3
        beam('coffee_table_leg',table,(.30*math.cos(a),.30*math.sin(a),.035),(.18*math.cos(a),.18*math.sin(a),.41),.045,'wooddark' if 'wooddark' in MATS else 'black')
    beam('oak_serving_tray',table,(0,0,.465),(0,0,.49),.26,'wood',segments=12)
    ring('tray_rim',table,(0,0,.50),.25,.02,'wood2')
    for x,y,h in [(-.10,-.05,.17),(.08,.02,.23)]:
        beam('candle',table,(x,y,.50),(x,y,.50+h),.034,'linen')
        ell('candle_tip',table,(x,y,.51+h),(.008,.008,.022),'bulb',8,4)
    beam('coffee_cup',table,(.12,-.11,.50),(.12,-.11,.565),.05,'white',segments=10)
    cabinet = asset('living','tv_console',7.69,1.31)
    box('white_tv_console',cabinet,(0,0,.26),(.43,1.95,.46),'white',.022)
    for yy in [-.62,0,.62]:
        box('tv_console_door',cabinet,(-.227,yy,.26),(.016,.60,.40),'linen',.008)
    box('television_frame',cabinet,(0,0,.94),(.055,1.32,.77),'black',.012)
    box('television_screen',cabinet,(-.031,0,.95),(.007,1.26,.69),'screen')
    for yy in [-.49,.49]:
        beam('television_foot',cabinet,(-.12,yy,.50),(0,yy,.64),.012,'black')
    dining = asset('living','dining_table',6.65,3.22)
    box('oak_dining_top',dining,(0,0,.76),(1.68,.92,.06),'wood',.025)
    for xx in [-.69,.69]:
        for yy in [-.32,.32]:
            box('dining_leg',dining,(xx,yy,.37),(.065,.065,.73),'black',.008)
    for i,(x,y,a) in enumerate([(6.18,3.92,0),(7.15,3.92,0),(6.18,2.54,math.pi),(7.15,2.54,math.pi)]):
        chair('living','dining_chair_'+str(i),x,y,a)
    frame = asset('living','black_frame_pendant',6.65,3.22)
    for z in [2.07,2.39]:
        for yy in [-.23,.23]:
            beam('light_frame',frame,(-.61,yy,z),(.61,yy,z),.016,'black')
        for xx in [-.61,.61]:
            beam('light_frame',frame,(xx,-.23,z),(xx,.23,z),.016,'black')
    for xx in [-.61,.61]:
        for yy in [-.23,.23]:
            beam('light_frame_post',frame,(xx,yy,2.07),(xx,yy,2.39),.016,'black')
    for xx in [-.40,0,.40]:
        beam('pendant_bulb_cable',frame,(xx,0,2.39),(xx,0,2.22),.005,'black')
        ell('pendant_bulb',frame,(xx,0,2.19),(.045,.045,.065),'bulb')
    FIXTURES.append({'room':'living','position':[6.65,3.22,2.20]})
    plant('living','window_plant',5.96,.35,1.0)
    plant('living','tv_side_plant',7.43,2.34,.6,.50)
    plant('living','hanging_ivy',4.03,.29,.55,2.14,True)
    p = asset('living','arc_floor_lamp',4.12,.38)
    beam('floor_lamp_base',p,(0,0,.015),(0,0,.055),.19,'black',segments=12)
    beam('floor_lamp_stem',p,(0,0,.05),(0,0,1.86),.014,'black')
    beam('floor_lamp_arm',p,(0,0,1.86),(.35,.15,1.83),.013,'black')
    beam('floor_lamp_shade',p,(.35,.15,1.47),(.35,.15,1.81),.23,'black',.14,12)
    radiator('living',4.92,.10,1.35)
    curtains = asset('living','linen_curtains',0,0)
    beam('curtain_rod',curtains,(3.97,.07,2.38),(7.86,.07,2.38),.012,'black')
    for x in [4.10,5.82,6.18,7.76]:
        for k in range(6):
            xx = x-.15+k*.06
            box('pleated_linen_curtain',curtains,(xx,.09+(.026 if k%2 else -.026),1.25),(.065,.055,2.19),'linen',.016)


def kitchen():
    north = asset('kitchen','sink_counter',.96,3.77)
    cabinet_body(north,(0,0,.47),(1.70,.60,.82))
    box('oak_worktop',north,(0,0,.91),(1.76,.64,.05),'wood',.016)
    box('oak_backsplash',north,(0,-.305,1.16),(1.76,.027,.46),'wood',.008)
    box('sink_outer_rim',north,(.26,0,.95),(.67,.43,.025),'white',.022)
    box('sink_recess',north,(.26,0,.965),(.55,.32,.008),'mirror',.045)
    beam('spring_faucet',north,(.26,-.24,.93),(.26,-.24,1.39),.014,'black')
    beam('faucet_gooseneck',north,(.26,-.24,1.39),(.26,-.04,1.39),.012,'black')
    beam('faucet_spout',north,(.26,-.04,1.39),(.26,-.04,1.28),.018,'black')
    for k in range(7):
        ring('faucet_spring_coil',north,(.26,-.24,1.04+k*.035),.024,.004,'metal')
    # Front-loading washer beside the window, under the sink-side counter.
    washer = interactive('kitchen_washer_hinge',north,(-.72,.326,.46),'kitchen','洗衣机门',-85,kind='appliance')
    for r,mat,y in [(.226,'white',0),(.191,'black',.021),(.154,'glass',.034)]:
        beam('washer_door',washer,(.21,y,0),(.21,y+.016,0),r,mat,segments=16)
    beam('washer_inner_drum',north,(-.51,.30,.46),(-.51,.22,.46),.185,'metal',segments=16)
    box('washer_control_panel',north,(-.51,.312,.79),(.57,.025,.105),'white',.007)
    beam('washer_selector',north,(-.64,.33,.79),(-.64,.35,.79),.023,'metal')
    for i,xx in enumerate([.16,.60]):
        cabinet_panel(north,'kitchen_sink_cabinet_'+str(i),'kitchen','水槽下柜门 '+str(i+1),(xx,.312,.47),(.43,.025,.77),-80)
    cabinet_body(north,(-.05,-.175,1.89),(1.65,.30,.62))
    for i,xx in enumerate([-.58,-.05,.48]):
        cabinet_panel(north,'kitchen_upper_cabinet_'+str(i),'kitchen','吊柜门 '+str(i+1),(xx,-.012,1.89),(.51,.018,.60),-80)
    fridge = asset('kitchen','refrigerator',2.16,3.80)
    cabinet_body(fridge,(0,0,1.07),(.62,.67,2.08))
    for z in [.58,1.18,1.60]:
        box('fridge_shelf',fridge,(0,0,z),(.54,.57,.025),'white',.005)
    cabinet_panel(fridge,'kitchen_fridge_hinge','kitchen','冰箱冷藏门',(0,.349,1.34),(.60,.025,1.43),-85)
    cabinet_panel(fridge,'kitchen_freezer_hinge','kitchen','冰箱冷冻门',(0,.349,.30),(.60,.025,.56),-85)
    south = asset('kitchen','stove_counter',1.25,5.86)
    cabinet_body(south,(0,0,.47),(2.27,.59,.82),front=-1)
    box('south_oak_worktop',south,(0,0,.91),(2.33,.64,.05),'wood',.016)
    box('south_oak_backsplash',south,(0,.305,1.15),(2.33,.027,.43),'wood',.008)
    for i,xx in enumerate([-.88,-.45,.91]):
        cabinet_panel(south,'kitchen_stove_cabinet_'+str(i),'kitchen','灶台下柜门 '+str(i+1),(xx,-.31,.47),(.39,.025,.76),80)
    box('oven_control_panel',south,(.29,-.319,.78),(.60,.035,.13),'metal',.012)
    oven = interactive('kitchen_oven_hinge',south,(.29,-.319,.09),'kitchen','烤箱门',-80,kind='appliance',axis='+X')
    box('oven_steel_door',oven,(0,0,.31),(.60,.035,.62),'metal',.012)
    box('oven_glass',oven,(0,-.022,.31),(.48,.013,.48),'screen',.015)
    beam('oven_handle',oven,(-.23,-.071,.58),(.23,-.071,.58),.019,'black')
    for xx in [.09,.49]:
        beam('oven_knob',south,(xx,-.343,.77),(xx,-.362,.77),.031,'metal')
    box('stove_hob',south,(.29,0,.953),(.63,.50,.025),'black',.012)
    for xx in [.12,.46]:
        for yy in [-.135,.135]:
            ring('gas_burner',south,(xx,yy,.982),.07,.015,'metal')
            box('hob_support',south,(xx,yy,1.003),(.16,.015,.01),'black')
    beam('cooking_pot',south,(.13,.13,1.0),(.13,.13,1.14),.09,'metal',segments=12)
    beam('pot_lid',south,(.13,.13,1.14),(.13,.13,1.15),.10,'metal',segments=12)
    box('extractor_hood',south,(.29,.13,1.67),(.72,.46,.10),'metal',.025)
    box('extractor_column',south,(.29,.24,2.05),(.34,.24,.70),'white',.01)
    rack = asset('kitchen','plant_rack',.28,4.94)
    for xx in [-.20,.20]:
        for yy in [-.18,.18]:
            beam('rack_post',rack,(xx,yy,.04),(xx,yy,1.78),.011,'metal')
    for z in [.18,.60,1.04,1.48,1.77]:
        box('wire_shelf',rack,(0,0,z),(.46,.40,.022),'metal',.005)
    for z in [.34,.75]:
        box('woven_storage_basket',rack,(0,0,z),(.34,.29,.22),'wood',.018)
        box('basket_handle',rack,(0,-.151,z+.035),(.12,.012,.032),'black',.005)
    plant('kitchen','rack_ivy',.26,4.95,.50,1.80,True)
    plant('kitchen','counter_herb',1.69,3.63,.32,.94)
    box('kitchen_runner',rooms['kitchen'],(1.28,4.76,.018),(.69,1.12,.023),'linen',.018)
    radiator('kitchen',.07,4.69,.97,math.pi/2)


def bathroom():
    toilet = asset('bathroom','toilet',5.97,4.96)
    ell('toilet_pedestal',toilet,(0,.045,.22),(.16,.24,.22),'white')
    ell('toilet_bowl',toilet,(0,.075,.40),(.22,.30,.12),'white')
    ell('toilet_seat',toilet,(0,.065,.50),(.225,.305,.035),'linen')
    ell('toilet_seat_opening',toilet,(0,.065,.532),(.145,.214,.008),'mirror')
    box('toilet_cistern',toilet,(0,-.21,.65),(.37,.18,.53),'white',.027)
    beam('flush_button',toilet,(0,-.21,.926),(0,-.21,.931),.025,'metal')
    shower = asset('bathroom','glass_shower',7.00,5.08)
    box('shower_tray',shower,(0,0,.06),(.96,.96,.10),'white',.027)
    box('shower_drain',shower,(.30,-.25,.116),(.12,.08,.005),'metal',.01)
    box('shower_side_glass',shower,(-.47,0,1.12),(.016,.95,2.04),'glass')
    shower_door = interactive('bathroom_shower_hinge',shower,(-.47,.47,0),'bathroom','淋浴玻璃门',-55,kind='shower')
    box('shower_front_glass',shower_door,(.47,0,1.12),(.94,.016,2.04),'glass')
    for xx in [-.47,.47]:
        beam('shower_frame',shower,(xx,.47,.11),(xx,.47,2.16),.011,'black')
    beam('shower_header',shower,(-.47,.47,2.16),(.47,.47,2.16),.011,'black')
    beam('shower_door_handle',shower_door,(.72,.034,.96),(.72,.034,1.22),.012,'black')
    for z in [.96,1.22]:
        beam('shower_handle_mount',shower_door,(.72,0,z),(.72,.034,z),.011,'black')
    beam('shower_riser',shower,(.40,-.28,.86),(.40,-.28,2.11),.016,'black')
    beam('rain_shower_arm',shower,(.40,-.28,2.11),(.16,-.28,2.11),.014,'black')
    beam('rain_shower_head',shower,(.15,-.28,2.08),(.15,-.28,2.11),.13,'black',segments=16)
    beam('hand_shower_rail',shower,(.40,-.28,1.08),(.30,-.25,1.50),.016,'black')
    beam('hand_shower_head',shower,(.29,-.24,1.49),(.25,-.20,1.52),.07,'black',segments=12)
    for k in range(7):
        a = math.pi*k/6
        p0 = (.40-.19*math.sin(a),-.28,.89-.25*math.sin(a))
        p1 = (.40-.19*math.sin(a+.16),-.28,.89-.25*math.sin(a+.16))
        beam('shower_hose',shower,p0,p1,.009,'black')
    vanity = asset('bathroom','oak_vanity',6.40,6.23)
    cabinet_body(vanity,(0,0,.42),(1.50,.48,.67),front=-1,mat='wood')
    for i,z in enumerate([.31,.61]):
        drawer = interactive('bathroom_vanity_drawer_'+str(i),vanity,(0,0,z),'bathroom','浴室抽屉 '+str(i+1),0,kind='drawer',axis='-Z')
        INTERACTIONS[-1].update(motion='translate',distance=.32)
        drawer['travel_metres'] = .32
        box('oak_drawer_front',drawer,(0,-.251,0),(1.46,.020,.27),'wood2',.006)
        box('drawer_finger_gap',drawer,(0,-.265,.12),(1.39,.012,.016),'black')
        box('drawer_bottom',drawer,(0,0,-.11),(1.39,.43,.02),'wood',.005)
        for x in [-.69,.69]:
            box('drawer_side',drawer,(x,0,0),(.025,.43,.22),'wood',.005)
        box('drawer_back',drawer,(0,.205,0),(1.39,.025,.22),'wood',.005)
    # Countertop built around an actual rectangular basin opening.
    for x,w in [(-.665,.23),(.43,.70)]:
        box('vanity_counter_side',vanity,(x,0,.80),(w,.55,.075),'white',.012)
    for y in [-.215,.215]:
        box('vanity_counter_edge',vanity,(-.235,y,.80),(.63,.12,.075),'white',.010)
    box('basin_bottom',vanity,(-.235,0,.738),(.61,.31,.024),'white',.014)
    for y in [-.155,.155]:
        box('basin_side',vanity,(-.235,y,.768),(.63,.025,.06),'white',.007)
    for x in [-.55,.08]:
        box('basin_end',vanity,(x,0,.768),(.025,.32,.06),'white',.007)
    beam('vanity_faucet',vanity,(-.24,.20,.84),(-.24,.20,1.07),.023,'black')
    beam('vanity_spout',vanity,(-.24,.20,1.065),(-.24,-.01,1.065),.018,'black')
    box('black_mirror_frame',vanity,(0,.255,1.66),(1.47,.034,.86),'black',.01)
    box('vanity_mirror',vanity,(0,.234,1.66),(1.40,.012,.79),'mirror')
    beam('soap_jar',vanity,(.55,-.04,.842),(.55,-.04,.956),.070,'paper',segments=12)
    beam('soap_jar_lid',vanity,(.55,-.04,.956),(.55,-.04,.979),.073,'sand',segments=12)
    plant('bathroom','vanity_plant',7.03,6.23,.38,.84)
    plant('bathroom','shower_ivy',7.27,4.88,.38,2.00,True)
    towel = asset('bathroom','towel_rail',5.25,6.34)
    beam('towel_rail',towel,(0,-.20,1.27),(0,.20,1.27),.012,'black')
    box('hanging_towel',towel,(.017,0,1.02),(.025,.31,.48),'linen',.015)


def balcony():
    p = asset('balcony','railing',6.795,-.75)
    for y in [-.65,.65]:
        if y>.0:
            continue
        beam('balcony_top_rail',p,(-1.165,y,1.08),(1.165,y,1.08),.024,'metal')
        for k in range(13):
            x = -1.165+k*2.33/12
            beam('balcony_upright',p,(x,y,.02),(x,y,1.08),.014,'metal')
    for x in [-1.165,1.165]:
        beam('balcony_side_rail',p,(x,-.65,1.08),(x,.65,1.08),.024,'metal')
        for k in range(6):
            y = -.65+k*1.3/5
            beam('balcony_side_upright',p,(x,y,.02),(x,y,1.08),.014,'metal')
    table = asset('balcony','small_table',6.75,-.84)
    beam('balcony_table_top',table,(0,0,.68),(0,0,.71),.27,'wood',segments=12)
    for x in [-.16,.16]:
        beam('folding_table_leg',table,(x,-.18,.02),(-x,.18,.68),.018,'black')
    chair('balcony','folding_chair_0',6.11,-.77,math.pi/2)
    chair('balcony','folding_chair_1',7.42,-.77,-math.pi/2)
    plant('balcony','balcony_planter',5.86,-1.16,.40)


def entry():
    p = asset('entry','shoe_bench',4.02,5.42)
    box('shoe_bench',p,(0,0,.28),(.31,.89,.52),'white',.018)
    box('shoe_bench_oak_top',p,(0,0,.56),(.35,.94,.045),'wood',.014)
    box('entry_mirror_frame',p,(-.14,0,1.47),(.04,.63,.85),'wood',.01)
    box('entry_mirror',p,(-.116,0,1.47),(.009,.57,.79),'mirror')
    box('welcome_mat',rooms['entry'],(4.46,5.85,.018),(.71,.38,.025),'sand',.015)
    p = asset('entry','coat_stand',4.90,4.47)
    beam('coat_stand_post',p,(0,0,.04),(0,0,1.78),.025,'wood2')
    for k in range(3):
        a = k*math.tau/3
        beam('coat_stand_foot',p,(0,0,.15),(.17*math.cos(a),.17*math.sin(a),.02),.018,'wood2')
        beam('coat_hook',p,(0,0,1.52),(.13*math.cos(a),.13*math.sin(a),1.64),.014,'black')


def storage():
    p = asset('storage','linen_shelves',3.18,5.78)
    for x in [-.50,.50]:
        box('storage_side',p,(x,0,1.10),(.04,.64,2.16),'white',.007)
    box('storage_back',p,(0,.31,1.10),(1.04,.03,2.16),'white')
    for z in [.13,.64,1.16,1.68,2.17]:
        box('storage_shelf',p,(0,0,z),(1.03,.64,.045),'wood',.007)
    for x,y,z in [(-.24,0,.80),(.24,0,.80),(-.23,0,1.31),(.24,0,1.31)]:
        box('storage_basket',p,(x,y,z),(.40,.43,.27),'sand',.025)
        box('storage_basket_handle',p,(x,-.224,z+.015),(.13,.02,.035),'black',.007)
    for z in [1.76,1.82,1.88]:
        box('folded_linen',p,(0,0,z),(.61,.39,.05),'linen',.012)


def equipment():
    p = asset('equipment','water_heater',5.40,4.93)
    beam('equipment_boiler',p,(0,0,1.00),(0,0,1.74),.16,'white',segments=12)
    box('boiler_control',p,(0,.163,1.25),(.18,.012,.12),'metal',.006)
    for x in [-.09,.09]:
        beam('equipment_pipe',p,(x,0,.97),(x,0,.22),.014,'metal')


BUILDERS = {'bedroom':bedroom,'living':living,'kitchen':kitchen,'bathroom':bathroom,'balcony':balcony,'entry':entry,'storage':storage,'equipment':equipment}
for name in globals().get('DUET_FURNITURE_ROOMS',list(BUILDERS)):
    if name not in BUILDERS:
        continue
    # Rebuild only this room's own furniture, preserving the approved architecture.
    for obj in list(rooms[name].children_recursive):
        bpy.data.objects.remove(obj,do_unlink=True)
    BUILDERS[name]()
bpy.context.view_layer.update()
print('Furniture added: '+', '.join(globals().get('DUET_FURNITURE_ROOMS',list(BUILDERS))))
