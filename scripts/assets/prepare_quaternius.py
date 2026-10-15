"""Blender 5.x: reproducible CC0 reserve library conversion (no runtime integration).

blender --background --factory-startup --python scripts/assets/prepare_quaternius.py -- \
  --sources /path/to/extracted-four-packs --repo /path/to/game-center
Original downloads stay outside git. Each GLB embeds its buffers/textures.
"""
import argparse
import bpy
import bmesh
import json
import math
import re
import sys
from pathlib import Path
from mathutils import Vector, Matrix

args = argparse.ArgumentParser()
args.add_argument('--sources', type=Path, required=True)
args.add_argument('--repo', type=Path, required=True)
args.add_argument('--only', choices=['library','fish','fish-candidates','farm','all'], default='all')
args = args.parse_args(sys.argv[sys.argv.index('--')+1:])
SOURCE, REPO = args.sources, args.repo
ART = REPO/'assets/garden/quaternius'
ART.mkdir(parents=True, exist_ok=True)
FPS = 24
PACKS = {'animals':'Ultimate Animated Animals - July 2021','farm':'Farm Animals by @Quaternius', 'fish':'Cute Fish Pack - Feb 2020','monsters':'Ultimate Monsters'}

def slug(name):
    return re.sub(r'[^a-z0-9]+','-', re.sub(r'([a-z])([A-Z])',r'\1-\2',name).lower()).strip('-')

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def load(path,allow_hidden=False):
    if path.suffix=='.blend':
        bpy.ops.wm.open_mainfile(filepath=str(path))
    else:
        clear(); bpy.ops.import_scene.gltf(filepath=str(path))
    scene=bpy.context.scene
    scene.render.fps=FPS
    # Old packs contain hidden modelling leftovers; only keep renderable meshes.
    for o in list(scene.objects):
        if o.type not in {'MESH','ARMATURE','EMPTY'} or (o.type=='MESH' and (not o.data.polygons or (not allow_hidden and (o.hide_render or o.hide_get())))):
            bpy.data.objects.remove(o,do_unlink=True)
    for o in scene.objects:
        if allow_hidden:o.hide_set(False);o.hide_render=False
        if o.animation_data:
            o.animation_data.action=None
            for track in o.animation_data.nla_tracks: track.mute=True
        if o.type=='ARMATURE':
            for b in o.pose.bones: b.matrix_basis=Matrix.Identity(4)
        if o.type=='MESH':
            bm=bmesh.new();bm.from_mesh(o.data)
            bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
            bm.to_mesh(o.data);bm.free()
            o.data.validate(clean_customdata=True);o.data.update()
            for p in o.data.polygons:p.use_smooth=False
            for m in o.data.materials:
                if m and not m.use_nodes:
                    color=tuple(m.diffuse_color);m.use_nodes=True
                    m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=color
                if m and m.use_nodes:
                    bs=m.node_tree.nodes.get('Principled BSDF')
                    if bs:
                        bs.inputs['Roughness'].default_value=.85
                        bs.inputs['Metallic'].default_value=0
    scene.frame_set(0);bpy.context.view_layer.update()
    return scene

def bounds():
    deps=bpy.context.evaluated_depsgraph_get()
    coords=[]
    for o in bpy.context.scene.objects:
        if o.type=='MESH':
            e=o.evaluated_get(deps)
            coords.extend(e.matrix_world @ Vector(c) for c in e.bound_box)
    return Vector(tuple(min(v[i] for v in coords) for i in range(3))),Vector(tuple(max(v[i] for v in coords) for i in range(3)))

def root_model(name,height=None,length=None,fish=False):
    lo,hi=bounds()
    scale=height/(hi.z-lo.z) if height else length/(hi.y-lo.y)
    root=bpy.data.objects.new(name,None);bpy.context.scene.collection.objects.link(root)
    # Coordinate normalization belongs to a child, keeping the public root identity.
    axis=bpy.data.objects.new(name+'_units',None);bpy.context.scene.collection.objects.link(axis);axis.parent=root
    for o in list(bpy.context.scene.objects):
        if o not in [root,axis] and o.parent is None:o.parent=axis
    axis.scale=(scale,)*3
    axis.location=(0,0,0 if fish else -lo.z*scale+.002)
    if fish:
        axis.rotation_euler.z=math.pi/2 # native -Y -> +X after glTF conversion
        # Keep tall source fins beneath the shallow pond's water even after age scaling.
        axis.scale.z=min(scale,.10/(hi.z-lo.z))
        axis.location.z=-(hi.z+lo.z)*.5*axis.scale.z
    bpy.context.view_layer.update()
    return root

def export(path):
    path.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',
        export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,
        export_frame_step=1,export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,export_cameras=False,export_lights=False,
        export_yup=True,export_skins=True,export_extras=True)

def material(name,hexcolor):
    m=bpy.data.materials.new(name);m.use_nodes=True
    rgb=[int(hexcolor[i:i+2],16)/255 for i in (0,2,4)]
    rgb=[((c+.055)/1.055)**2.4 if c>.04045 else c/12.92 for c in rgb]
    bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*rgb,1);bs.inputs['Roughness'].default_value=.85
    m.diffuse_color=(*rgb,1);return m

