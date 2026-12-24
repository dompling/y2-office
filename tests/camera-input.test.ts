import test from "node:test";
import assert from "node:assert/strict";
import {relativeMotion,shouldFollowRun,collisionDistance,isTap,viewFov} from "../client/src/engine/cameraInput";
test("WASD is relative to displayed heading, diagonals normalized",()=>{
  assert.deepEqual(relativeMotion(0,0,1),{x:0,z:1});
  assert.deepEqual(relativeMotion(0,1,0),{x:-1,z:0});
  assert.ok(Math.abs(relativeMotion(Math.PI/2,0,1).x-1)<1e-6);
  const d=relativeMotion(.75,1,-1);assert.ok(Math.abs(Math.hypot(d.x,d.z)-1)<1e-6);
});
test("sideways/back runs and FPS don't feed heading back into camera",()=>{
  assert.ok(shouldFollowRun("boss",true,0,1,false));
  for(const [mode,right,forward,drag] of [["fps",0,1,false],["boss",1,1,false],["boss",0,-1,false],["boss",0,1,true]] as const)
    assert.ok(!shouldFollowRun(mode,true,right,forward,drag));
});
test("orbit clamps immediately to nearby obstacle and expands gradually",()=>{
  assert.equal(collisionDistance(6,.42,1/60),.42);
  assert.ok(collisionDistance(.42,6,1/60)>.42&&collisionDistance(.42,6,1/60)<6);
});
test("drag-release and modified/right mouse clicks don't open hotspots",()=>{
  assert.ok(isTap(0,false,false,2,100));
  assert.ok(!isTap(0,false,true,0,100));
  assert.ok(!isTap(0,false,false,10,100));
  assert.ok(!isTap(2,false,false,0,100));
  assert.ok(!isTap(0,true,false,0,100));
  assert.ok(!isTap(0,false,false,0,600));
});
test("FPS pinch/wheel changes visible FOV, other modes keep viewport framing",()=>{
  assert.equal(viewFov(390/844,"fps",1),72);
  assert.equal(viewFov(1366/768,"boss",1.6),60);
  assert.ok(viewFov(390/844,"fps",1.5)<72);
  assert.equal(viewFov(.5,"fps",10),35);
});
