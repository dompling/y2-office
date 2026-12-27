import type {Point} from "../domain/blueprint";
import type {Flight} from "../editor/storeys";
import type {Person} from "./simulation";
import {route} from "../runtime/route";

const clearance=.4;
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Every movement segment, including the last fraction of a step, must
// stay outside the other resident's footprint.
export function clears(a:Point,b:Point,q:Point){
  const dx=b[0]-a[0],dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
  const x=a[0]+dx*t-q[0],z=a[1]+dz*t-q[1];
  return x*x+z*z>=clearance*clearance-1e-9;
}

function onFloor(other:Person,floor:number){
  return other.floor===floor&&other.status!=="楼梯"&&(!other.trip||other.trip.phase==="出门");
}

export function obstacles(p:Person,people:Person[],flight?:Flight){
  const points:Point[]=[];
  for(const q of people){
    if(q===p)continue;
    if(onFloor(q,p.floor))points.push(q.at);
    if(q.status==="楼梯"&&flight)points.push(p.floor?flight.high:flight.low);
  }
  return points;
}

export function canClimb(p:Person,people:Person[],flight:Flight){
  const exit=p.floor?flight.low:flight.high;
  return !people.some(q=>q!==p&&onFloor(q,1-p.floor)&&distance(q.at,exit)<clearance);
}

// Rejoin the original route nearby. Bound the local search so a crowded
// doorway doesn't cause a whole-floor replan on each animation frame.
function detour(p:Person,blocked:Point[],free:(x:number,z:number)=>boolean){
  const [x,z]=p.at;
  let i=0;
  while(i<p.path.length-1&&distance(p.at,p.path[i]!)<1.2)i++;
  const [a,b]=p.path[i]!,span=Math.hypot(a-x,b-z);
  const end:Point=span>1.5?[x+1.5*(a-x)/span,z+1.5*(b-z)/span]:[a,b];
  const clear=(u:number,v:number)=>Math.abs(x-u)<=1.8&&Math.abs(z-v)<=1.8&&
    free(u,v)&&blocked.every(q=>(u-q[0])**2+(v-q[1])**2>=.405**2);
  const path=route(p.at,end,(u,v)=>u===x&&v===z||clear(u,v));
  if(path){
    p.path=path.concat(p.path.slice(span>1.5?i:i+1));
    return true;
  }
  return false;
}

// A single-file doorway can leave no route around an oncoming actor.
// Step back toward a clear shoulder and let the other resident go first.
// Retrace the short sidestep before continuing the old, validated path.
function yieldSpace(p:Person,points:Point[],free:(x:number,z:number)=>boolean){
  const [x,z]=p.at;
  const other=points.reduce((a,b)=>distance(a,p.at)<distance(b,p.at)?a:b);
  const away=Math.atan2(z-other[1],x-other[0]);
  for(const angle of [1,-1,.55,-.55,0,1.5,-1.5]){
    const dx=Math.cos(away+angle),dz=Math.sin(away+angle);
    let length=0;
    for(let i=1;i<=20;i++){
      const at:Point=[x+i*.04*dx,z+i*.04*dz];
      if(!free(...at)||points.some(q=>!clears(p.at,at,q)))break;
      length=i*.04;
    }
    if(length<.32)continue;
    p.path.unshift([x+length*dx,z+length*dz],p.at);
    p.yielding=true;
    return;
  }
}

export function walk(p:Person,points:Point[],distanceLeft:number,now:number,free:(x:number,z:number)=>boolean){
  if(now<(p.pauseUntil??0))return;
  while(p.path.length&&distanceLeft>0){
    const dest=p.path[0]!,length=distance(p.at,dest);
    const end:Point=length<=distanceLeft?dest:[
      p.at[0]+(dest[0]-p.at[0])*distanceLeft/length,
      p.at[1]+(dest[1]-p.at[1])*distanceLeft/length
    ];
    if(points.some(q=>!clears(p.at,end,q))){
      p.waiting??=now;
      if(now-p.waiting>.24&&now>=(p.retryAt??0)){
        p.retryAt=now+.65+p.id*.045;
        if(detour(p,points,free))delete p.yielding;
        else if(now-p.waiting>.65+p.id*.06&&!p.yielding)yieldSpace(p,points,free);
      }
      return;
    }
    delete p.waiting;
    p.at=end;
    if(length<=distanceLeft){
      p.path.shift();
      if(p.yielding){
        delete p.yielding;p.pauseUntil=now+.75;return;
      }
    }
    distanceLeft-=length;
  }
}

// Return through the front door or the seat approach. Never jump across
// a wall to find space when the exact standing point is occupied.
export function standingSpot(origin:Point,points:Point[],free:(x:number,z:number)=>boolean):Point|undefined{
  const available=(at:Point)=>free(...at)&&points.every(q=>distance(at,q)>=clearance);
  if(available(origin))return origin;
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6,dx=Math.cos(angle)*.04,dz=Math.sin(angle)*.04;
    for(let k=1;k<=24;k++){
      const at:Point=[origin[0]+k*dx,origin[1]+k*dz];
      if(!free(...at))break;
      if(available(at))return at;
    }
  }
}
