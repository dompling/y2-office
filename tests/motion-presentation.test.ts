import test from "node:test";
import assert from "node:assert/strict";
import {joystickVector,combineMovement,interpolateMotion,interpolateStairMotion,locomotionCue} from "../client/src/engine/motionPresentation";
import {RuntimeClock} from "../client/src/engine/runtimeClock";
import {relativeMotion} from "../client/src/engine/cameraInput";
test("radial deadzone, signed axes, magnitude clamp, no double scaling",()=>{
 assert.deepEqual(joystickVector(2,2,40),{right:0,forward:0});
 const half=joystickVector(22,0,40);
 assert.ok(Math.abs(half.right-.5)<1e-9);
 assert.equal(Math.abs(half.forward),0);
 const full=joystickVector(0,-160,40);assert.equal(full.forward,1);
 const diagonal=joystickVector(40,-40,40);assert.ok(Math.abs(Math.hypot(diagonal.right,diagonal.forward)-1)<1e-9);
 const combined=combineMovement({right:1,forward:0},{right:1,forward:1});assert.ok(Math.abs(Math.hypot(combined.right,combined.forward)-1)<1e-9);
 const dir=relativeMotion(0,half.right/half.right,0);assert.equal(Math.abs(dir.x*half.right),half.right);
});
test("fixed tick interpolation has continuous intermediate pose and shortest yaw",()=>{
 const p={x:0,y:0,z:0,heading:Math.PI-.05},q={x:.1,y:0,z:0,heading:-Math.PI+.05};
 const m=interpolateMotion(p,q,.5,true);assert.equal(m.x,.05);assert.ok(Math.abs(Math.abs(m.heading)-Math.PI)<1e-8);
 assert.equal(interpolateMotion(p,{...q,y:.19},.5,true).y,.19);
 assert.equal(interpolateMotion(p,{...q,x:4},.5,true).x,4);
 assert.equal(interpolateMotion(p,q,.1,false),q);
});
test("display advances on 120Hz zero-tick frames, authoritative fixed speed and end agree",()=>{
 const replay=(fps:number)=>{
  const clock=new RuntimeClock();let x=0,prev=0;const display=[];
  for(let i=0;i<fps;i++){
   const tick=clock.advance(1000/fps);
   for(let j=0;j<tick.steps;j++){prev=x;x+=2.05*clock.stepSeconds;}
   display.push(interpolateMotion({x:prev,y:0,z:0,heading:0},{x,y:0,z:0,heading:0},tick.remainderSeconds/clock.stepSeconds,true).x);
  }
  return {x,display,clock:clock.snapshot()};
 };
 const a=replay(30),b=replay(60),c=replay(120);assert.equal(a.x,b.x);assert.equal(b.x,c.x);assert.ok(Math.abs(a.x-2.05)<1e-8);
 assert.ok(c.display.slice(8).every((x,i,rows)=>i===0||x>rows[i-1]!));
 assert.ok(Math.abs(a.display.at(-1)!-c.display.at(-1)!)<1e-8);
});

test("brief stalls preserve one locomotion cue; explicit release or sustained collision stops it",()=>{
 let cue=locomotionCue({grace:0,speed:0},1/30,true,2.05);
 assert.equal(cue.speed,2.05);assert.equal(cue.grace,.12);
 cue=locomotionCue(cue,1/30,true,0);
 assert.ok(cue.grace>0&&cue.speed>0&&cue.speed<2.05);
 cue=locomotionCue(cue,1/30,true,2.05);
 assert.ok(cue.grace>0&&cue.speed>0);
 assert.deepEqual(locomotionCue(cue,1/30,false,0),{grace:0,speed:0});
 for(let i=0;i<4;i++)cue=locomotionCue(cue,1/30,true,0);
 assert.deepEqual(cue,{grace:0,speed:0});
});


test("stair interpolation retains accepted horizontal intermediate poses across a 19cm riser, never bypasses support or snaps from another floor",()=>{
 const stair={x0:5.74,x1:7.64,centerX:6.69,zBottom:4.55,zTop:-3.06,treads:20,railClearance:.60};
 const support=(_x:number,z:number)=>z>=4.55?0:.19;
 const p={x:6.69,y:0,z:4.58,heading:Math.PI},q={x:6.69,y:.19,z:4.52,heading:Math.PI};
 const a=interpolateStairMotion(stair,3.8,p,q,.25,true,support),b=interpolateStairMotion(stair,3.8,p,q,.75,true,support);
 assert.ok(a&&b&&a.z<4.58&&a.z>4.55&&b.z<4.55&&b.z>4.52);
 assert.ok(a.y>=0&&b.y>=.19&&a.y<=b.y&&b.y-a.y<.04);
 assert.equal(interpolateStairMotion(stair,3.8,p,q,.5,false,support),null);
 assert.equal(interpolateStairMotion(stair,3.8,p,q,.5,true,()=>null),null);
 assert.equal(interpolateStairMotion(stair,3.8,{...p,x:3.2},q,.5,true,support),null);
});

test("stair presentation never backtracks over the last visible position within the same accepted physical segment",()=>{
 const stair={x0:5.74,x1:7.64,centerX:6.69,zBottom:4.55,zTop:-3.06,treads:20,railClearance:.60};
 const prev={x:6.69,y:.76,z:3.23655098012744,heading:Math.PI},current={...prev,z:3.15155098012744};
 const last={...prev,z:3.1682176467941066};
 const support=()=>.76;
 const pose=interpolateStairMotion(stair,3.8,prev,current,.2,true,support,last);
 assert.ok(pose&&Math.abs(pose.z-last.z)<1e-9);
 const stillForward=interpolateStairMotion(stair,3.8,prev,current,.95,true,support,last);
 assert.ok(stillForward&&stillForward.z<last.z);
 const reverse=interpolateStairMotion(stair,3.8,current,prev,.95,true,support,last);
 assert.ok(reverse&&reverse.z>last.z&&reverse.z<=prev.z);
 assert.equal(interpolateStairMotion(stair,3.8,prev,current,.2,true,()=>null,last),null);
});
