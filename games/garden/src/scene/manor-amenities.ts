import { Group,Mesh,MeshStandardMaterial,CylinderGeometry } from 'three';
import { loadModel } from '../loading';
import { AMENITIES,type Amenity } from '../manor-amenities';
import type { Garden } from '../sim';
/** Optional facilities are absent until their own construction records exist. */
export class ManorAmenities {
 readonly group=new Group();
 private active=new Map<Amenity,Group>();
 private pending=new Set<Amenity>();
 private water:Mesh[]=[];
 private built=new Set<string>();
 private failed=new Set<Amenity>();
 private running=true;
 get fountainRunning() { return this.running; }
 toggleFountain() {this.running=!this.running;for(const w of this.water)w.visible=this.running;}
 sync(g:Garden) {
  this.built=new Set(g.expansion.built.map(b=>b.project));
  for(const kind of Object.keys(AMENITIES) as Amenity[]) {
   const a=AMENITIES[kind],built=this.built.has(a.project);
   if(!built) { this.active.get(kind)?.removeFromParent();this.active.delete(kind);if(kind==='fountain')this.water=[];continue; }
   if(this.active.has(kind)||this.pending.has(kind)||this.failed.has(kind))continue;
   this.pending.add(kind);
   void loadModel(`./models/manor/${kind}.glb`).then(gltf=>{
    if(!this.built.has(a.project))return;
    const model=gltf.scene.clone(true);model.position.set(a.x,0,a.z);model.userData.amenity=kind;
    model.traverse(o=>{if(o instanceof Mesh){o.castShadow=true;o.receiveShadow=true;}});
    if(kind==='fountain')for(const [y,r,h] of [[.24,.49,.018],[.72,.27,.018],[1.03,.14,.018],[1.17,.014,.28]]) {
     const water=new Mesh(new CylinderGeometry(r,r,h,16),new MeshStandardMaterial({color:'#8acbdc',transparent:true,opacity:.7,roughness:.12}));water.position.y=y;water.visible=this.running;model.add(water);this.water.push(water);
    }
    this.active.set(kind,model);this.group.add(model);
   }).catch(()=>{this.failed.add(kind);/* Optional art failure never blocks or retries every frame. */}).finally(()=>this.pending.delete(kind));
  }
 }
}
