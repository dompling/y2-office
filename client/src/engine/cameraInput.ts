/** Initial owner view is rear third-person; only valid explicit current
 * preferences (or a retained God view from an old save) override it.
 * Read-only visitors retain the existing God-view boundary. */
export function initialCameraMode(canControl:boolean,transition:unknown,savedMode:unknown,savedVersion:unknown):"fps"|"boss"|"god"{
  if(!canControl)return "god";
  const valid=(mode:unknown):mode is "fps"|"boss"|"god"=>mode==="fps"||mode==="boss"||mode==="god";
  if(valid(transition))return transition;
  if(typeof savedVersion==="number"&&Number.isFinite(savedVersion)&&savedVersion>=2&&valid(savedMode))return savedMode;
  return savedMode==="god"?"god":"boss";
}
/** Camera-relative motion using the displayed heading, not a future target. */
export function relativeMotion(yaw:number,right:number,forward:number) {
  const d=Math.max(1,Math.hypot(right,forward));
  return {x:(Math.sin(yaw)*forward-Math.cos(yaw)*right)/d,z:(Math.cos(yaw)*forward+Math.sin(yaw)*right)/d};
}
/** Fixed, centered rear-follow rig. Actor pose supplies the heading;
 * only explicit user zoom changes the requested rig length. */
export const THIRD_PERSON={pitch:.34,distance:4.15,shoulder:0,lookHeight:.93,fov:65} as const;
/** Latch the visible orientation for a continuous movement input. A
 * camera which follows the actor must never feed its newest rotating
 * yaw back into the same held stick/key direction. */
export function thirdPersonMovementYaw(previous:number|null,active:boolean,visibleYaw:number) {
  return active ? previous??visibleYaw : null;
}
/** Movement locks the current visible camera bearing, not the avatar's
 * changing path heading. When movement ends, ease along the shortest
 * angle toward the back; a new movement interrupts this recovery. */
/** A short grace window treats successive accepted destination clicks
 * as one travel interaction, not repeated stop/turn/start sequences. */
export function rearTravelHold(previous:number,moving:boolean,dt:number){
  return moving?.20:Math.max(0,previous-(Number.isFinite(dt)?Math.max(0,dt):0));
}
export function rearFollowYaw(current:number,heading:number,moving:boolean,dt:number){
  if(!Number.isFinite(current))return Number.isFinite(heading)?heading:0;
  if(moving||!Number.isFinite(heading))return current;
  const delta=Math.atan2(Math.sin(heading-current),Math.cos(heading-current));
  if(Math.abs(delta)<.008)return current+delta;
  const elapsed=Number.isFinite(dt)?Math.max(0,Math.min(.2,dt)):0;
  const step=Math.min(Math.abs(delta)*(-Math.expm1(-3.8*elapsed)),1.65*elapsed);
  return current+Math.sign(delta)*step;
}
export const CAMERA_ZOOM={third:{min:1.55,max:8},fps:{min:.82,max:1.75},god:{min:6,max:110}} as const;
type ZoomLimits={min:number;max:number};
/** Stored values may be missing or corrupt. Never send NaN or an
 * unbounded user value into a view matrix. */
export function zoomLimit(value:unknown,limits:ZoomLimits,fallback:number){
  const n=typeof value==="number"&&Number.isFinite(value)?value:fallback;
  return Math.max(limits.min,Math.min(limits.max,n));
}
/** Multiplicative adjustment is symmetric for wheel, pinch and keys.
 * The target is clamped on each input so reversing at a stop has no
 * accumulated hidden zoom debt. */
export function scaleZoom(current:number,factor:number,limits:ZoomLimits,inverse=false){
  if(!(factor>0)||!Number.isFinite(factor))return current;
  const next=Math.log(current)+Math.log(factor)*(inverse?-1:1);
  return next<=Math.log(limits.min)?limits.min:next>=Math.log(limits.max)?limits.max:Math.exp(next);
}
export function wheelZoom(delta:number,mode:number,pagePixels:number){
  const px=delta*(mode===1?16:mode===2?Math.max(1,pagePixels):1);
  if(!Number.isFinite(px))return 1;
  return Math.exp(Math.max(-1.2,Math.min(1.2,-px*.0012)));
}
/** Requested zoom is smoothed on the displayed-frame clock. Geometry
 * clearance is applied separately and can contract immediately. */
export function smoothZoom(current:number,target:number,dt:number){
  const next=current+(target-current)*(-Math.expm1(-12*Math.max(0,dt)));
  return Math.abs(next-target)<.001?target:next;
}
/** Classify a two-finger move once past the motion slop. The distance
 * threshold is compared with midpoint travel so a symmetric pinch
 * cannot turn the camera and a parallel God-view drag can still orbit. */
export function classifyGesture(spread:number,translation:number):"zoom"|"orbit"|null{
  if(spread>=6&&spread>=translation*1.25)return "zoom";
  if(translation>=6)return "orbit";
  return null;
}
export function thirdPersonBasis(yaw:number) {
  const ce=Math.cos(THIRD_PERSON.pitch);
  return {back:[-Math.sin(yaw)*ce,Math.sin(THIRD_PERSON.pitch),-Math.cos(yaw)*ce] as const,
    right:[-Math.cos(yaw),0,Math.sin(yaw)] as const};
}
/** Keep the center and projection fixed at every clearance. A wall
 * can shorten the actual distance, but must never change the FOV. */
export function thirdPersonProjection(_distance:number,_aspect:number) {
  return {fov:THIRD_PERSON.fov,shoulder:THIRD_PERSON.shoulder};
}
/** Only a collision-limited close rig fades its own avatar. Manual
 * distance/FOV/pitch stay unchanged; restore before the 1.55m user min. */
export function rearAvatarOpacity(actual:number,requested:number) {
  if(!Number.isFinite(actual)||!Number.isFinite(requested)||actual>=1.35||actual>=requested-.05)return 1;
  const t=Math.max(0,Math.min(1,(actual-.78)/.57));
  return .16+.84*t*t*(3-2*t);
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
