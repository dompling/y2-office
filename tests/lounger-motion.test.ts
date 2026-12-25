import test from "node:test";
import assert from "node:assert/strict";
import {beginLounger,advanceLounger,requestLoungerExit,sampleLounger,validateLoungerPlan,type LoungerPlan,type LoungerState,type LoungerPhase} from "../client/src/engine/loungerMotion";

/** Synthetic path solely for pure control-flow testing. Production
 * geometry/keyframes must come from measured map + actual glTF skin. */
const approach={x:4,y:0,z:-3,heading:Math.PI-.06};
const mounted={x:4.64,y:.26,z:-3.12,heading:-Math.PI+.06};
const exit={...approach,heading:Math.PI-.12};
const clipLengths={Idle:2,LoungeSeat:3,LieDown:2.2,LoungeIdle:4,LoungeSitUp:2.2};
const plan:LoungerPlan={
 id:"fixture-high-lounger",approach,mounted,exit,mountSeconds:1.2,dismountSeconds:1.4,seatHoldSeconds:.2,standSample:0,seatSample:0,
 mountPath:[
  {t:0,pose:approach,seatedWeight:0},
  {t:.45,pose:{x:4.25,y:.10,z:-3.05,heading:-Math.PI+.01},seatedWeight:.40},
  {t:1,pose:mounted,seatedWeight:1},
 ],
 exitPath:[
  {t:0,pose:mounted,seatedWeight:1},
  {t:.55,pose:{x:4.20,y:.09,z:-3.03,heading:Math.PI-.01},seatedWeight:.30},
  {t:1,pose:exit,seatedWeight:0},
 ]
};
const permit={owner:true,arrived:true,reserved:true,clips:clipLengths};
const begin=()=>{const s=beginLounger(plan,approach,permit);assert.ok(s);return s};
const distance=(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number})=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const advance=(s:LoungerState,secs:number,fps=60)=>{
 const whole=Math.floor(secs*fps+1e-8);
 for(let i=0;i<whole;i++)s=advanceLounger(s,1/fps);
 const remaining=secs-whole/fps;
 return remaining>1e-8?advanceLounger(s,remaining):s;
};
function close(a:number,b:number,epsilon=1e-7){assert.ok(Math.abs(a-b)<epsilon,`${a} != ${b}`)}
function poseClose(a:{x:number;y:number;z:number;heading:number},b:typeof a){close(distance(a,b),0);close(Math.atan2(Math.sin(a.heading-b.heading),Math.cos(a.heading-b.heading)),0);}

