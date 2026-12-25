import type {MapStair} from "../maps/types";
export type WorldPoint={x:number;y:number;z:number};
export const STAIR_SIDE_MARGIN=.52;
export function stairLane(stair:MapStair,x:number){
  const r=stair.railClearance??.52;
  return x>=stair.x0+r&&x<=stair.x1-r;
}
export function stairEnvelope(stair:MapStair,x:number,z:number,pad=STAIR_SIDE_MARGIN){
  return x>stair.x0-pad&&x<stair.x1+pad&&z>stair.zTop-pad&&z<stair.zBottom+pad;
}
/** Do not use a smooth line below the physical treads. The profile comes
 * from the original GLB staircase mesh and is map-specific. */
export function stairHeight(stair:MapStair,height:number,z:number){
  const k=Math.max(0,Math.min(1,(stair.zBottom-z)/(stair.zBottom-stair.zTop)));
  const count=stair.treads;
  if(!count)return k*height;
  return Math.max(0,Math.ceil(k*count-1e-7))*height/count;
}
/** Continuous camera incline; the authoritative tread height stays
 * discrete. The camera pivot follows distance along the stairs, not the
 * 19cm changes in the collision support height. */
export function stairCameraHeight(stair:MapStair,height:number,z:number){
  return height*Math.max(0,Math.min(1,(stair.zBottom-z)/(stair.zBottom-stair.zTop)));
}
/** Visual-only step-up anticipation. Before crossing a riser the body's
 * display pose rises over the last half tread, always at/above the
 * actual collision support. Walking backwards reverses the same curve.
 * A stopped character still uses its real tread, not this offset. */
export function stairWalkingHeight(stair:MapStair,height:number,z:number){
  const count=stair.treads;
  if(!count)return stairHeight(stair,height,z);
  const width=(stair.zBottom-stair.zTop)/count;
  const k=(stair.zBottom-z)/width;
  const i=Math.max(0,Math.min(count,Math.ceil(k-1e-7)));
  if(i===count)return height;
  const t=Math.max(0,Math.min(1,(k-i+.5)*2));
  return Math.min(height,(i+t*t*(3-2*t))*height/count);
}
/** Standing/clicked locations on an actual tread use its centre, so the
 * chibi's approximately .21m shoes do not straddle a higher riser. */
export function stairTreadCenter(stair:MapStair,z:number){
  if(!stair.treads||z<=stair.zTop||z>=stair.zBottom)return z;
  const width=(stair.zBottom-stair.zTop)/stair.treads;
  const i=Math.max(1,Math.min(stair.treads,Math.ceil((stair.zBottom-z)/width-1e-7)));
  return stair.zBottom-(i-.5)*width;
}
export function stairBodyHeading(yaw:number){return Math.cos(yaw)>=0?0:Math.PI;}
/** On an authored narrow tread, use the direction of the accepted
 * longitudinal movement, not an eased yaw repeatedly snapped to the old
 * axis (which can never cross 90 degrees during a reversal). Idle or
 * purely lateral adjustments keep their existing axis constraint. */
export function stairTravelHeading(stair:MapStair|undefined,height:number,position:WorldPoint,dz:number):number|undefined{
  if(!stair||!Number.isFinite(dz)||Math.abs(dz)<1e-6||
     !stairLane(stair,position.x)||!stairInterior(stair,position.z)||
     Math.abs(position.y-stairHeight(stair,height,position.z))>=.25)return undefined;
  return dz>0?0:Math.PI;
}
export function stairInterior(stair:MapStair,z:number){
  return z>stair.zTop+1e-5&&z<stair.zBottom-1e-5;
}
export function stairBlockedOnFloor(stair:MapStair,floor:number,x:number,z:number){
  if(!stairEnvelope(stair,x,z))return false;
  return !stairLane(stair,x)||!(floor===0&&z>=stair.zBottom||floor===1&&z<=stair.zTop);
}
/** Every substep starts at a known world height. No floor-switching via the
 * side, no clamping/transplanting to a stair from a distant route point. */
export function nextWalkSurface(stair:MapStair|undefined,height:number,floors:number,from:WorldPoint,x:number,z:number,free:(floor:number,x:number,z:number)=>boolean):number|null{
  if(![from.x,from.y,from.z,x,z].every(Number.isFinite))return null;
  if(stair&&stairEnvelope(stair,x,z)){
    if(!stairLane(stair,x))return null;
    if(stairInterior(stair,z)){
      // Both endpoints must be in the lane before any non-floor step.
      if(!stairLane(stair,from.x))return null;
      const y=stairHeight(stair,height,z);
      const maxStep=Math.max(.12,(stair.treads?height/stair.treads:.12)+.06);
      return Math.abs(y-from.y)<=maxStep?y:null;
    }
    const floor=z>=stair.zBottom?0:1;
    return Math.abs(from.y-floor*height)<=.25&&free(floor,x,z)?floor*height:null;
  }
  // A character on a tread may only leave by the actual matching landing.
  const floor=Math.max(0,Math.min(floors-1,Math.round(from.y/height)));
  if(Math.abs(from.y-floor*height)>.035)return null;
  if(stair&&stairInterior(stair,from.z)&&stairLane(stair,from.x))return null;
  return free(floor,x,z)?floor*height:null;
}
