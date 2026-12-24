import test from "node:test";
import assert from "node:assert/strict";
import {relativeMotion,THIRD_PERSON,thirdPersonBasis,thirdPersonProjection,godElevation,godFitDistance,collisionDistance,isTap,viewFov,stairCameraYaw} from "../client/src/engine/cameraInput";
test("WASD is relative to displayed heading, diagonals normalized",()=>{
  assert.deepEqual(relativeMotion(0,0,1),{x:0,z:1});
  assert.deepEqual(relativeMotion(0,1,0),{x:-1,z:0});
  assert.ok(Math.abs(relativeMotion(Math.PI/2,0,1).x-1)<1e-6);
  const d=relativeMotion(.75,1,-1);assert.ok(Math.abs(Math.hypot(d.x,d.z)-1)<1e-6);
});
test("third person shoulder rig holds pitch, perpendicular offset, and distance at any yaw",()=>{
  for(const yaw of [0,.5,1.7,Math.PI,Math.PI*2]){
    const {back,right}=thirdPersonBasis(yaw);
    assert.ok(Math.abs(Math.hypot(...back)-1)<1e-9);
    assert.ok(Math.abs(Math.asin(back[1])-THIRD_PERSON.pitch)<1e-9);
    assert.ok(Math.abs(back.reduce((sum,v,i)=>sum+v*right[i]!,0))<1e-9);
  }
  assert.equal(viewFov(.462,"boss",2),THIRD_PERSON.fov);
  assert.equal(viewFov(1.78,"boss",.5),THIRD_PERSON.fov);
});
test("short collision rig recentres portrait shoulder and only widens near-camera FOV",()=>{
  const normal=thirdPersonProjection(4.15,390/844),near=thirdPersonProjection(.7,390/844),critical=thirdPersonProjection(.14,390/844);
  assert.equal(normal.fov,65);assert.equal(normal.shoulder,.38);
  assert.ok(near.fov>65&&near.fov<=98);assert.ok(near.shoulder<.1);
  assert.equal(critical.shoulder,0);assert.equal(critical.fov,98);
  for(const a of [.46,1.78])for(const d of [.14,.42,.7,1.4,4.15]) {
    const p=thirdPersonProjection(d,a);
    assert.ok(p.shoulder<=d*Math.tan(p.fov*Math.PI/360)*a*.33+1e-8);
  }
});
test("god view fits both axes on desktop and portrait without near-horizontal / vertical poles",()=>{
  const bounds={x0:-7.76,x1:7.76,y0:0,y1:7.6,z0:-6.5,z1:6.5};
  const t=[0,3.8,0] as const,yaw=.687,el=.56;
  assert.equal(godElevation(.3),.48);
  assert.equal(godElevation(1.52),1.17);
  for(const [aspect,fov] of [[1366/768,60],[390/844,72],[320/568,72]]){
    const distance=godFitDistance(bounds,t,yaw,el,fov!,aspect!);
    const ce=Math.cos(el),se=Math.sin(el),sy=Math.sin(yaw),cy=Math.cos(yaw),tan=Math.tan(fov!*Math.PI/360);
    for(const x of [bounds.x0,bounds.x1])for(const y of [bounds.y0,bounds.y1])for(const z of [bounds.z0,bounds.z1]){
      const dy=y-t[1],depth=distance-x*sy*ce-dy*se-z*cy*ce;
      assert.ok(depth>0);
      assert.ok(Math.abs(x*cy-z*sy)/depth<tan*aspect!);
      assert.ok(Math.abs(-x*sy*se+dy*ce-z*cy*se)/depth<tan);
    }
  }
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
  assert.equal(viewFov(1366/768,"boss",1.6),65);
  assert.ok(viewFov(390/844,"fps",1.5)<72);
  assert.equal(viewFov(.5,"fps",10),35);
});

test("stair camera remains forward/backwards along the safe corridor rather than across its rail",()=>{
  for(let yaw=-Math.PI*2;yaw<=Math.PI*2;yaw+=.03){
    const v=stairCameraYaw(yaw,.55);assert.ok(Math.abs(Math.sin(v))<=Math.sin(.55)+1e-8);
    assert.ok(Math.abs(Math.asin(thirdPersonBasis(v).back[1])-.34)<1e-8);
  }
  assert.ok(Math.abs(stairCameraYaw(.3,.55)-.3)<1e-8);
  assert.ok(Math.abs(stairCameraYaw(Math.PI/2,.55)-.55)<1e-8);
});
