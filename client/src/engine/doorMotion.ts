/** Shared deterministic floor-door gate. Coordinate axis is the normal of
 * the doorway plane (axis:"z" => wall extends along X). Route planning still
 * owns path finding; this runtime gates the candidate step until physically
 * open. No raycasts or scene traversals. */
export type DoorPhase="closed"|"opening"|"held"|"open"|"closing";
export interface DoorSpec {
 id:string;center:{x:number;z:number};axis:"x"|"z";halfWidth:number;floor:number;
 openSeconds?:number;holdSeconds?:number;closeSeconds?:number;approachDistance?:number;clearance?:number;
 /** Optional hinged-leaf sweep from doorway plane, in the normal direction. */
 swingSide?:1|-1;sweepDepth?:number;bodyRadius?:number;
}
export interface DoorActor {id:number;x:number;z:number;floor:number;targetX?:number;targetZ?:number;}
export interface DoorSnapshot {
 phase:DoorPhase;progress:number;passable:boolean;gestureActors:readonly number[];
}
type Gate={spec:Required<DoorSpec>;phase:DoorPhase;progress:number;remaining:number;gesture:number|null;pending:Set<number>;firstStep:boolean;reopen:boolean};
const EPS=1e-6;
function inPlane(s:DoorSpec,x:number,z:number):[number,number]{
 return s.axis==="z"?[z-s.center.z,x-s.center.x]:[x-s.center.x,z-s.center.z];
}
function inDoor(s:Required<DoorSpec>,a:DoorActor,distance:number,extra=0){
 const [normal,tangent]=inPlane(s,a.x,a.z);
 return a.floor===s.floor&&Math.abs(normal)<=distance&&Math.abs(tangent)<=s.halfWidth+extra;
}
function crossing(s:DoorSpec,x:number,z:number,tx:number,tz:number,buffer=0){
 const [a,t]=inPlane(s,x,z),[b,u]=inPlane(s,tx,tz);
 // Evaluate the swept segment at the door plane. A very short step inside
 // the plane is handled by occupancy rather than division by nearly zero.
 if(Math.abs(b-a)<EPS)return false;
 if(a*b>0)return false;
 const k=-a/(b-a);
 return k>=0&&k<=1&&Math.abs(t+(u-t)*k)<=s.halfWidth+buffer;
}
function sweepUnsafe(s:Required<DoorSpec>,normal:number,tangent:number,radius=s.bodyRadius){
 const signed=normal*s.swingSide;
 return s.sweepDepth>0&&signed>=-radius-.03&&signed<=s.sweepDepth+radius+.03&&Math.abs(tangent)<=s.halfWidth+radius+.03;
}
function approachGuard(s:Required<DoorSpec>,normal:number,radius:number){
 return s.sweepDepth>0&&normal*s.swingSide>=0?Math.max(s.clearance,s.sweepDepth+radius+.03):Math.max(radius,s.clearance);
}
function approaching(s:Required<DoorSpec>,a:DoorActor,tx:number,tz:number){
 if(!inDoor(s,a,s.approachDistance,.32))return false;
 return crossing(s,a.x,a.z,tx,tz,.20);
}
export class DoorController {
 private gates=new Map<string,Gate>();
 constructor(specs:readonly DoorSpec[]){
  for(const raw of specs){
   if(!raw.id||this.gates.has(raw.id)||!Number.isFinite(raw.center.x)||!Number.isFinite(raw.center.z)||!Number.isInteger(raw.floor)||
     !Number.isFinite(raw.halfWidth)||raw.halfWidth<=0||!(raw.axis==="x"||raw.axis==="z"))throw Error("invalid door spec");
   const spec={...raw,center:{...raw.center},openSeconds:raw.openSeconds??.85,holdSeconds:raw.holdSeconds??1.2,closeSeconds:raw.closeSeconds??.65,approachDistance:raw.approachDistance??.68,clearance:raw.clearance??.44,swingSide:raw.swingSide??1,sweepDepth:raw.sweepDepth??0,bodyRadius:raw.bodyRadius??.24};
   if([spec.openSeconds,spec.closeSeconds,spec.approachDistance,spec.clearance].some(v=>!Number.isFinite(v)||v<=0)||
    !Number.isFinite(spec.holdSeconds)||spec.holdSeconds<0||spec.clearance>=spec.approachDistance||
    !Number.isFinite(spec.sweepDepth)||spec.sweepDepth<0||!Number.isFinite(spec.bodyRadius)||spec.bodyRadius<=0||
    (spec.swingSide!==1&&spec.swingSide!==-1)||(spec.sweepDepth>0&&(spec.approachDistance<=spec.sweepDepth+spec.bodyRadius+.03||spec.clearance<=spec.bodyRadius+.03)))throw Error("invalid door timing/clearance");
   this.gates.set(spec.id,{spec,phase:"closed",progress:0,remaining:0,gesture:null,pending:new Set(),firstStep:true,reopen:false});
  }
 }
 get(id:string):DoorSnapshot{
  const g=this.gates.get(id);if(!g)throw Error("unknown door "+id);
  return {phase:g.phase,progress:g.progress,passable:g.progress>=1-EPS&&(g.phase==="open"||g.phase==="held"),gestureActors:g.gesture===null?[]:[g.gesture]};
 }
 /** Register route intent and protect the threshold. Call only for an
  * attempted locomotion step, not idle/standing actions. Does not alter
  * the actor. A restored actor inside an aperture can leave on either
  * side after the safety gate opens, never through a closed center plane. */
 blocksMove(a:Pick<DoorActor,"id"|"x"|"z"|"floor">,nextX:number,nextZ:number,radius=.24):boolean{
  let blocked=false;
  for(const g of this.gates.values()){
   const s=g.spec;if(a.floor!==s.floor)continue;
   const [n,t]=inPlane(s,a.x,a.z),[nn,nt]=inPlane(s,nextX,nextZ);
   if(![n,t,nn,nt,radius].every(Number.isFinite)||radius<0)continue;
   const r=s.sweepDepth>0?Math.max(radius,s.bodyRadius):radius;
   const movingToward=Math.abs(nn)<Math.abs(n)-EPS||n*nn<0;
      if(g.progress>=1-EPS&&(g.phase==="held"||g.phase==="open"))continue;
   // Body clearance stops at either side. Restored inside the guard may
   // walk *away* from the center, but cannot cross it before open.
   const bound=approachGuard(s,n,r);
   const guard=Math.abs(nn)<bound&&movingToward&&Math.abs(nt)<=s.halfWidth+r;
   // The rectangle encloses a swinging leaf's entire arc, not just the
   // plane. Block a new sideways entry as well. An already unsafe actor
   // can retreat; step() freezes the leaf while they are inside the arc.
   const unsafeBefore=sweepUnsafe(s,n,t,r),unsafeNext=sweepUnsafe(s,nn,nt,r);
   const crossingCenter=Math.abs(n)>EPS&&crossing(s,a.x,a.z,nextX,nextZ,r);
   // Manual movement requests only at the actual guard, so the arm
   // gesture plays after the actor reaches its safe waiting point.
   if((!unsafeBefore&&unsafeNext)||guard||crossingCenter){g.pending.add(a.id);blocked=true;}
  }
  return blocked;
 }
 /** Update once per fixed simulation step, using actors' actual positions
  * and next route destinations. Occupancy always wins over a close timer.
  * Simultaneous approach picks one opener deterministically; no per-actor
  * ownership or new collision that could jam a narrow doorway. */
 step(dt:number,actors:readonly DoorActor[]){
  if(!Number.isFinite(dt)||dt<0||dt>5)throw Error("invalid door dt");
  for(const g of this.gates.values()){
   const s=g.spec;
   const near=actors.filter(a=>inDoor(s,a,s.approachDistance+.30,.24));
   const unsafe=s.sweepDepth>0&&actors.some(a=>a.floor===s.floor&&sweepUnsafe(s,...inPlane(s,a.x,a.z)));
   const occupied=near.some(a=>inDoor(s,a,s.sweepDepth>0?s.bodyRadius+.03:s.clearance+.12,.24));
   // On first mount only, an actor restored INSIDE the actual swing arc
   // needs a safe initial leaf pose. This occurs before visible movement;
   // later occupancy never teleports the leaf through a body.
   if(g.firstStep){
    g.firstStep=false;
    if(unsafe){g.progress=1;g.phase="held";g.remaining=s.holdSeconds;g.gesture=null;}
   }
   const approachingActors=near.filter(a=>g.pending.has(a.id)||(a.targetX!==undefined&&a.targetZ!==undefined&&approaching(s,a,a.targetX,a.targetZ)));
   g.pending.clear();
   approachingActors.sort((a,b)=>Math.abs(inPlane(s,a.x,a.z)[0])-Math.abs(inPlane(s,b.x,b.z)[0])||a.id-b.id);
   const want=occupied||unsafe||approachingActors.length>0||g.reopen;
   // Existing overlap during partial movement: freeze at the current
   // angle; far-side retreat is allowed by blocksMove. Remember an
   // attempted reopen until the arc is clear rather than clipping through.
   if(unsafe&&g.progress<1-EPS){
    g.reopen=true;g.gesture=null;continue;
   }
   if(want){
    if(g.phase==="closed"||g.phase==="closing"){
     g.phase="opening";g.gesture=approachingActors[0]?.id??null;
    }
    if(g.phase==="opening"){
     if(g.gesture!==null&&!near.some(a=>a.id===g.gesture))g.gesture=approachingActors[0]?.id??null;
     g.progress=Math.min(1,g.progress+dt/s.openSeconds);
     if(g.progress>=1-EPS){g.progress=1;g.phase="held";g.gesture=null;g.reopen=false;}
    }else{g.phase="held";g.progress=1;g.gesture=null;g.reopen=false;}
    g.remaining=s.holdSeconds;continue;
   }
   let elapsed=dt;
   if(g.phase==="opening"){
    const need=(1-g.progress)*s.openSeconds;
    if(elapsed<need){g.progress+=elapsed/s.openSeconds;continue;}
    elapsed-=need;g.progress=1;g.phase="open";g.remaining=s.holdSeconds;g.gesture=null;
   }
   if(g.phase==="held"){g.phase="open";g.remaining=s.holdSeconds;g.gesture=null;}
   if(g.phase==="open"){
    if(elapsed<g.remaining){g.remaining-=elapsed;continue;}
    elapsed-=g.remaining;g.remaining=0;g.phase="closing";
   }
   if(g.phase==="closing"){
    g.progress=Math.max(0,g.progress-elapsed/s.closeSeconds);
    if(g.progress<=EPS){g.progress=0;g.phase="closed";g.gesture=null;}
   }
  }
 }
}
