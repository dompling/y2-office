/** Persist a camera independently from the selected character. Old FPS
 * saves never silently restore a follow rig; the former mode is now a
 * manual low-angle preset. Explicit per-map preferences win on reopen. */
export function initialCameraMode(canControl:boolean,transition:unknown,savedMode:unknown,savedVersion:unknown):"fps"|"boss"|"god"{
  if(!canControl)return "god";
  if(typeof savedVersion==="number"&&Number.isFinite(savedVersion)&&savedVersion>=4&&
    (savedMode==="fps"||savedMode==="boss"||savedMode==="god")) return savedMode;
  if(savedMode==="god")return "god";
  // A map without a saved camera has its own one-time initial viewpoint.
  void transition;
  return "boss";
}
/** Camera-relative motion using the displayed heading, not a future target. */
export function relativeMotion(yaw:number,right:number,forward:number) {
  const d=Math.max(1,Math.hypot(right,forward));
  return {x:(Math.sin(yaw)*forward-Math.cos(yaw)*right)/d,z:(Math.cos(yaw)*forward+Math.sin(yaw)*right)/d};
}
/** Fixed, centered rear-follow rig. Actor pose supplies the heading;
 * only explicit user zoom changes the requested rig length. */
export const THIRD_PERSON={pitch:.45,distance:5.2,shoulder:0,lookHeight:.90,fov:72} as const;
/** Vertical FOV for the independent manual view. Portrait needs more
 * horizontal scene coverage; the aspect transition changes projection
 * only, never camera world coordinates or the owner's zoom. */
