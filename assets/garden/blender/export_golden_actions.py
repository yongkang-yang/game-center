"""Export editable golden-retriever NLA actions to deterministic in-place GLBs.

Open golden-retriever-animated.blend and run this script in Blender.
Set DUET_ANIMATION_ROOT to the repository root (or infer it from this script).
The authored .blend is the animation source of truth. Sampling the actual
actions keeps Blender playback and Three.js playback identical.
"""
import bpy
import json
import math
import struct
from pathlib import Path
from mathutils import Quaternion, Vector

REPO = Path(DUET_ANIMATION_ROOT) if 'DUET_ANIMATION_ROOT' in globals() else Path(__file__).resolve().parents[3]
SOURCE = REPO/'assets/garden/blender'
OUTPUT = REPO/'games/garden/public/models/dog'
OUTPUT.mkdir(parents=True, exist_ok=True)
FPS = 24
PARTS = ['body','head','earL','earR','legFL','legFR','legHL','legHR','tail']
CLIPS = {
    'idle': (8, True), 'walk': (1.25, True), 'run': (2/3, True),
    'sit': (1, False), 'sit_idle': (4, True), 'sleep': (6, True),
    'happy': (1.5, False), 'bark': (.75, False), 'sniff': (3, True),
    'eat': (2, True), 'sad': (4, True), 'carry': (1.25, True),
    'carry_run': (2/3, True), 'pet': (2, False), 'shake': (1.5, False),
    'roll_over': (3.5, False), 'mouth_closed': (1, True),
    'mouth_open': (1, True), 'pant': (2, True),
}


def select_clip(scene, name):
    for obj in scene.objects:
        for owner in [obj, obj.data.shape_keys if obj.type=='MESH' else None]:
            if owner and owner.animation_data:
                ad = owner.animation_data
                track = next((t for t in ad.nla_tracks if t.name==name), None)
                if track:
                    ad.use_nla = False
                    ad.action = track.strips[0].action
                    ad.action_slot = track.strips[0].action_slot
    scene.frame_end = round(CLIPS[name][0]*FPS)+1
    scene.frame_set(1)


