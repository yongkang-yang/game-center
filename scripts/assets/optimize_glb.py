"""Repack self-contained GLBs, deduplicate accessors and simplify animation.

No decoder extension or runtime dependency. RDP keeps component interpolation error
below tolerance (2e-4); quaternion interpolation uses spherical interpolation.
"""
import argparse,copy,json,math,struct
from pathlib import Path

SIZES={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
LOOPS={'idle','walk','run','sit_idle','sleep','sniff','eat','sad','carry','carry_run','swim','swim_fast'}

def optimize(path,repair_loops=False):
    original=path.read_bytes();n=struct.unpack_from('<I',original,12)[0];d=json.loads(original[20:20+n])
    offset=20+n;length=struct.unpack_from('<I',original,offset)[0];binary=original[offset+8:offset+8+length]
    oldviews=d.get('bufferViews',[]);oldacc=d.get('accessors',[]);repaired=False
    out=bytearray();views=[];accessors=[];viewcache={};acccache={}
    def view(data,target=None):
        key=(data,target)
        if key in viewcache:return viewcache[key]
        while len(out)%4:out.append(0)
        v={'buffer':0,'byteOffset':len(out),'byteLength':len(data)}
        if target is not None:v['target']=target
        out.extend(data);idx=len(views);views.append(v);viewcache[key]=idx;return idx
    def accessor(a,data=None,count=None):
        a=copy.deepcopy(a)
        if data is None:
            v=oldviews[a['bufferView']];raw=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
            a['bufferView']=view(raw,v.get('target'))
        else:
            a['bufferView']=view(data);a.pop('byteOffset',None);a['count']=count
            a.pop('min',None);a.pop('max',None)
            if a['type']=='SCALAR':
                vals=struct.unpack('<'+'f'*(len(data)//4),data);a['min']=[min(vals)];a['max']=[max(vals)]
        key=json.dumps(a,sort_keys=True)
        if key not in acccache:acccache[key]=len(accessors);accessors.append(a)
        return acccache[key]
    mapping={}
    def ref(i):
        if i not in mapping:mapping[i]=accessor(oldacc[i])
        return mapping[i]
    def floats(i):
        a=oldacc[i];v=oldviews[a['bufferView']];start=v.get('byteOffset',0)+a.get('byteOffset',0);width=SIZES[a['type']]
        assert a['componentType']==5126 and not v.get('byteStride')
        nums=struct.unpack_from('<'+'f'*(a['count']*width),binary,start)
        return [nums[i:i+width] for i in range(0,len(nums),width)]
    for mesh in d.get('meshes',[]):
        for p in mesh['primitives']:
            p['attributes']={k:ref(i) for k,i in p['attributes'].items()}
            if 'indices'in p:p['indices']=ref(p['indices'])
            for t in p.get('targets',[]):
                for k,i in t.items():t[k]=ref(i)
    for skin in d.get('skins',[]):
        if 'inverseBindMatrices'in skin:skin['inverseBindMatrices']=ref(skin['inverseBindMatrices'])
    for img in d.get('images',[]):
        if 'bufferView'in img:
            v=oldviews[img['bufferView']];start=v.get('byteOffset',0);img['bufferView']=view(binary[start:start+v['byteLength']])
    for anim in d.get('animations',[]):
        channels={c['sampler']:c for c in anim['channels']}
        for i,s in enumerate(anim['samplers']):
            if s.get('interpolation','LINEAR')!='LINEAR':s['input']=ref(s['input']);s['output']=ref(s['output']);continue
            ts=floats(s['input']);rows=floats(s['output']);pathkind=channels[i]['target']['path']
            if len(ts)!=len(rows):s['input']=ref(s['input']);s['output']=ref(s['output']);continue
            if repair_loops and anim['name'] in LOOPS:
                if rows[-1]!=rows[0]:repaired=True
                rows[-1]=rows[0]
            keep={0,len(ts)-1}
            constant=all(max(abs(x-y) for x,y in zip(r,rows[0]))<1e-7 for r in rows)
            if not constant:
                stack=[(0,len(ts)-1)]
                while stack:
                    lo,hi=stack.pop();worst=0;at=None;dt=ts[hi][0]-ts[lo][0]
                    left,right=rows[lo],rows[hi]
                    dot=sum(x*y for x,y in zip(left,right)) if pathkind=='rotation' else 0
                    if pathkind=='rotation' and dot<0:right=tuple(-v for v in right);dot=-dot
                    theta=math.acos(max(-1,min(1,dot))) if pathkind=='rotation' else 0
                    for j in range(lo+1,hi):
                        u=(ts[j][0]-ts[lo][0])/dt if dt else 0
                        if pathkind=='rotation' and theta>.0001:
                            weights=(math.sin((1-u)*theta)/math.sin(theta),math.sin(u*theta)/math.sin(theta))
                        else:weights=(1-u,u)
                        predicted=[weights[0]*x+weights[1]*y for x,y in zip(left,right)]
                        error=max(abs(rows[j][k]-predicted[k]) for k in range(len(rows[j])))
                        if pathkind=='rotation':error=min(error,max(abs(rows[j][k]+predicted[k]) for k in range(4)))
                        if error>worst:worst=error;at=j
                    if worst>2e-4:keep.add(at);stack.extend([(lo,at),(at,hi)])
            keep=sorted(keep)
            for key,src,data in [('input',s['input'],ts),('output',s['output'],rows)]:
                values=[v for k in keep for v in data[k]]
                s[key]=accessor(oldacc[src],struct.pack('<'+'f'*len(values),*values),len(keep))
    d['accessors']=accessors;d['bufferViews']=views;d['buffers']=[{'byteLength':len(out)}]
    while len(out)%4:out.append(0)
    encoded=json.dumps(d,separators=(',',':')).encode()
    while len(encoded)%4:encoded+=b' '
    payload=struct.pack('<III',0x46546c67,2,28+len(encoded)+len(out))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+struct.pack('<II',len(out),0x004e4942)+out
    if len(payload)<len(original) or repaired:
        path.write_bytes(payload);return len(original),len(payload)
    return len(original),len(original)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('paths',type=Path,nargs='+');p.add_argument('--repair-loops',action='store_true');a=p.parse_args()
    before=after=0
    for path in a.paths:
        for f in ([path] if path.is_file() else sorted(path.rglob('*.glb'))):
            x,y=optimize(f,a.repair_loops);before+=x;after+=y
    print(f'{before:,} -> {after:,} bytes ({100*(1-after/before):.1f}% smaller)')
