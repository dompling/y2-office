import type { MotionPose } from "./motionPresentation";

/** A dedicated, calibrated high-lounger interaction. This module has no
 * renderer, nav or collision mutation: the caller must prove the owner has
 * reached the physical side anchor and reserved both anchor and chair.
 * All paths and poses come from map/skin calibration; no normal walk is
 * allowed to use this special presentation path. */
export const LOUNGER_CLIPS = ["Idle","LoungeSeat","LieDown","LoungeIdle","LoungeSitUp"] as const;
export type LoungerClip = typeof LOUNGER_CLIPS[number];
export type LoungerClipLengths = Readonly<Partial<Record<LoungerClip,number>>>;
export type LoungerPhase = "mounting"|"seat"|"lying-down"|"lounging"|"sitting-up"|"exit-seat"|"dismounting"|"done";
/** t is normalized path progress; pose is the actor presentation group in
 * world metres/radians, NOT the animated glTF Root bone. seatedWeight is
 * the calibrated blend of the fixed Idle and LoungeSeat sample frames. */
export type LoungerKey = Readonly<{t:number;pose:Readonly<MotionPose>;seatedWeight:number}>;
export interface LoungerPlan {
  readonly id:string;
  readonly approach:Readonly<MotionPose>;
  readonly mounted:Readonly<MotionPose>;
  /** Must be the same collision-safe floor point as approach. */
  readonly exit:Readonly<MotionPose>;
  readonly mountSeconds:number;
  readonly dismountSeconds:number;
  readonly seatHoldSeconds:number;
  readonly standSample:number;
  readonly seatSample:number;
  readonly mountPath:readonly LoungerKey[];
  readonly exitPath:readonly LoungerKey[];
}
export interface LoungerBegin {
  readonly owner:boolean;
  /** Actual normal navigation arrived at its calibrated side anchor. */
  readonly arrived:boolean;
  readonly reserved:boolean;
  readonly clips:LoungerClipLengths;
  readonly active?:LoungerState|null;
}
export interface LoungerState {
  readonly plan:LoungerPlan;
  readonly clips:Readonly<Record<LoungerClip,number>>;
  readonly phase:LoungerPhase;
  readonly elapsed:number;
  readonly exitRequested:boolean;
  /** Cancelled before leaving the real side anchor: preserve its yaw too. */
  readonly stoppedAtApproach?:boolean;
}
export type LoungerClipSample = Readonly<{clip:LoungerClip;time:number;weight:number}>;
export interface LoungerSample {
  readonly phase:LoungerPhase;
  /** A separate visual group; do NOT use this for general collision/pathing. */
  readonly presentationRoot:MotionPose;
  /** The invariant safe floor point; only release after done. */
  readonly physicalRoot:MotionPose;
  /** Persist only this actual safe floor exit for interrupted interactions. */
  readonly restoreRoot:MotionPose;
  readonly clips:readonly LoungerClipSample[];
  readonly lockMovement:boolean;
  readonly reserveChair:boolean;
  readonly reserveApproach:boolean;
  readonly reservationId:string|null;
  readonly exitRequested:boolean;
  readonly progress:number;
}

// Calibrated high-lounger role clips (not the unrelated low-chair StandUp).
// Other models with missing/mismatched clips must not enter this mode.
export const LOUNGER_REFERENCE_CLIP_LENGTHS = Object.freeze({Idle:2,LoungeSeat:3,LieDown:2.2,LoungeIdle:4,LoungeSitUp:2.2});
const EPS=1e-5;
const MAX_DELTA=.10;
// Conservative limits on a special non-nav path; these are safety ceilings,
// not model dimensions. They do not substitute for geometry calibration.
const MAX_PATH_METRES=2;
const MAX_Y_FROM_FLOOR=.8;
const MAX_KEYS=24;
const distance=(a:Readonly<MotionPose>,b:Readonly<MotionPose>)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const deltaAngle=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const validPose=(p:Readonly<MotionPose>)=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)&&Number.isFinite(p.heading);
const nearPose=(a:Readonly<MotionPose>,b:Readonly<MotionPose>)=>distance(a,b)<=EPS&&Math.abs(deltaAngle(a.heading,b.heading))<=EPS;
const copyPose=(p:Readonly<MotionPose>):MotionPose=>({x:p.x,y:p.y,z:p.z,heading:p.heading});
const unit=(n:number)=>Math.max(0,Math.min(1,n));

