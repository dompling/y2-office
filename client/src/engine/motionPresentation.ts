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
