/** Camera-relative motion using the *displayed* heading, not a future target. */
export function relativeMotion(yaw:number,right:number,forward:number) {
  const d=Math.max(1,Math.hypot(right,forward));
  return {x:(Math.sin(yaw)*forward-Math.cos(yaw)*right)/d,z:(Math.cos(yaw)*forward+Math.sin(yaw)*right)/d};
}
/** Follow behind only on straight forward third-person runs. Rotating toward
 * side/backward motion feeds back into the next frame and makes a held key
 * steer the camera in a circle. FPS should never turn itself while moving. */
export function shouldFollowRun(mode:string,running:boolean,right:number,forward:number,dragging:boolean) {
  return mode==="boss"&&running&&!dragging&&forward>0&&Math.abs(right)<.05;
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
  return mode==="fps"?Math.min(85,Math.max(35,base/zoom)):base;
}
