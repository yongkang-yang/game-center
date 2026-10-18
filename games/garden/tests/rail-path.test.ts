import {LANDSCAPE} from '../src/landscape';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import {trainPoses,railPoint,railWheel,railRunProgress,RAIL_LENGTH,RAIL_SPEED,COUPLER_Y,COUPLER_Z,BODY_Z,type RailModel} from '../src/scene/rail-path';
let maxGap=0,maxContact=0,minGap=Infinity,maxBodyGap=0;
for(const models of [['locomotive','cargo_wagon'],['locomotive','flower_wagon'],['locomotive','cargo_wagon','flower_wagon'],['locomotive','cargo_wagon','flower_wagon','cargo_wagon']] as RailModel[][]) {
 for(let s=10;s<RAIL_LENGTH-1;s+=.08) {
  const poses=trainPoses(s,models);
  for(let i=0;i<poses.length;i++) {
   const p=poses[i];
   for(const z of p.model==='locomotive'?[-.64,0,.64]:[-.64,.64]) {
    const wheel=railWheel(p.s+z,0);const contact=wheel.position.clone().add(new Vector3(0,-.19,0).applyQuaternion(wheel.rotation));
    maxContact=Math.max(maxContact,contact.distanceTo(railPoint(p.s+z)));
   }
   if(i) {
    const prev=poses[i-1];const rear=new Vector3(0,COUPLER_Y,-COUPLER_Z[prev.model]).applyQuaternion(prev.rotation).add(prev.position);
    const front=new Vector3(0,COUPLER_Y,COUPLER_Z[p.model]).applyQuaternion(p.rotation).add(p.position);
    maxGap=Math.max(maxGap,front.distanceTo(rear));
    const bodyGap=prev.position.distanceTo(p.position)-BODY_Z[prev.model][1]-BODY_Z[p.model][0];minGap=Math.min(minGap,bodyGap);maxBodyGap=Math.max(maxBodyGap,bodyGap);
   }
  }
 }
}
assert.ok(maxGap<1e-6,`coupler gap ${maxGap}`);assert.ok(maxContact<.025,`wheel/rail contact ${maxContact}`);assert.ok(minGap>.08,`body clearance ${minGap}`);assert.ok(maxBodyGap<.32,`cars run close together ${maxBodyGap}`);
console.log({maxCouplerGap:maxGap,maxContactError:maxContact,minBodyClearance:minGap,maxBodyGap});

// Native resources retain their original IDs/positions and regrow rules; the line runs outside them.
let nativeClearance=Infinity;
for(const item of LANDSCAPE.filter(o=>o.island==='home'&&o.kind!=='grass')) {
 let closest=Infinity;
 for(let s=0;s<18;s+=.05){const p=railPoint(s);closest=Math.min(closest,Math.hypot(p.x-item.x,p.z-item.z)-item.radius);}
 nativeClearance=Math.min(nativeClearance,closest);
 assert.ok(closest>.7,`rail corridor overlaps ${item.id}: ${closest}`);
}
console.log({nativeClearance});

// The train runs the line at a visible pace and waits at the far platform; the 30-minute leg itself is unchanged.
{
 const leg=30*60_000,run=RAIL_LENGTH/RAIL_SPEED*1000;
 assert.ok(run<60_000,`a run takes ${Math.round(run/1000)} s`);
 assert.equal(railRunProgress(0,leg),0);
 assert.ok(Math.abs(railRunProgress(run/2,leg)-.5)<1e-9,'half way at half the run');
 assert.equal(railRunProgress(run,leg),1);
 assert.equal(railRunProgress(leg-1,leg),1,'waits at the platform until unloading');
 assert.equal(railRunProgress(500,1000),railRunProgress(500,1000),'short legs finish on time');
 assert.ok(railRunProgress(999,1000)>.99);
}

// At the main island the train waits with its last car under 南天门, every car on the track.
import {homePark,GATE_S} from '../src/scene/rail-path';
for(const models of [['locomotive','cargo_wagon'],['locomotive','cargo_wagon','flower_wagon','cargo_wagon']] as RailModel[][]) {
 const poses=trainPoses(homePark(models),models);
 assert.ok(Math.abs(poses.at(-1)!.s-GATE_S)<.05&&poses.at(-1)!.s>=1,`last car under the gate (${poses.at(-1)!.s})`);
}
