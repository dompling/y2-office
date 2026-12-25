import {stairHeight,stairInterior,stairLane,stairTreadCenter,type WorldPoint} from "./navigationSurface";
import type {MapStair} from "../maps/types";

type Horizontal={x:number;z:number};
/** Direction for taps without a finite physical target (e.g. sky). A plane
 * intersection is accepted only in front of the view; otherwise the view's
 * horizontal direction is used. Every candidate is subsequently collision tested. */
export function projectedGroundIntent(origin:WorldPoint,direction:WorldPoint,start:WorldPoint,maxDistance:number):Horizontal|null{
  if(![origin.x,origin.y,origin.z,direction.x,direction.y,direction.z,start.x,start.y,start.z,maxDistance].every(Number.isFinite)||maxDistance<=0)return null;
  const h=Math.hypot(direction.x,direction.z);
  if(h<1e-6)return null;
  const t=(start.y-origin.y)/direction.y;
  if(direction.y<-.005&&Number.isFinite(t)&&t>0){
    const x=origin.x+direction.x*t,z=origin.z+direction.z*t;
    const dx=x-start.x,dz=z-start.z,d=Math.hypot(dx,dz);
    if(d<1e-6)return null;
    const k=Math.min(1,maxDistance/d);
    return {x:start.x+dx*k,z:start.z+dz*k};
  }
  return {x:start.x+direction.x/h*maxDistance,z:start.z+direction.z/h*maxDistance};
}
/** First collision terminates the scan. Never skip blocked intervals or
 * choose a nearby point on the far side of a wall. No movement for a tap
 * too close to the current anchor. */
export function furthestDirectionalGround(start:WorldPoint,intent:Horizontal,maxDistance:number,next:(from:WorldPoint,x:number,z:number)=>number|null):WorldPoint|null{
  if(![start.x,start.y,start.z,intent.x,intent.z,maxDistance].every(Number.isFinite)||maxDistance<=0)return null;
  const dx=intent.x-start.x,dz=intent.z-start.z,d=Math.hypot(dx,dz);
  if(d<.08)return null;
  const len=Math.min(d,maxDistance,60);let point={...start};
  for(let t=0;t<len-1e-7;){
    t=Math.min(len,t+.05);
    const x=start.x+dx/d*t,z=start.z+dz/d*t,y=next(point,x,z);
    if(y===null||!Number.isFinite(y))break;
    point={x,y,z};
  }
  return Math.hypot(point.x-start.x,point.z-start.z)>=.08?point:null;
}
/** A real stair mesh may include a vertical front riser, in addition to the
 * upward-facing tread. Only authored tread/nosing geometry gets this
 * exception; generic wall/rail/slab geometry must never turn into stairs. */
export function stairClickTarget(stair:MapStair,height:number,point:WorldPoint,normal:WorldPoint,authoredTread:boolean):WorldPoint|null{
  if(![point.x,point.y,point.z,normal.y,normal.z].every(Number.isFinite))return null;
  const horizontal=normal.y>=.65;
  const riser=authoredTread&&Math.abs(normal.y)<.25&&normal.z>=.65;
  if(!horizontal&&!riser)return null;
  if(!stairInterior(stair,point.z)&&!(riser&&point.z>=stair.zTop-.03&&point.z<=stair.zBottom+.03))return null;
  if(authoredTread){
    if(point.x<stair.x0+.025||point.x>stair.x1-.025)return null;
  }else if(!stairLane(stair,point.x))return null;
  const rise=height/(stair.treads??20);
  const z=stairTreadCenter(stair,riser?point.z-.025:point.z);
  const y=stairHeight(stair,height,z);
  if(horizontal&&Math.abs(point.y-y)>.10)return null;
  if(riser&&(point.y>y+.05||point.y<y-rise-.05))return null;
  return {x:stair.centerX,y,z};
}