test("requires owner, actual normal-nav arrival, both-point reservation and exact compatible clips",()=>{
 assert.ok(validateLoungerPlan(plan,clipLengths));
 assert.ok(beginLounger(plan,approach,permit));
 for(const flag of ["owner","arrived","reserved"] as const)assert.equal(beginLounger(plan,approach,{...permit,[flag]:false}),null);
 assert.equal(beginLounger(plan,{...approach,x:approach.x+.08},permit),null);
 assert.equal(beginLounger(plan,{...approach,y:.12},permit),null);
 assert.equal(beginLounger(plan,{...approach,heading:1},permit),null);
 assert.equal(beginLounger(plan,approach,{...permit,clips:{...clipLengths,LoungeSeat:undefined}}),null);
 assert.equal(beginLounger(plan,approach,{...permit,clips:{...clipLengths,LoungeSitUp:1.8}}),null);
 assert.equal(beginLounger(plan,approach,{...permit,active:begin()}),null);
});
test("rejects uncalibrated or invalid paths, separate unsafe exit, unexpected pose/weight/duration and huge detours",()=>{
 assert.equal(validateLoungerPlan({...plan,exit:{...exit,x:exit.x+.5}},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,mountSeconds:0},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,seatHoldSeconds:0},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,standSample:3},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,mountPath:[{t:0,pose:approach,seatedWeight:0},{t:.9,pose:mounted,seatedWeight:1}]},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,mountPath:[plan.mountPath[0]!,{t:.3,pose:{...mounted,x:20},seatedWeight:.5},plan.mountPath[2]!]},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,mountPath:[plan.mountPath[0]!,{t:.3,pose:{...mounted,y:3},seatedWeight:.5},plan.mountPath[2]!]},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,mountPath:[plan.mountPath[0]!,{t:.2,pose:mounted,seatedWeight:.8},{t:.6,pose:mounted,seatedWeight:.2},plan.mountPath[2]!]},clipLengths),false);
 assert.equal(validateLoungerPlan({...plan,exitPath:[{t:0,pose:mounted,seatedWeight:1},{t:1,pose:exit,seatedWeight:.5}]},clipLengths),false);
});
test("mount, exact real high-chair clip ordering, stable lounge, controlled sit-up/exit release",()=>{
 let s=begin(),sample=sampleLounger(s);
 poseClose(sample.presentationRoot,approach);assert.deepEqual(sample.clips,[{clip:"Idle",time:0,weight:1}]);
 for(const [seconds,phase,clip] of [[1.2,"seat","LoungeSeat"],[.2,"lying-down","LieDown"],[2.2,"lounging","LoungeIdle"]] as const){
  s=advance(s,seconds);sample=sampleLounger(s);
  assert.equal(s.phase,phase);assert.equal(sample.clips[0]!.clip,clip);
  poseClose(sample.presentationRoot,mounted);poseClose(sample.physicalRoot,approach);
  assert.ok(sample.lockMovement&&sample.reserveChair&&sample.reserveApproach);
 }
 s=advance(s,9.25);assert.equal(s.phase,"lounging");close(sampleLounger(s).clips[0]!.time,1.25);
 s=requestLoungerExit(s);assert.equal(s.phase,"lounging");
 s=advance(s,2.75);assert.equal(s.phase,"sitting-up");assert.equal(sampleLounger(s).clips[0]!.clip,"LoungeSitUp");
 s=advance(s,2.2);assert.equal(s.phase,"exit-seat");assert.equal(sampleLounger(s).clips[0]!.clip,"LoungeSeat");
 s=advance(s,.2);assert.equal(s.phase,"dismounting");
 s=advance(s,1.4);sample=sampleLounger(s);assert.equal(s.phase,"done");
 poseClose(sample.presentationRoot,exit);poseClose(sample.physicalRoot,exit);poseClose(sample.restoreRoot,exit);
 assert.equal(sample.reservationId,null);assert.ok(!sample.lockMovement&&!sample.reserveChair&&!sample.reserveApproach);
 assert.deepEqual(sample.clips,[{clip:"Idle",time:0,weight:1}]);
});
test("30/60/120 Hz same path, blend, clip time, phase and endpoint, no root lift or low-chair clip",()=>{
 const replay=(fps:number)=>{
  let s=begin();const samples=[];
  for(const time of [.3,.6,.3,.2,.53,1.67,.81]){s=advance(s,time,fps);samples.push(sampleLounger(s));}
  s=requestLoungerExit(s);
  for(const time of [3.19,.7,1.5,.2,.7,.7]){s=advance(s,time,fps);samples.push(sampleLounger(s));}
  return samples;
 };
 const a=replay(30),b=replay(60),c=replay(120);
 for(let i=0;i<a.length;i++)for(const x of [b[i]!,c[i]!]){
  const y=a[i]!;
  assert.equal(x.phase,y.phase);poseClose(x.presentationRoot,y.presentationRoot);poseClose(x.physicalRoot,y.physicalRoot);
  assert.equal(x.clips.length,y.clips.length);
  x.clips.forEach((v,j)=>{assert.equal(v.clip,y.clips[j]!.clip);close(v.time,y.clips[j]!.time);close(v.weight,y.clips[j]!.weight);});
  assert.equal(x.clips.some(v=>v.clip as string==="StandUp"),false);
 }
 assert.equal(a.at(-1)!.phase,"done");
});
test("every sampled frame is continuous, blends only real fixed frames and physical/persisted root never leaves floor",()=>{
 let s=begin(),previous=sampleLounger(s);
 // 120 Hz covers mount path and both clip transitions at a tighter step.
 for(let i=0;i<1400;i++){
  if(i===520)s=requestLoungerExit(s);
  s=advanceLounger(s,1/120);const sample=sampleLounger(s);
  assert.ok(distance(previous.presentationRoot,sample.presentationRoot)<.045);
  assert.ok(Math.abs(Math.atan2(Math.sin(previous.presentationRoot.heading-sample.presentationRoot.heading),Math.cos(previous.presentationRoot.heading-sample.presentationRoot.heading)))<.05);
  if(sample.phase!=="done"){
   poseClose(sample.physicalRoot,approach);poseClose(sample.restoreRoot,approach);
   assert.equal(sample.reservationId,plan.id);
  }else{poseClose(sample.restoreRoot,exit);assert.equal(sample.reservationId,null);}
  close(sample.clips.reduce((n,c)=>n+c.weight,0),1);
  for(const c of sample.clips){
   assert.ok(c.weight>=0&&c.weight<=1&&c.time>=0&&c.time<=clipLengths[c.clip]);
   if(sample.phase==="mounting"||sample.phase==="dismounting")assert.ok(c.clip==="Idle"||c.clip==="LoungeSeat");
  }
  previous=sample;
 }
 // No unchecked visual y lift added by this motion module.
 const seated=sampleLounger(advance(begin(),1.2));close(seated.presentationRoot.y,mounted.y);
});
test("exit/cancel before, during or after every stage stays on calibrated exit, repeated requests cannot restart",()=>{
 const at:(readonly [number,LoungerPhase])[]=[[0,"mounting"],[.5,"mounting"],[1.25,"seat"],[2,"lying-down"],[4.2,"lounging"]];
 for(const [time,stage] of at){
  let s=advance(begin(),time);assert.equal(s.phase,stage);
  s=requestLoungerExit(s);const snapshot=s;
  assert.equal(requestLoungerExit(s),snapshot);
  if(time===0)assert.equal(s.phase,"done");
  else{
   assert.equal(beginLounger(plan,approach,{...permit,active:s}),null);
   s=advance(s,9);
   assert.equal(s.phase,"done");
  }
  poseClose(sampleLounger(s).presentationRoot,time===0?approach:exit);assert.ok(!sampleLounger(s).lockMovement);
 }
 let s=requestLoungerExit(advance(begin(),4.2));assert.equal(s.phase,"lounging");
 s=advance(s,3.4);assert.equal(s.phase,"sitting-up");
 for(const [elapsed,phase] of [[.5,"sitting-up"],[1.8,"exit-seat"],[.2,"dismounting"]] as const){
  s=advance(s,elapsed);assert.equal(s.phase,phase);assert.equal(requestLoungerExit(s),s);
 }
 s=advance(s,2);assert.equal(s.phase,"done");
});
test("bad/nonfinite or huge delta cannot skip motion, caller mutations do not replace calibrated path",()=>{
 const s=begin();
 for(const dt of [0,-1,NaN,Infinity,-Infinity])assert.equal(advanceLounger(s,dt),s);
 const big=advanceLounger(s,9000);assert.equal(big.phase,"mounting");close(big.elapsed,.1);
 assert.ok(distance(sampleLounger(big).presentationRoot,approach)<.05);
 const mutable={...plan,mountPath:plan.mountPath.map(k=>({...k,pose:{...k.pose}}))};
 const captured=beginLounger(mutable,approach,permit);assert.ok(captured);
 mutable.mountPath[1]!.pose.x=100;
 assert.ok(sampleLounger(advance(captured,.6)).presentationRoot.x<mounted.x);
});
