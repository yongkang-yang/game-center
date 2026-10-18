// Metres, rail contact plane; the same arc-length curve drives track, axles and coupling tests.
import { CatmullRomCurve3, Vector3, Quaternion, Matrix4 } from 'three';
export const GAUGE=.72, WHEEL_RADIUS=.19, AXLE_Z=.64, COUPLER_Y=.32;
export const CAR_LENGTH={locomotive:2.8,cargo_wagon:2.1,flower_wagon:2.1};
// Coupler anchors sit just past each body's measured ends so the cars run close (set-train-couplers.mjs).
export const COUPLER_Z={locomotive:1.22,cargo_wagon:.95,flower_wagon:1.04};
/** Measured body ends of each GLB (front, rear), for clearance checks. */
export const BODY_Z={locomotive:[1.11,1.14],cargo_wagon:[.87,.87],flower_wagon:[.89,.99]} as const;
export type RailModel=keyof typeof CAR_LENGTH;
export const RAIL_CURVE=new CatmullRomCurve3([
  new Vector3(.3,.13,-9.5),new Vector3(8,.13,-9.5),new Vector3(20,.48,-11.8),
  new Vector3(31,.75,-15.5),new Vector3(41,.53,-14.5),new Vector3(54,.53,-14.5),
],false,'centripetal');
RAIL_CURVE.arcLengthDivisions=1200;export const RAIL_LENGTH=RAIL_CURVE.getLength();
export function railPoint(s:number) { return RAIL_CURVE.getPointAt(Math.max(0,Math.min(1,s/RAIL_LENGTH))); }
export function railPose(s:number, axle=AXLE_Z) {
  const rear=railPoint(s-axle),front=railPoint(s+axle),forward=front.clone().sub(rear).normalize();
  const right=new Vector3(0,1,0).cross(forward).normalize(),up=forward.clone().cross(right);
  return { position:front.add(rear).multiplyScalar(.5), rotation:new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right,up,forward)) };
}
/** Solve each following front anchor against the preceding rear anchor on the curve, not a rigid train root. */
export function trainPoses(head:number,models:RailModel[]) {
  const result:{model:RailModel;s:number;position:Vector3;rotation:Quaternion}[]=[];
  for(const model of models) {
    let s=head;
    if(result.length) {
      const prev=result.at(-1)!;
      const anchor=new Vector3(0,COUPLER_Y,-COUPLER_Z[prev.model]).applyQuaternion(prev.rotation).add(prev.position);
      let low=prev.s-COUPLER_Z[prev.model]-COUPLER_Z[model]-.3,high=prev.s-.5;
      for(let j=0;j<28;j++) {
        const mid=(low+high)/2,p=railPose(mid);
        const front=new Vector3(0,COUPLER_Y,COUPLER_Z[model]).applyQuaternion(p.rotation).add(p.position);
        if(front.clone().sub(anchor).dot(RAIL_CURVE.getTangentAt(Math.max(0,Math.min(1,prev.s/RAIL_LENGTH))))>0)high=mid;else low=mid;
      }
      s=(low+high)/2;
    }
    const pose=railPose(s);
    if(result.length) {
      const prev=result.at(-1)!;
      const rear=new Vector3(0,COUPLER_Y,-COUPLER_Z[prev.model]).applyQuaternion(prev.rotation).add(prev.position);
      const front=new Vector3(0,COUPLER_Y,COUPLER_Z[model]).applyQuaternion(pose.rotation).add(pose.position);
      // Couplers meet exactly. The small curve/chord offset is absorbed by independent axle suspension.
      pose.position.add(rear.sub(front));
    }
    result.push({model,s,...pose});
  }
  return result;
}
/** Visible train speed in metres per second; the run eases in and out at the platforms. */
export const RAIL_SPEED=2.2;
/**
 * How far along its leg (0..1) the train is drawn, `elapsed` ms after departure on a leg of `leg` ms:
 * it covers the line at RAIL_SPEED and then waits at the destination until the sim unloads it.
 */
export function railRunProgress(elapsed:number,leg:number):number {
  const run=Math.min(leg,RAIL_LENGTH/RAIL_SPEED*1000);
  const t=Math.max(0,Math.min(1,elapsed/Math.max(1,run)));
  return t*t*(3-2*t);
}
/** Each axle follows the rail independently; suspension absorbs the body's chord sag on curves. */
export function railWheel(s:number,x:number) {
  const position=railPoint(s),forward=RAIL_CURVE.getTangentAt(Math.max(0,Math.min(1,s/RAIL_LENGTH))).normalize();
  const right=new Vector3(0,1,0).cross(forward).normalize(),up=forward.clone().cross(right);
  position.addScaledVector(right,x).addScaledVector(up,WHEEL_RADIUS);
  return {position,rotation:new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right,up,forward))};
}
