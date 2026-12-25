import test from "node:test";
import assert from "node:assert/strict";
import {joystickVector,combineMovement,interpolateMotion,locomotionCue} from "../client/src/engine/motionPresentation";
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