export function manualViewFov(aspect:number){
  const t=Math.max(0,Math.min(1,(1.2-Math.max(.1,aspect))/.65));
  return THIRD_PERSON.fov+8*t;
}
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
export const CAMERA_ZOOM={third:{min:.95,max:36},fps:{min:.82,max:1.75},god:{min:6,max:110}} as const;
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
// God pitch is periodic; neither pole nor the seam is a stop.
export const GOD_ELEVATION={min:-Math.PI,max:Math.PI} as const;
export function godElevation(value:number) {
  return Number.isFinite(value)?value>=-Math.PI&&value<Math.PI?value:((value+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI:.56;
}
/** Continuous orbit frame: unlike a fixed world-up lookAt this remains
 * orthogonal even exactly at both poles and on the inverted hemisphere. */
export function godCameraBasis(yaw:number,elevation:number){
  const sy=Math.sin(yaw),cy=Math.cos(yaw),se=Math.sin(elevation),ce=Math.cos(elevation);
  return {right:[-cy,0,sy] as const,up:[sy*se,ce,cy*se] as const,back:[-sy*ce,se,-cy*ce] as const};
}
/** Preserve the personal camera's existing controls; God direct drags
 * rotate, while modified or parallel two-finger drags pan. */
export function cameraDragMode(mode:ManualCameraMode,modified:boolean,following:boolean,twoFingers=false):"orbit"|"pan"{
  if(mode==="god")return modified||twoFingers?"pan":"orbit";
  return modified||following||twoFingers?"orbit":"pan";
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

/** Manual world-space camera; yaw describes the horizontal viewing direction
 * in the same convention as character input. No field references an actor. */
export type CameraPoint=readonly [number,number,number];
export type ManualCameraPose={
  target:CameraPoint;yaw:number;elevation:number;distance:number;zoomDistance:number;
};
export type SavedManualCamera=ManualCameraPose&{position:CameraPoint};
export type CameraBounds={x0:number;x1:number;y0:number;y1:number;z0:number;z1:number};
export type ManualCameraMode="fps"|"boss"|"god";
export function cameraElevation(value:number,mode:ManualCameraMode){
  return mode==="god"?godElevation(value):Math.max(.045,Math.min(1.17,value));
}
/** The personal camera's requested far range is stable for a map,
 * independent of the actor or viewport. The actual collision-limited
 * distance is separate. Whole-building/distant cutaway uses explicit God. */
export function cameraZoomLimits(mode:ManualCameraMode,bounds?:Pick<CameraBounds,"x0"|"x1"|"z0"|"z1">):ZoomLimits {
  if(mode==="god")return CAMERA_ZOOM.god;
  const span=bounds?Math.hypot(bounds.x1-bounds.x0,bounds.z1-bounds.z0):0;
  return {min:CAMERA_ZOOM.third.min,max:Math.max(CAMERA_ZOOM.third.max,Math.min(110,Math.ceil(span*2.6)))};
}
export function cameraDirection(yaw:number,elevation:number):CameraPoint{
  const c=Math.cos(elevation);
  return [-Math.sin(yaw)*c,Math.sin(elevation),-Math.cos(yaw)*c];
}
export function cameraPosition(pose:ManualCameraPose):CameraPoint{
  const direction=cameraDirection(pose.yaw,pose.elevation);
  return [pose.target[0]+direction[0]*pose.distance,pose.target[1]+direction[1]*pose.distance,
    pose.target[2]+direction[2]*pose.distance];
}
/** Clip the camera ray to the exact padded indoor volume, including the
 * final fraction of a collision sampling step. Never change the target,
 * yaw or owner's requested zoom when a wall shortens this placement. */
export function indoorCameraLimit(pose:ManualCameraPose,bounds:CameraBounds){
  const d=cameraDirection(pose.yaw,pose.elevation);
  const edges:[[number,number],[number,number],[number,number]]=[
    [bounds.x0+.121,bounds.x1-.121],[bounds.y0+.121,bounds.y1-.041],[bounds.z0+.121,bounds.z1-.121]];
  let limit=pose.distance;
  for(let i=0;i<3;i++){
    const direction=d[i]!,origin=pose.target[i]!,edge=edges[i]!;
    if(direction>1e-9)limit=Math.min(limit,(edge[1]-origin)/direction);
    else if(direction< -1e-9)limit=Math.min(limit,(edge[0]-origin)/direction);
  }
  return Math.max(0,limit);
}
export function savedManualCamera(pose:ManualCameraPose):SavedManualCamera{
  return {...pose,target:[...pose.target],position:cameraPosition(pose)};
}
export function restoreManualCamera(value:unknown,mode:ManualCameraMode,bounds:CameraBounds):ManualCameraPose|null {
  if(!value||typeof value!=="object")return null;
  const p=value as Partial<SavedManualCamera>;
  const point=(v:unknown):v is CameraPoint=>Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==="number"&&Number.isFinite(x));
  if(!point(p.target)||!point(p.position)||typeof p.yaw!=="number"||!Number.isFinite(p.yaw)||
    typeof p.elevation!=="number"||!Number.isFinite(p.elevation)||typeof p.distance!=="number"||!Number.isFinite(p.distance)||
    typeof p.zoomDistance!=="number"||!Number.isFinite(p.zoomDistance))return null;
  const [x,y,z]=p.target;
  const limit=cameraZoomLimits(mode,bounds);
  if(x<bounds.x0||x>bounds.x1||y<bounds.y0||y>bounds.y1||z<bounds.z0||z>bounds.z1||
      p.elevation!==cameraElevation(p.elevation,mode)||p.distance<.14||p.distance>limit.max||
      p.zoomDistance<limit.min||p.zoomDistance>limit.max)return null;
  const pose={target:[x,y,z] as CameraPoint,yaw:p.yaw,elevation:p.elevation,distance:p.distance,zoomDistance:p.zoomDistance};
  const expected=cameraPosition(pose);
  return Math.hypot(...expected.map((v,i)=>v-p.position![i]!))<=.001?pose:null;
}
/** Pointer motion translates the entire camera rig, not any character. */
export function panManualCamera(p:ManualCameraPose,dx:number,dy:number,height:number,fov:number,bounds:CameraBounds,mode:ManualCameraMode="boss"):ManualCameraPose {
  const meters=2*Math.tan(fov*Math.PI/360)*p.distance/Math.max(1,height);
  const sine=Math.sin(p.elevation);
  // At the horizon the vertical screen axis is perpendicular to the ground.
  // Smoothly project onto the ground instead of flipping across an epsilon.
  const sy=mode==="god"?meters*sine/Math.max(.42,Math.abs(sine))**2:meters/Math.max(.42,sine);
  const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
  const [x,y,z]=p.target;
  const rightX=-Math.cos(p.yaw),rightZ=Math.sin(p.yaw),forwardX=Math.sin(p.yaw),forwardZ=Math.cos(p.yaw);
  return {...p,target:[clamp(x-rightX*dx*meters-forwardX*dy*sy,bounds.x0,bounds.x1),y,
      clamp(z-rightZ*dx*meters-forwardZ*dy*sy,bounds.z0,bounds.z1)]};
}
export function orbitManualCamera(p:ManualCameraPose,dx:number,dy:number,mode:ManualCameraMode):ManualCameraPose{
  // On the inverted hemisphere a horizontal orbit moves the camera's
  // ground position oppositely. Keep the horizontal drag direction visual.
  const yaw=p.yaw-dx*.0052*(mode==="god"&&Math.cos(p.elevation)<0?-1:1);
  return {...p,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),elevation:cameraElevation(p.elevation+dy*.0038,mode)};
}
export function zoomManualCamera(p:ManualCameraPose,factor:number,mode:ManualCameraMode,bounds?:Pick<CameraBounds,"x0"|"x1"|"z0"|"z1">):ManualCameraPose{
  const limits=cameraZoomLimits(mode,bounds);
  // Explicit placement may be safety-limited closer than the normal
  // user zoom minimum. Start from the rendered distance, no hidden debt.
  let distance=scaleZoom(Math.max(.14,p.distance),factor,limits,true);
  if(p.distance<limits.min&&factor>1)distance=p.distance;
  return {...p,distance,zoomDistance:zoomLimit(distance,limits,limits.min)};
}

/** Reset-view candidates when the default rear preset is blocked by a
 * wall or furniture (owner screenshot 2026-12-27: character near a wall
 * only got a "reset blocked" toast). Ordered least-disruptive first:
 * same heading closer/higher, then swing around the character. The
 * caller picks the first candidate its collision check accepts, so
 * reset finds a usable view instead of refusing. */
export function resetCameraCandidates(heading:number):{yaw:number;elevation:number;distance:number}[] {
  const out:{yaw:number;elevation:number;distance:number}[]=[];
  const offsets=[0,30,-30,60,-60,90,-90,120,-120,150,-150,180];
  for(const deg of offsets){
    const yaw=heading+deg*Math.PI/180;
    if(deg===0){
      out.push({yaw,elevation:THIRD_PERSON.pitch,distance:THIRD_PERSON.distance});
      out.push({yaw,elevation:.72,distance:3.4});
      out.push({yaw,elevation:.95,distance:2.2});
    }else{
      out.push({yaw,elevation:THIRD_PERSON.pitch,distance:THIRD_PERSON.distance});
      out.push({yaw,elevation:.72,distance:3.0});
    }
  }
  return out;
}
