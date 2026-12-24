/** Camera-relative motion using the displayed heading, not a future target. */
export function relativeMotion(yaw:number,right:number,forward:number) {
  const d=Math.max(1,Math.hypot(right,forward));
  return {x:(Math.sin(yaw)*forward-Math.cos(yaw)*right)/d,z:(Math.cos(yaw)*forward+Math.sin(yaw)*right)/d};
}
/** Third-person shoulder rig: only explicit horizontal input rotates the
 * camera. Neither movement direction nor pitch/zoom gestures steer it. */
export const THIRD_PERSON={pitch:.34,distance:4.15,shoulder:.38,lookHeight:.93,fov:65,maxNearFov:98} as const;
export function thirdPersonBasis(yaw:number) {
  const ce=Math.cos(THIRD_PERSON.pitch);
  return {back:[-Math.sin(yaw)*ce,Math.sin(THIRD_PERSON.pitch),-Math.cos(yaw)*ce] as const,
    right:[-Math.cos(yaw),0,Math.sin(yaw)] as const};
}
/** When clearance collapses, recenter the shoulder and widen the
 * vertical FOV only enough to keep the nearby chibi readable. The
 * pitch and intended distance never change; open-space rig is unchanged. */
export function thirdPersonProjection(distance:number,aspect:number) {
  const d=Math.max(.14,distance);
  const fov=Math.min(THIRD_PERSON.maxNearFov,Math.max(THIRD_PERSON.fov,2*Math.atan(.76/d)*180/Math.PI));
  const shoulder=THIRD_PERSON.shoulder*Math.max(0,Math.min(1,(d-.42)/1.58));
  return {fov,shoulder:Math.min(shoulder,d*Math.tan(fov*Math.PI/360)*Math.max(.1,aspect)*.33)};
}
export const GOD_ELEVATION={min:.48,max:1.17} as const;
export function godElevation(value:number) {
  return Math.min(GOD_ELEVATION.max,Math.max(GOD_ELEVATION.min,value));
}
/** Fit a world-space box, including height, to both perspective axes.
 * Coordinates are in metres; positive back values shorten corner depth. */
export function godFitDistance(
  bounds:{x0:number;x1:number;y0:number;y1:number;z0:number;z1:number},
  target:readonly [number,number,number],yaw:number,elevation:number,fov:number,aspect:number,margin=1.10
) {
  const ce=Math.cos(elevation),se=Math.sin(elevation),sy=Math.sin(yaw),cy=Math.cos(yaw);
  const tanY=Math.tan(fov*Math.PI/360),tanX=tanY*Math.max(.1,aspect);
  let distance=0;
  for(const x of [bounds.x0,bounds.x1])for(const y of [bounds.y0,bounds.y1])for(const z of [bounds.z0,bounds.z1]){
    const dx=x-target[0],dy=y-target[1],dz=z-target[2];
    const back=dx*sy*ce+dy*se+dz*cy*ce;
    const right=dx*cy-dz*sy,up=-dx*sy*se+dy*ce-dz*cy*se;
    distance=Math.max(distance,back+margin*Math.max(Math.abs(right)/tanX,Math.abs(up)/tanY));
  }
  return Math.max(6,distance);
}
/** Contract a blocked orbit immediately; smooth expansion only. */
export function collisionDistance(current:number,safe:number,dt:number) {
  return Math.min(safe,current+(safe-current)*(1-Math.exp(-3.5*Math.max(0,dt))));
}
/** A click needs an unmodified primary input and limited total displacement,
 * including the release coordinates, not merely a short press. */
export function isTap(button:number,modified:boolean,moved:boolean,distance:number,elapsed:number) {
  return button===0&&!modified&&!moved&&distance<=6&&elapsed>=0&&elapsed<600;
}
export function viewFov(aspect:number,mode:string,zoom:number) {
  const base=aspect<.7?72:aspect<1?66:60;
  return mode==="fps"?Math.min(85,Math.max(35,base/zoom)):mode==="boss"?THIRD_PERSON.fov:base;
}

/** Closest forward/backward corridor angle. Retain the requested yaw in
 * the controller; only constrain the rendered third-person yaw on the
 * actual staircase, returning to free yaw on either landing. */
export function stairCameraYaw(yaw:number,maxSideYaw:number){
  const axis=Math.cos(yaw)>=0?0:Math.PI;
  const delta=Math.atan2(Math.sin(yaw-axis),Math.cos(yaw-axis));
  return axis+Math.max(-maxSideYaw,Math.min(maxSideYaw,delta));
}