function validatePath(keys:readonly LoungerKey[],from:Readonly<MotionPose>,to:Readonly<MotionPose>,
  fromWeight:number,toWeight:number,floor:Readonly<MotionPose>):boolean{
  if(!Array.isArray(keys)||keys.length<2||keys.length>MAX_KEYS)return false;
  const first=keys[0]!,last=keys[keys.length-1]!;
  if(!first||!last||!validPose(first.pose)||!validPose(last.pose)||Math.abs(first.t)>EPS||Math.abs(last.t-1)>EPS||!nearPose(first.pose,from)||!nearPose(last.pose,to)||
    Math.abs(first.seatedWeight-fromWeight)>EPS||Math.abs(last.seatedWeight-toWeight)>EPS)return false;
  let travelled=0;
  for(let i=0;i<keys.length;i++){
    const key=keys[i]!;
    if(!key||!Number.isFinite(key.t)||key.t<0||key.t>1||!Number.isFinite(key.seatedWeight)||key.seatedWeight<0||key.seatedWeight>1||
      !validPose(key.pose)||Math.abs(key.pose.y-floor.y)>MAX_Y_FROM_FLOOR||distance(key.pose,floor)>MAX_PATH_METRES)return false;
    if(i===0)continue;
    const prev=keys[i-1]!;
    if(key.t<=prev.t||((key.seatedWeight-prev.seatedWeight)*(toWeight-fromWeight)<-EPS))return false;
    travelled+=distance(prev.pose,key.pose);
    if(travelled>MAX_PATH_METRES)return false;
  }
  return true;
}
export function validateLoungerPlan(plan:LoungerPlan,actual:LoungerClipLengths):boolean{
  if(!plan||typeof plan.id!=="string"||!plan.id||!validPose(plan.approach)||!validPose(plan.mounted)||!validPose(plan.exit)||
    distance(plan.approach,plan.exit)>EPS||distance(plan.approach,plan.mounted)<.05||
    !Number.isFinite(plan.mountSeconds)||plan.mountSeconds<.25||plan.mountSeconds>10||
    !Number.isFinite(plan.dismountSeconds)||plan.dismountSeconds<.25||plan.dismountSeconds>10||
    !Number.isFinite(plan.seatHoldSeconds)||plan.seatHoldSeconds<.10||plan.seatHoldSeconds>2)return false;
  for(const name of LOUNGER_CLIPS){
    const duration=actual[name];
    if(duration===undefined||!Number.isFinite(duration)||duration<=0)return false;
    if(name!=="Idle"&&Math.abs(duration-LOUNGER_REFERENCE_CLIP_LENGTHS[name])>.035)return false;
  }
  if(!Number.isFinite(plan.standSample)||plan.standSample<0||plan.standSample>actual.Idle!||
     !Number.isFinite(plan.seatSample)||plan.seatSample<0||plan.seatSample>actual.LoungeSeat!)return false;
  return validatePath(plan.mountPath,plan.approach,plan.mounted,0,1,plan.approach)&&
    validatePath(plan.exitPath,plan.mounted,plan.exit,1,0,plan.approach);
}

function snapshotPlan(p:LoungerPlan):LoungerPlan{
  const path=(keys:readonly LoungerKey[])=>keys.map(k=>({t:k.t,seatedWeight:k.seatedWeight,pose:copyPose(k.pose)}));
  return {...p,approach:copyPose(p.approach),mounted:copyPose(p.mounted),exit:copyPose(p.exit),
    mountPath:path(p.mountPath),exitPath:path(p.exitPath)};
}
export function beginLounger(plan:LoungerPlan,physicalPose:Readonly<MotionPose>,permit:LoungerBegin):LoungerState|null{
  // Arrival is not inferred from a near or clicked position. The normal
  // route has to finish at the exact authored side anchor.
  if(!permit.owner||!permit.arrived||!permit.reserved||(permit.active&&permit.active.phase!=="done")||
    !validPose(physicalPose)||!nearPose(physicalPose,plan.approach)||!validateLoungerPlan(plan,permit.clips))return null;
  const clips=Object.fromEntries(LOUNGER_CLIPS.map(k=>[k,permit.clips[k]!])) as Record<LoungerClip,number>;
  return {plan:snapshotPlan(plan),clips,phase:"mounting",elapsed:0,exitRequested:false};
}
function durationOf(s:LoungerState):number{
  switch(s.phase){
    case "mounting":return s.plan.mountSeconds;
    case "seat":
    case "exit-seat":return s.plan.seatHoldSeconds;
    case "lying-down":return s.clips.LieDown;
    case "lounging":return s.clips.LoungeIdle;
    case "sitting-up":return s.clips.LoungeSitUp;
    case "dismounting":return s.plan.dismountSeconds;
    case "done":return 0;
  }
}
function phase(s:LoungerState,next:LoungerPhase):LoungerState{return {...s,phase:next,elapsed:0};}
function nextPhase(s:LoungerState):LoungerPhase{
  switch(s.phase){
    case "mounting":return "seat";
    case "seat":return s.exitRequested?"dismounting":"lying-down";
    case "lying-down":return s.exitRequested?"sitting-up":"lounging";
    case "lounging":return "sitting-up";
    case "sitting-up":return "exit-seat";
    case "exit-seat":return "dismounting";
    case "dismounting":return "done";
    case "done":return "done";
  }
}
/** Exit while on a path never teleports or switches to the low-chair clip.
 * Finish the currently calibrated transition, reach a stable pose, then
 * dismount along its own calibrated path. Exit requests are idempotent. */