def append_clips(filepath, baked, stage):
    data = filepath.read_bytes()
    json_len = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20+json_len])
    start = 20+json_len
    bin_len = struct.unpack_from('<I',data,start)[0]
    binary = bytearray(data[start+8:start+8+bin_len][:doc['buffers'][0]['byteLength']])
    nodes = {n.get('name'):i for i,n in enumerate(doc['nodes'])}

    def append(values,kind,count):
        while len(binary)%4:
            binary.append(0)
        offset = len(binary)
        binary.extend(struct.pack('<'+'f'*len(values),*values))
        view = len(doc.setdefault('bufferViews',[]))
        doc['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(binary)-offset})
        accessor = {'bufferView':view,'componentType':5126,'count':count,'type':kind}
        if kind=='SCALAR':
            accessor.update(min=[min(values)],max=[max(values)])
        result = len(doc.setdefault('accessors',[]))
        doc['accessors'].append(accessor)
        return result

    base = doc['nodes'][nodes['jaw']].get('rotation',[0,0,0,1])
    jaw_base = Quaternion((base[3],*base[:3]))
    doc['animations'] = []
    for name,samples in baked.items():
        inp = append([s['time'] for s in samples],'SCALAR',len(samples))
        anim = {'name':name,'samplers':[],'channels':[],
                'extras':{'loop':CLIPS[name][1],'inPlace':True,'fps':FPS}}

        def channel(node,path,rows,kind):
            count = len(rows)*len(rows[0]) if path=='weights' else len(rows)
            out = append([v for row in rows for v in row],kind,count)
            sampler = len(anim['samplers'])
            anim['samplers'].append({'input':inp,'output':out,'interpolation':'LINEAR'})
            anim['channels'].append({'sampler':sampler,'target':{'node':nodes[node],'path':path}})

        if not (name.startswith('mouth_') or name=='pant'):
            for part in PARTS:
                for prop,kind in [('translation','VEC3'),('rotation','VEC4'),('scale','VEC3')]:
                    channel(stage+'_'+part,prop,[s[part][prop] for s in samples],kind)
            head_mesh = next(n['name'] for n in doc['nodes'] if n.get('name','').startswith(stage+'_'+stage+'_head_mesh'))
            channel(head_mesh,'weights',[[s['blink']] for s in samples],'SCALAR')
        quats = []
        for sample in samples:
            q = jaw_base @ Quaternion((1,0,0),sample['jaw'])
            quats.append([q.x,q.y,q.z,q.w])
        channel('jaw','rotation',quats,'VEC4')
        doc['animations'].append(anim)
    doc['buffers'][0]['byteLength'] = len(binary)
    while len(binary)%4:
        binary.append(0)
    encoded = json.dumps(doc,separators=(',',':')).encode()
    while len(encoded)%4:
        encoded += b' '
    filepath.write_bytes(struct.pack('<III',0x46546c67,2,28+len(encoded)+len(binary))+
                         struct.pack('<II',len(encoded),0x4e4f534a)+encoded+
                         struct.pack('<II',len(binary),0x004e4942)+binary)


def export_stage(scene,stage):
    root = scene.objects['golden_'+stage]
    nodes = {n:scene.objects[stage+'_'+n] for n in PARTS}
    rig = scene.objects[stage+'_face_rig']
    head_mesh = next(o for o in nodes['head'].children if o.type=='MESH' and '_head_mesh' in o.name)
    axis = Quaternion((1,0,0),-math.pi/2)
    baked = {}
    for name,(duration,loop) in CLIPS.items():
        select_clip(scene,name)
        samples = []
        steps = round(duration*FPS)
        for frame in range(steps+1):
            scene.frame_set(frame+1)
            sample = {'time':frame/FPS,'jaw':rig.pose.bones['jaw'].rotation_euler.x,
                      'blink':head_mesh.data.shape_keys.key_blocks['squint'].value}
            for n,o in nodes.items():
                q = axis @ o.rotation_quaternion @ axis.inverted()
                sample[n] = {'translation':[o.location.x,o.location.z,-o.location.y],
                             'rotation':[q.x,q.y,q.z,q.w],
                             'scale':[o.scale.x,o.scale.z,o.scale.y]}
            samples.append(sample)
        if loop:
            samples[-1] = {**samples[0],'time':steps/FPS}
        baked[name] = samples
    select_clip(scene,'idle')
    # Export neutral jaw so glTF bone rest transforms do not include panting.
    owners = [root,*root.children_recursive,head_mesh.data.shape_keys]
    for owner in owners:
        if owner.animation_data:
            owner.animation_data.action = None
    rig.pose.bones['jaw'].rotation_euler.x = 0
    root_location,root_scale = root.location.copy(),root.scale.copy()
    root.location = (0,0,0); root.scale = (1,1,1)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [root,*root.children_recursive]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    filepath = OUTPUT/('golden-'+stage+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(filepath),export_format='GLB',use_selection=True,
                              use_active_scene=True,export_animations=False,export_morph=True,
                              export_morph_normal=False,export_extras=True,export_yup=True)
    append_clips(filepath,baked,stage)
    root.location,root.scale = root_location,root_scale
    return {'file':filepath.name,'preview_scale':float(root_scale.x),
            'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in root.children_recursive if o.type=='MESH'),
            'parts':{n:stage+'_'+n for n in PARTS},'animations':list(CLIPS),
            'carry_socket':stage+'_carry_socket','morph_targets':['squint'],
            'face_rig':rig.name,'jaw_bone':'jaw','head_scale_baked':True}


scene = bpy.data.scenes['Duet Garden - Golden Retriever Animations']
bpy.context.window.scene = scene
scene.render.fps = FPS
manifest = {'format':'Duet Garden animated golden retrievers v5','forward':'+Z','up':'+Y',
            'game_scale':2.5,'normalized_assets':True,'animation_fps':FPS,
            'animation_source':'assets/garden/blender/golden-retriever-animated.blend',
            'clips':{n:{'duration':round(d,4),'loop':loop,'in_place':True} for n,(d,loop) in CLIPS.items()},'stages':{}}
for stage in ['puppy','young','adult']:
    manifest['stages'][stage] = export_stage(scene,stage)
(OUTPUT/'manifest.json').write_bytes((json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode('utf-8'))
select_clip(scene,'idle')
for obj in scene.objects:
    obj.hide_render = False
scene.camera.location = (1.75,-4.5,1.75)
scene.camera.rotation_euler = (Vector((.03,0,.27))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
scene.camera.data.ortho_scale = 3.45
scene.render.resolution_x,scene.render.resolution_y = 1500,650
text = bpy.data.texts['Golden Retriever Animation Controls']
scene['animation_instructions'] = 'Run Golden Retriever Animation Controls in the Text Editor; choose matching named NLA actions.'
bpy.data.libraries.write(str(SOURCE/'golden-retriever-animated.blend'),{scene,text},fake_user=True,compress=True)
print(json.dumps({'scene':scene.name,'clips':len(CLIPS),'output':str(OUTPUT)}))
