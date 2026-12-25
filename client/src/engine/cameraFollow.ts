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
/** Contract for actual safety immediately, never alter the owner's
 * requested zoom. Extend gradually, without a snap after passing walls. */
export function followCameraDistance(previous:number,desired:number,safe:number,dt:number) {
  const available=Math.max(0,Math.min(desired,safe));
  if(available<=previous)return available;
  const elapsed=Number.isFinite(dt)?Math.max(0,Math.min(.20,dt)):0;
  const next=previous+Math.min((available-previous)*(-Math.expm1(-5*elapsed)),4.0*elapsed);
  return available-next<.003?available:next;
}

/** Keep an automatically translating indoor camera inside the staircase
 * opening, rather than allowing a long rig to run ahead onto the upper
 * slab and then becoming physically unable to descend. This is only an
 * actual clearance limit; it does not rewrite the chosen zoom or yaw.
 * The supported staircase/landings get a compact rig, with a continuous
 * approach margin rather than a hard switch at the first tread. */
export function stairFollowLimit(target:CameraPoint,available:number,stair:{x0:number;x1:number;zBottom:number;zTop:number}){
  const outsideX=Math.max(0,stair.x0-target[0],target[0]-stair.x1);
  const outsideZ=Math.max(0,stair.zTop-target[2],target[2]-stair.zBottom);
  const outside=Math.max(0,Math.hypot(outsideX,outsideZ)-.9);
  return Math.min(available,1.45+outside*2.1);
}
