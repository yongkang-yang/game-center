import { Group, Vector3, Quaternion, CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Mesh, PointLight, type MeshStandardMaterial, type Object3D, type PerspectiveCamera } from 'three';
import { FACTORY_PLATFORM, FACTORY_STATION_ISLET, factoryStationOutline } from '../rail-layout';
import type { Garden } from '../sim';
import { FACTORY_STATION_NAME, hasIndustry } from '../industry';
import { Geo, P, Rand, lantern } from './artisan';
import { drawRailLettering, railPlaque, railPlaqueMaterial } from './rail-plaque';
import { cachedLodModel, cachedModel } from './model-cache';
import * as art from './scenery';
import { seasonAt } from './seasons';

/** Stations on the open side of the line, away from the manor and the factory, each on its own islet; y is the platform top. */
const PIER_ROCK:art.Ramp=['#8d8379','#a19588','#b4a899','#c5baab','#d4cabb'];
// The main island has no platform: the train runs in through 南天门 (BD-232), which is the stop.
export const STATIONS=[
  {name:FACTORY_STATION_NAME,...FACTORY_PLATFORM,toward:-1}, // the track lies on its -z side
] as const;
import { railPoint, railWheel, inRailCorridor, trainPoses, railRunProgress, RAIL_LENGTH, RAIL_CURVE, GATE_S, homePark, GAUGE, COUPLER_Y, COUPLER_Z, type RailModel } from './rail-path';
import { NanTianMenScene } from './nantianmen';
export class RailwayScene {
  readonly gate: NanTianMenScene;
  readonly root=new Group(); readonly pickables:Object3D[]=[];
  readonly cars=new Group(); private staticRoot=new Group(); private stations=new Group();
  private g:Garden|null=null;private models:RailModel[]=[];private park=GATE_S;private clock=0;private built=false;private key='';private visited=false;
  private previousHead:number|null=null;
  private stationPlaque?: MeshStandardMaterial;
  private stationLights:PointLight[]=[];private cargoLights:PointLight[]=[];
  private light=new PointLight('#ffdc9e',0,5,1.5);private smoke=new Group();private travel=0;
  /** Local screenshot fixture only; never writes a Garden or settles cargo. */
  previewDistance:number|null=null;
  previewCargo:string|null=null;
  readonly headPosition=new Vector3();
  constructor(scene:Group|import('three').Scene,private glow:MeshStandardMaterial) {
    this.gate = new NanTianMenScene(glow);
    scene.add(this.root);this.root.add(this.gate.group,this.staticRoot,this.stations,this.cars,this.smoke);this.root.visible=false;
  }
  sync(g:Garden,now:number) {this.g=g;this.gate.sync(g);this.clock=now-Date.now();this.root.visible=hasIndustry(g);if(this.root.visible&&!this.built)this.build();}
  private mesh(geo:Geo) {return geo.toGroup({glow:this.glow,cast:true,receive:true});}
  private build() {
    this.built=true;const geo=new Geo();
    for(let s=0;s<RAIL_LENGTH;s+=.42) {
      const a=railPoint(s),b=railPoint(Math.min(RAIL_LENGTH,s+.43)),t=b.clone().sub(a).normalize(),right=new Vector3(t.z,0,-t.x);
      geo.box(a.x,a.y-.12,a.z,1.14,.1,.18,P.wooddark,Math.atan2(t.x,t.z));
      for(const side of [-1,1]) {const d=right.clone().multiplyScalar(side*GAUGE/2);geo.cyl(a.clone().add(d).setY(a.y-.035).toArray() as [number,number,number],b.clone().add(d).setY(b.y-.035).toArray() as [number,number,number],.035,P.metal2,5);}
      if(Math.round(s/.42)%14===0&&s>3&&s<13) {
        // a mossy rock pier under the track, in the island rim's style
        const pr=new Rand(Math.round(s*7));
        art.lobe(geo,pr,[a.x,a.y-1.15,a.z],[.62,.55,.55],PIER_ROCK,false,.1,.6);art.lobe(geo,pr,[a.x+.2,a.y-.62,a.z-.1],[.38,.4,.36],PIER_ROCK,false,.1,.6);
        art.lobe(geo,pr,[a.x,a.y-.32,a.z],[.42,.16,.36],art.leafRamp(P.grass3),false,.08,.5);
      }
    }
    // Each station stands on its own small floating islet on the outer side of the line, clear of the
    // manor and factory islands: a compact stone platform the length of the building, one lantern.
    for(const st of STATIONS) {
      const {x,y,z,toward:t}=st,season=seasonAt().season;
      // an oval islet under the platform, pushed away from the track so it never meets the big islands
      const stationLand = FACTORY_STATION_ISLET;
      art.island(geo,factoryStationOutline,stationLand.x,stationLand.z,stationLand.y,2.2,Math.round(x*13),season,{vines:7,pillars:6,stones:8,keepOut:(px,pz)=>inRailCorridor(px,pz,1.45)});
      geo.box(x,y-.16,z,st.halfWidth*2,.16,st.halfDepth*2,P.stone);geo.box(x,y,z,4.3,.06,1.42,P.stone2);
      // a pale safety edge along the side facing the track
      geo.box(x,y+.03,z+t*.73,4.3,.05,.12,'#e9d9b8');
      lantern(geo,x-2.0,z-t*.55,y,.85);lantern(geo,x+2.0,z-t*.55,y,.85);
      const lamp=new PointLight('#ffca86',0,5,1.5);lamp.position.set(x,1.2+y,z);this.root.add(lamp);this.stationLights.push(lamp);
    }
    // 南天门 on its own cloud islet just off the rim; the track runs through the opening
    {
      const at=railPoint(GATE_S),t=RAIL_CURVE.getTangentAt(GATE_S/RAIL_LENGTH),yaw=Math.atan2(t.x,t.z),season=seasonAt().season;
      art.island(geo,(a)=>2.1+.18*Math.sin(a*3+1)+.12*Math.cos(a*5),at.x,at.z,at.y-.16,1.6,1919,season,{vines:5,pillars:4,stones:5,keepOut:(x,z)=>inRailCorridor(x,z,1.1)});
      // a short stone apron under the gate and along the track inside it
      const m=geo.mark();
      geo.box(0,-.14,0,3.4,.14,2.1,P.stone);geo.box(0,-.04,0,3.1,.06,1.8,P.stone2);
      const c=Math.cos(yaw),s=Math.sin(yaw);
      // the end of the line: a timber buffer stop just behind the gate
      const back=GATE_S+.25;
      geo.box(0,.12,-back,.95,.16,.12,P.wooddark);for(const sx of[-.36,.36])geo.box(sx,.06,-back-.1,.08,.2,.08,P.wooddark);
      geo.box(0,.14,-back+.07,.36,.07,.03,'#c4523f');
      geo.transformSince(m,([x,y,z])=>[at.x+x*c+z*s,at.y+y,at.z-x*s+z*c]);
      const lamp=new PointLight('#ffca86',0,5,1.5);lamp.position.set(at.x,at.y+1.8,at.z);this.root.add(lamp);this.stationLights.push(lamp);
      this.gate.group.position.copy(at);this.gate.group.rotation.y=yaw;
    }
    this.staticRoot.add(this.mesh(geo));
    const smokeGeo=new Geo();smokeGeo.ell(0,0,0,.13,.13,.13,'#e7dfd3',6,3);
    for(let i=0;i<6;i++){const puff=this.mesh(smokeGeo);puff.userData.phase=i/6;this.smoke.add(puff);}
  }
  private clear(group:Group) {for(const c of [...group.children]){group.remove(c);c.traverse(o=>{if((o as Mesh).isMesh&&!o.userData.shared)(o as Mesh).geometry.dispose();});}}
  private rebuild(lod:boolean, stationLod:boolean, load:boolean) {
    this.clear(this.cars);this.clear(this.stations);this.cargoLights=[];
    const models:RailModel[]=['locomotive','cargo_wagon','flower_wagon'];
    // Lv3 adds a module to this train, never a second vehicle.
    if(this.g?.railway.level===3)models.push('cargo_wagon');
    for(const name of models) {
      const car=new Group();car.userData.model=name;
      const model=load?cachedModel(`industry/${name}${lod?'.lod':''}`,()=>this.key=''):null;
      car.userData.modelReady=!!model;
      if(model)car.add(model.clone(true));else {
        // placeholder until the models load: the same dark green and brass as the real train
        const geo=new Geo();geo.box(0,.38,0,.86,.5,name==='locomotive'?2.2:1.7,name==='locomotive'?'#3d5a3f':P.wood);
        if(name==='locomotive'){geo.cyl([0,.63,-.2],[0,.63,1.0],.32,'#3d5a3f',10);geo.cyl([0,.9,.75],[0,1.35,.75],.11,'#c9a24a',7);geo.box(0,.8,-.65,.9,.65,.7,'#2f4733');geo.box(0,1.15,-.65,1.0,.08,.85,P.metal);}
        car.add(this.mesh(geo));
        for(const side of [-1,1])for(const [i,z] of (name==='locomotive'?[-.64,0,.64]:[-.64,.64]).entries()) {
          const wheelGeo=new Geo();wheelGeo.cyl([-.035,0,0],[.035,0,0],.19,P.metal,10);
          const wheel=this.mesh(wheelGeo);wheel.name=`wheel-${side<0?'left':'right'}-${i}`;wheel.position.set(side*.405,.19,z);car.add(wheel);
        }
      }
      if((this.g?.railway.level??1)>=2&&name==='cargo_wagon') {
        const module=new Geo();
        for(const x of [-.44,.44])for(const z of [-.69,.69])module.box(x,.48,z,.055,.5,.055,P.woodmid);
        for(const x of [-.44,.44])module.box(x,.95,0,.065,.065,1.45,P.woodlight);
        car.add(this.mesh(module));
      }
      // Compatible coupler geometry sits at explicit, shared exported anchor coordinates.
      const coupling=new Geo();for(const sign of [-1,1])coupling.cyl([0,COUPLER_Y,sign*(name==='locomotive'?.9:.65)],[0,COUPLER_Y,sign*COUPLER_Z[name]],.045,P.metal,6);
      car.add(this.mesh(coupling));
      for(const kind of ['wood','stone','sand','plank','brick','glass','metal','fuel']) {
        const payload=new Geo();
        const color=kind==='glass'?P.blue:kind==='metal'?P.metal2:kind==='brick'?P.terra:kind==='stone'?P.stone:kind==='fuel'?P.tin:P.woodlight;
        for(const dx of [-.22,.22])for(const dz of [-.35,.25]) {
          if(kind==='wood'||kind==='plank')for(let k=0;k<3;k++)payload.box(dx,.57+k*.09,dz,.35,.065,.55,color);
          else if(kind==='fuel')payload.cyl([dx,.55,dz],[dx,.87,dz],.16,color,8);
          else payload.box(dx,.55,dz,.35,.28,.43,color);
        }
        const cargo=this.mesh(payload);cargo.name=`load-${kind}`;car.add(cargo);
      }
      if(name!=='locomotive'){const light=new PointLight('#ffe0b4',0,3,1.5);light.position.set(0,1.3,0);car.add(light);this.cargoLights.push(light);}
      car.traverse(o=>o.userData.industry='railway');this.cars.add(car);
    }
    const front=this.cars.children[0],lampGeo=new Geo();lampGeo.ell(0,1.05,1.1,.1,.1,.065,P.window2,8,4);front.add(this.mesh(lampGeo));front.add(this.light);this.light.position.set(0,1.05,1.2);
    for(const st of STATIONS) {
      const {x,z}=st,y=st.y+.06;
      const model = cachedLodModel('industry/train_station', !stationLod, () => { this.key = ''; });
      if (model) {
        const station = model.clone(true);
        station.position.set(x, y, z - st.toward * .05);
        // The supplied bench faces +Z. Turn it toward the track and factory island.
        station.rotation.y = st.toward < 0 ? Math.PI : 0;
        this.stationPlaque ??= railPlaqueMaterial(st.name, '#efe2bd', '#254736', .765 / .202);
        station.add(railPlaque(this.stationPlaque, [0, 1.267, .765, .202, .194, .129]));
        station.traverse(o => { o.userData.industry = 'railway'; });
        this.stations.add(station);
      } else {
        const label = stationLabel(st.name);
        label.position.set(x, y + 1.4, z);
        label.userData.industry = 'railway';
        this.stations.add(label);
      }
    }
    this.pickables.splice(0,this.pickables.length,this.staticRoot,this.cars,this.stations,this.gate.group);
    this.models=this.cars.children.map(c=>c.userData.model as RailModel);this.park=homePark(this.models);
  }
  update(dt:number,time:number,camera:PerspectiveCamera,target:Vector3,low:boolean,night:boolean) {
    if(!this.root.visible||!this.g)return;
    this.gate.update(camera,target,low);
    const close=(camera.position.distanceTo(this.headPosition)<24&&target.distanceTo(this.headPosition)<12)||target.distanceTo(railPoint(RAIL_LENGTH-4))<16;this.visited ||=close;
    const lod=low||camera.position.distanceTo(this.headPosition)>30;
    const station = STATIONS[0];
    const stationLod = low || Math.hypot(camera.position.x - station.x, camera.position.y - station.y, camera.position.z - station.z) >= 24
      || Math.hypot(target.x - station.x, target.y - station.y, target.z - station.z) >= 12;
    const key = `${this.visited}:${lod}:${stationLod}:${this.g.railway.level}`;
    if (key !== this.key) { this.key = key; this.rebuild(lod, stationLod, this.visited); }
    const trip=this.g.railway.trip,now=Date.now()+this.clock;
    // The leg's timing stays the sim's (cargo counts on arrivesAt), but the train itself runs the line at a
    // steady visible pace and then waits at the far platform until it unloads, instead of crawling for 30 minutes.
    const progress=trip?railRunProgress(now-trip.departedAt,trip.arrivesAt-trip.departedAt):this.g.railway.at==='factory'?1:0;
    // Push-pull operation on a single track: on return the same consist reverses without teleporting cars.
    const along=trip?.from==='factory'?1-progress:progress;
    const models=this.models,park=this.park;
    const head=this.previewDistance??(park+(RAIL_LENGTH-2-park)*along);
    const poses=trainPoses(head,models);
    const moving=(!!trip&&progress<1)||this.previewDistance!==null;
    if(this.previousHead!==null)this.travel+=head-this.previousHead;this.previousHead=head;
    for(let i=0;i<poses.length;i++) {
      const car=this.cars.children[i],pose=poses[i];car.position.copy(pose.position);car.quaternion.copy(pose.rotation);
      const loadKind=this.previewCargo??(trip?Object.keys(trip.cargo).find(id=>(trip.cargo[id as keyof typeof trip.cargo]??0)>0):null);
      const loaded=!!loadKind;
      car.traverse(o=>{
        if(o.name.startsWith('wheel-')) {
          const [,side,index]=o.name.split('-');const z=pose.model==='locomotive'?[-.64,0,.64][Number(index)]:[-.64,.64][Number(index)];
          const wheel=railWheel(pose.s+z,side==='left'?-.405:.405),inverse=pose.rotation.clone().invert();
          o.position.copy(wheel.position).sub(pose.position).applyQuaternion(inverse);
          o.quaternion.copy(inverse.multiply(wheel.rotation)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),this.travel/.19));
        }
        if(o.name==='cargo')o.visible=loaded&&i>0&&pose.model==='flower_wagon';
        if(o.name.startsWith('load-'))o.visible=loaded&&i>0&&o.name===`load-${loadKind}`&&(pose.model!=='flower_wagon'||!car.userData.modelReady);
      });
    }
    this.headPosition.copy(poses[0]?.position??railPoint(park));this.light.intensity=night?2.8:0;for(const lamp of this.stationLights)lamp.intensity=night?1.8:0;for(const lamp of this.cargoLights)lamp.intensity=night?.7:0;
    for(const puff of this.smoke.children) {
      const t=(time*.45+puff.userData.phase)%1;puff.visible=moving;
      puff.position.copy(new Vector3(0,1.45,.65).applyQuaternion(poses[0]?.rotation??this.root.quaternion).add(this.headPosition));
      puff.position.y+=t*1.5;puff.position.x-=t*.7;puff.scale.setScalar(.45+t*1.4);
    }
  }
}

const stationPaint=new Map<string,SpriteMaterial>();
function stationLabel(name:string) {
  let material=stationPaint.get(name);
  if(!material){const canvas=document.createElement('canvas');canvas.width=256;canvas.height=72;const c=canvas.getContext('2d')!;c.fillStyle='#fff6e7';c.beginPath();c.roundRect(3,3,250,66,24);c.fill();c.lineWidth=5;c.strokeStyle='#8a9d8b';c.stroke();const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;drawRailLettering(c,name,'#624d36',46,128,36,212,()=>{texture.needsUpdate=true;});material=new SpriteMaterial({map:texture,depthTest:false,transparent:true,toneMapped:false});stationPaint.set(name,material);}
  const sprite=new Sprite(material);sprite.scale.set(1.8,.51,1);sprite.renderOrder=11;return sprite;
}
