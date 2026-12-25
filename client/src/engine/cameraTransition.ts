import {cameraPosition,type ManualCameraPose,type ManualCameraMode,type CameraPoint} from "./cameraInput";

/** Explicit view transitions only. Ordinary follow, movement and gestures keep
 * their own existing update paths. Coordinates are the displayed world pose,
 * never the destination pose of an interrupted transition. */
export type CameraTransitionKind="none"|"blend"|"fade";
export const CAMERA_TRANSITION={fadeOut:.12,fadeIn:.16,maxBlendMetres:2.4} as const;
const metric=(a:CameraPoint,b:CameraPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const shortestCameraAngle=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
/** Don't skip an entire visible transition after a slow render or tab stall.
 * Normal 30/60/120 Hz paths remain wall-time based. */
export function cameraTransitionDt(dt:number){return Number.isFinite(dt)?Math.max(0,Math.min(.075,dt)):0;}
export function cameraBlendProgress(t:number){
  const p=Math.max(0,Math.min(1,t));
  return p*p*(3-2*p);
}
export function cameraTransitionKind(from:ManualCameraPose,to:ManualCameraPose,fromMode:ManualCameraMode,toMode:ManualCameraMode,floorHeight:number,reduced:boolean):CameraTransitionKind{
  if(reduced||fromMode===toMode&&metric(from.target,to.target)<.001&&Math.abs(shortestCameraAngle(from.yaw,to.yaw))<.0001&&
    Math.abs(from.elevation-to.elevation)<.0001&&Math.abs(from.distance-to.distance)<.001&&Math.abs(from.zoomDistance-to.zoomDistance)<.001)return "none";
  // God switches change visible layers/projection. Never fly through a roof.
  if(fromMode==="god"||toMode==="god")return "fade";
  const a=cameraPosition(from),b=cameraPosition(to);
  const sameFloor=(x:number,y:number)=>Math.floor(x/floorHeight)===Math.floor(y/floorHeight);
  if(!sameFloor(from.target[1],to.target[1])||!sameFloor(a[1],b[1])||
    metric(a,b)>CAMERA_TRANSITION.maxBlendMetres||metric(from.target,to.target)>2||
    Math.abs(shortestCameraAngle(from.yaw,to.yaw))>1.1||Math.abs(from.elevation-to.elevation)>.5)return "fade";
  return "blend";
}
export function cameraBlendSeconds(from:ManualCameraPose,to:ManualCameraPose){
  return Math.min(.35,.18+metric(cameraPosition(from),cameraPosition(to))*.06+
    Math.abs(shortestCameraAngle(from.yaw,to.yaw))*.05);
}
export function blendCameraPose(from:ManualCameraPose,to:ManualCameraPose,t:number):ManualCameraPose{
  // Exact terminal pose preserves the user's configured limit and saved zoom.
  if(t<=0)return from;
  if(t>=1)return to;
  const p=cameraBlendProgress(t);
  return {target:[mix(from.target[0],to.target[0],p),mix(from.target[1],to.target[1],p),mix(from.target[2],to.target[2],p)],
    yaw:from.yaw+shortestCameraAngle(from.yaw,to.yaw)*p,elevation:mix(from.elevation,to.elevation,p),
    distance:mix(from.distance,to.distance,p),zoomDistance:mix(from.zoomDistance,to.zoomDistance,p)};
}
/** Ensure a cut is never exposed by a long frame: even when the next dt
 * jumps past the nominal midpoint the cut frame is fully covered. */
export function cameraFadeStep(phase:"out"|"in",elapsed:number,dt:number){
  const duration=phase==="out"?CAMERA_TRANSITION.fadeOut:CAMERA_TRANSITION.fadeIn;
  const total=Math.min(duration,elapsed+Math.max(0,Number.isFinite(dt)?dt:0));
  const progress=cameraBlendProgress(total/duration);
  return {elapsed:total,opacity:phase==="out"?progress:1-progress,complete:total>=duration};
}

/** A manual pose returning from God must restore its actual safe distance,
 * not unexpectedly expand to the independently retained requested zoom. */
export function restoredPersonalDistance(previous:ManualCameraPose,requested:number,restoreSameManualPreset:boolean){
  return restoreSameManualPreset?Math.min(previous.distance,requested):requested;
}