export function advanceLounger(current:LoungerState,dtSeconds:number,requestExit=false):LoungerState{
  if(current.phase==="done")return current;
  let s=requestExit&&!current.exitRequested?{...current,exitRequested:true}:current;
  if(s.exitRequested&&s.phase==="mounting"&&s.elapsed===0)return {...phase(s,"done"),stoppedAtApproach:true};
  // LoungeIdle may move within its cycle. Only leave at its calibrated
  // loop boundary, not by cutting arbitrary breathing/limb pose to SitUp.
  if(s.exitRequested&&s.phase==="lounging"&&s.elapsed<1e-8)s=phase(s,"sitting-up");
  let remaining=Number.isFinite(dtSeconds)&&dtSeconds>0?Math.min(MAX_DELTA,dtSeconds):0;
  if(remaining===0)return s;
  // No long-frame catch-up burst or phase debt. Stable lounge loops until
  // the owner requests exit; all other phases have finite durations.
  for(let i=0;i<8&&remaining>1e-10&&s.phase!=="done";i++){
    const duration=durationOf(s);
    if(s.phase==="lounging"&&!s.exitRequested){
      s={...s,elapsed:(s.elapsed+remaining)%duration};break;
    }
    const step=Math.min(remaining,Math.max(0,duration-s.elapsed));
    remaining-=step;
    s={...s,elapsed:s.elapsed+step};
    if(s.elapsed>=duration-1e-10)s=phase(s,nextPhase(s));
    else break;
  }
  return s;
}
export const requestLoungerExit=(s:LoungerState)=>advanceLounger(s,0,true);

function calibratedPath(keys:readonly LoungerKey[],time:number):{pose:MotionPose;weight:number}{
  const u=unit(time);
  // Ease only the total transition clock; all geometry/blend stay on the
  // same authored keyframe segment. No extra or unvalidated control points.
  const t=u*u*(3-2*u);
  if(t<=0)return {pose:copyPose(keys[0]!.pose),weight:keys[0]!.seatedWeight};
  if(t>=1)return {pose:copyPose(keys[keys.length-1]!.pose),weight:keys[keys.length-1]!.seatedWeight};
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1]!,b=keys[i]!;
    if(t>b.t)continue;
    const mix=unit((t-a.t)/(b.t-a.t));
    return {pose:{x:a.pose.x+(b.pose.x-a.pose.x)*mix,y:a.pose.y+(b.pose.y-a.pose.y)*mix,z:a.pose.z+(b.pose.z-a.pose.z)*mix,
      heading:a.pose.heading+deltaAngle(a.pose.heading,b.pose.heading)*mix},
      weight:unit(a.seatedWeight+(b.seatedWeight-a.seatedWeight)*mix)};
  }
  const last=keys[keys.length-1]!;return {pose:copyPose(last.pose),weight:last.seatedWeight};
}
function one(clip:LoungerClip,time:number):readonly LoungerClipSample[]{return [{clip,time,weight:1}];}
function blend(p:LoungerPlan,w:number):readonly LoungerClipSample[]{
  if(w<=0)return one("Idle",p.standSample);
  if(w>=1)return one("LoungeSeat",p.seatSample);
  return [{clip:"Idle",time:p.standSample,weight:1-w},{clip:"LoungeSeat",time:p.seatSample,weight:w}];
}
export function sampleLounger(s:LoungerState):LoungerSample{
  const p=s.plan,active=s.phase!=="done";
  const ground=active||s.stoppedAtApproach?p.approach:p.exit;
  const duration=durationOf(s),progress=active?unit(s.elapsed/duration):1;
  let pose=copyPose(active?p.mounted:ground),clips:readonly LoungerClipSample[];
  switch(s.phase){
    case "mounting":case "dismounting":{
      const key=calibratedPath(s.phase==="mounting"?p.mountPath:p.exitPath,progress);pose=key.pose;clips=blend(p,key.weight);break;
    }
    case "seat":case "exit-seat":clips=one("LoungeSeat",p.seatSample);break;
    case "lying-down":clips=one("LieDown",Math.min(s.elapsed,s.clips.LieDown));break;
    case "lounging":clips=one("LoungeIdle",Math.min(s.elapsed,s.clips.LoungeIdle));break;
    case "sitting-up":clips=one("LoungeSitUp",Math.min(s.elapsed,s.clips.LoungeSitUp));break;
    case "done":clips=one("Idle",p.standSample);break;
  }
  return {phase:s.phase,presentationRoot:pose,physicalRoot:copyPose(ground),
    restoreRoot:copyPose(ground),clips,
    lockMovement:active,reserveChair:active,reserveApproach:active,reservationId:active?p.id:null,exitRequested:s.exitRequested,progress};
}