def library():
    catalog_path=ART/'catalog.json'
    catalog=json.loads(catalog_path.read_text()) if catalog_path.exists() else []
    packs=['farm'] if args.only=='farm' else ['animals','farm','monsters']
    catalog=[item for item in catalog if item['id'].split('/')[0] not in packs]
    for pack in (['farm'] if args.only=='farm' else ['animals','farm','monsters']):
        folder=SOURCE/PACKS[pack]
        paths=sorted(folder.rglob('*.gltf')) if pack!='farm' else sorted((folder/'Blends').glob('*.blend'))
        for path in paths:
            scene=load(path)
            for a in bpy.data.actions:a.name=slug(a.name)
            name=slug(path.stem)
            if pack=='monsters':name=slug(path.parent.parent.name)+'-'+name
            root_model(pack+'_'+name,height=1)
            out=ART/'library'/pack/(name+'.glb');export(out)
            catalog.append({'id':pack+'/'+name,'source':str(path.relative_to(SOURCE)),'file':str(out.relative_to(REPO)).replace('\\','/'),'license':'CC0-1.0','status':'reserved' if pack=='monsters' else 'candidate','bytes':out.stat().st_size})
    (ART/'catalog.json').write_text(json.dumps(catalog,indent=2))

def fish():
    # Geometric variants are explicit: the pack has no Ranchu/Guppy/Angelfish.
    variants={'kohaku':('Koi',.40),'sanke':('Koi',.40),'ogon':('Koi',.40),'ryukin':('Goldfish',.32),'ranchu':('Goldfish',.30),'guppy':('BlueGoldfish',.24),'betta':('Betta',.31),'angel':('MoorishIdol',.29)}
    catalog={}
    for kind,(name,length) in variants.items():
        scene=load(SOURCE/PACKS['fish']/'Blends'/(name+'.blend'))
        palette=None
        if kind=='ryukin':palette=['ED592E','FFF0CF','F38A44','F17B42','BB4627','171E27']
        if kind=='ranchu':palette=['ED6D2D','FFD090','F38A44','F49A4F','B94B28','171E27']
        if kind=='betta':palette=['5A4DB8','645AD3','171E27']
        if kind=='angel':palette=['E9E5D9','303039','171E27']
        if kind=='ogon':palette=['E3AF31','F5CB61','F7D47C','BB8726','191B22']
        if kind=='kohaku':palette=['DF482E','EFE5CF','F8F1DF','EBDCC4','191B22']
        if kind=='sanke':palette=['DA4A30','EFE5CF','FAF3DF','27262A','191B22']
        if kind=='guppy':palette=['9AACBB','4388C6','C1CCD3','345CB0','242633','22252E']
        for o in scene.objects:
            if o.type!='MESH':continue
            if palette:
                for i in range(len(o.data.materials)):
                    original=o.data.materials[i]
                    color='171E27' if original and 'eye' in original.name.lower() else palette[min(i,len(palette)-1)]
                    o.data.materials[i]=material(kind+'_'+str(i),color)
            if kind=='ranchu':
                # A round-bodied approximation; the source is a goldfish.
                for v in o.data.vertices:v.co.y*=.82;v.co.z*=1.12
            if kind=='angel':
                for v in o.data.vertices:v.co.z*=1.25;v.co.x*=.85
        keep={}
        for a in list(bpy.data.actions):
            key={'Swimming_Normal':'swim','Swimming_Fast':'swim_fast'}.get(a.name)
            if key:keep[key]=a
            else:bpy.data.actions.remove(a)
        for k,a in keep.items():a.name=k
        root_model('fish_'+kind,length=length,fish=True)
        out=ART/'library/fish-variants'/(kind+'.glb');export(out)
        catalog[kind]={'file':kind+'.glb','source':name,'modified':True,'animations':list(keep),'length':length,'license':'CC0-1.0','approximation':kind in {'ranchu','guppy','angel'}}
    outdir=ART/'library/fish-variants'
    (outdir/'manifest.json').write_text(json.dumps(catalog,indent=2)+'\n')
    path=ART/'catalog.json'
    entries=json.loads(path.read_text()) if path.exists() else []
    entries=[item for item in entries if not item['id'].startswith('fish-variants/')]
    for kind,item in catalog.items():
        entries.append({'id':'fish-variants/'+kind,
            'source':str((SOURCE/PACKS['fish']/'Blends'/(item['source']+'.blend')).relative_to(SOURCE)),
            'file':str((outdir/item['file']).relative_to(REPO)).replace('\\','/'),
            'license':'CC0-1.0','status':'candidate','approximation':item['approximation'],'forward':'+X'})
    path.write_text(json.dumps(entries,indent=2)+'\n')

def fish_candidates():
    path=ART/'catalog.json'
    catalog=json.loads(path.read_text()) if path.exists() else []
    catalog=[item for item in catalog if not item['id'].startswith('fish/')]
    for name in ['Clownfish','Puffer','Tetra']:
        source=SOURCE/PACKS['fish']/'Blends'/(name+'.blend')
        scene=load(source,allow_hidden=True)
        keep={}
        for action in list(bpy.data.actions):
            key={'Swimming_Normal':'swim','Swimming_Fast':'swim_fast'}.get(action.name)
            if key:keep[key]=action
            else:bpy.data.actions.remove(action)
        for key,action in keep.items():action.name=key
        root_model('fish_'+slug(name),length=.30,fish=True)
        out=ART/'library/fish'/(slug(name)+'.glb');export(out)
        catalog.append({'id':'fish/'+slug(name),'source':str(source.relative_to(SOURCE)),
            'file':str(out.relative_to(REPO)).replace('\\','/'),'license':'CC0-1.0',
            'status':'candidate; price and rarity pending','forward':'+X','bytes':out.stat().st_size})
    path.write_text(json.dumps(catalog,indent=2))

if args.only in ['fish','all']:fish()
if args.only in ['farm','library','all']:library()
if args.only in ['fish-candidates','all']:fish_candidates()
print('BD188_PREPARED')
