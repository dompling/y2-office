import type {MapStair} from "../maps/types";
import {stairEnvelope,stairLane,stairWalkingHeight,stairBodyHeading} from "./navigationSurface";
/** Authoritative collision stays in fixed simulation steps; only presentation
 * interpolates the last two accepted poses. Large corrections, landing/tread
 * changes and seated interactions snap to the newest accepted pose. */
export type MotionPose = { x:number; y:number; z:number; heading:number };
export type MotionVector = { right:number; forward:number };
export function joystickVector(dx:number,dy:number,radius:number,deadZone=.10):MotionVector {
  if(!Number.isFinite(dx)||!Number.isFinite(dy)||!(radius>0)||deadZone<0||deadZone>=1)return {right:0,forward:0};
  const distance=Math.hypot(dx,dy);
  if(distance===0||distance/radius<=deadZone)return {right:0,forward:0};
  const magnitude=(Math.min(1,distance/radius)-deadZone)/(1-deadZone);
  return {right:dx/distance*magnitude,forward:-dy/distance*magnitude};
}
export function combineMovement(keys:MotionVector,stick:MotionVector):MotionVector {
  const right=keys.right+stick.right,forward=keys.forward+stick.forward;
  const d=Math.max(1,Math.hypot(right,forward));
  return {right:right/d,forward:forward/d};
}
export function interpolateMotion(previous:MotionPose|undefined,current:MotionPose,alpha:number,moving:boolean):MotionPose {
  if(!previous||!moving||Math.abs(previous.y-current.y)>.025||Math.hypot(current.x-previous.x,current.z-previous.z)>.15)return current;
  const a=Number.isFinite(alpha)?Math.max(0,Math.min(1,alpha)):1;
  const headingDelta=Math.atan2(Math.sin(current.heading-previous.heading),Math.cos(current.heading-previous.heading));
  return {x:previous.x+(current.x-previous.x)*a,y:current.y,z:previous.z+(current.z-previous.z)*a,heading:previous.heading+headingDelta*a};
}

/** Interpolate only an accepted short simulation step on the actual
 * stair lane, validating the support at the intermediate XZ. Neither
 * the authoritative root nor collision queries use the visual lift. */
export function interpolateStairMotion(stair:MapStair,height:number,previous:MotionPose|undefined,current:MotionPose,alpha:number,moving:boolean,supportAt:(x:number,z:number,from:MotionPose)=>number|null,lastVisual?:MotionPose):MotionPose|null {
  if(!previous||!moving||Math.hypot(current.x-previous.x,current.z-previous.z)>.15||
      !stairLane(stair,previous.x)||!stairLane(stair,current.x)||
      !stairEnvelope(stair,current.x,current.z,.20)||
      Math.abs(current.y-previous.y)>Math.max(.25,height/(stair.treads??1)+.06))return null;
  let a=Number.isFinite(alpha)?Math.max(0,Math.min(1,alpha)):1;
  const dz=current.z-previous.z;
  if(lastVisual&&Math.abs(dz)>1e-6){
    // A previous collision-safe render may already have reached the
    // newest accepted pose. If it still lies on this accepted short
    // segment, never interpolate backwards over that rendered point.
    // A genuine reversed or redirected physical segment remains legal.
    const renderedT=(lastVisual.z-previous.z)/dz;
    const segmentX=previous.x+(current.x-previous.x)*renderedT;
    if(renderedT>=0&&renderedT<=1&&Math.abs(lastVisual.x-segmentX)<.025)a=Math.max(a,renderedT);
  }
  const x=previous.x+(current.x-previous.x)*a,z=previous.z+(current.z-previous.z)*a;
  const support=supportAt(x,z,previous);
  if(support===null)return null;
  const heightVisual=stairWalkingHeight(stair,height,z);
  if(Math.abs(support-heightVisual)>.25)return null;
  return {x,y:Math.max(support,heightVisual),z,heading:stairBodyHeading(current.heading)};
}
/** A brief collision stall should not restart the walk cycle every other
 * fixed tick. Real input release / arrival cancels immediately; this cue
 * only affects the animation, never collision or physical displacement. */
export type LocomotionCue={grace:number;speed:number};
export function locomotionCue(previous:LocomotionCue,dt:number,intent:boolean,actualSpeed:number):LocomotionCue{
  if(!intent)return {grace:0,speed:0};
  const el=Math.max(0,dt),speed=Math.max(0,actualSpeed);
  const grace=speed>.03?.12:Math.max(0,previous.grace-el);
  if(grace===0)return {grace:0,speed:0};
  const k=-Math.expm1(-12*el);
  return {grace,speed:previous.speed>0?previous.speed+(speed-previous.speed)*k:speed};
}
