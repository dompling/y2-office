import type { CameraPoint } from "./cameraInput";

/** The old app had no explicit lock preference. New and migrated users
 * should not lose their character unless they deliberately unlock. */
export const CAMERA_LOCK_KEY="y2-office-camera-position-lock-v1";
export function readCameraLock(value:unknown){return value!=="off";}
export function cameraFollowActive(preferred:boolean,mode:string,canControl:boolean){return preferred&&mode!=="god"&&canControl;}

export function pointDistance(a:CameraPoint,b:CameraPoint){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
/** Root-space translation only. Limit lag so a near camera does not lose
 * its subject when a low frame arrives. Never feed actor yaw into the rig. */
export function followCameraTarget(previous:CameraPoint,visual:CameraPoint,dt:number,distance:number):CameraPoint{
  const d=pointDistance(previous,visual);
  if(d<.002)return visual;
  const elapsed=Number.isFinite(dt)?Math.max(0,Math.min(.20,dt)):0;
  const maxLag=Math.max(.035,Math.min(.16,distance*.09));
  const f=Math.max(-Math.expm1(-18*elapsed),1-maxLag/d);
  return [previous[0]+(visual[0]-previous[0])*f,previous[1]+(visual[1]-previous[1])*f,
    previous[2]+(visual[2]-previous[2])*f];
}
/** Fixed-view rule: never automatically zoom in, pull back, or contract
 * the camera distance on occlusion. Only user manual zoom changes desired
 * distance; blocking geometry is handled exclusively by occlusion fading. */
export function followCameraDistance(_previous:number,desired:number,_safe:number,_dt:number) {
  return Math.max(0,Number.isFinite(desired)?desired:0);
}

/** Fixed-view rule: staircase proximity never contracts or clamps the
 * user's requested follow distance. Occluding rails/edges fade instead. */
export function stairFollowLimit(_target:CameraPoint,available:number,_stair:{x0:number;x1:number;zBottom:number;zTop:number}){
  return available;
}
