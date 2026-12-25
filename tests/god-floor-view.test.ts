import test from "node:test";
import assert from "node:assert/strict";
import {actorFloor,godActorVisible,godFloorBounds,centerGodFloor,fitGodFloor} from "../client/src/engine/godFloorView";
import {stairHeight} from "../client/src/engine/navigationSurface";
import {cameraPosition,viewFov,type ManualCameraPose} from "../client/src/engine/cameraInput";
import type {MapStair} from "../client/src/maps/types";
import * as THREE from "three";
const H=3.8,s:MapStair={x0:5.74,x1:7.64,centerX:6.69,zBottom:4.55,zTop:-3.06,treads:20,railClearance:.60};
const bounds={x0:-7.76,x1:7.76,y0:0,y1:7.6,z0:-6.5,z1:6.5};
const pose:ManualCameraPose={target:[.3,3.8,-.8],yaw:3.8286,elevation:.56,distance:25,zoomDistance:29};
test("middle and top treads remain visible in both isolated floors until the real landing",()=>{
 for(let i=0;i<20;i++){
  const z=s.zBottom-(i+.5)*(s.zBottom-s.zTop)/20,y=stairHeight(s,H,z);
  const layer=actorFloor({x:s.centerX,y,z},2,H,s);
  assert.equal(layer,"stairs");assert.ok(godActorVisible("0",layer));assert.ok(godActorVisible("1",layer));
 }
 assert.equal(actorFloor({x:6.69,y:0,z:5.05},2,H,s),"0");
 assert.equal(actorFloor({x:6.69,y:H,z:-3.42},2,H,s),"1");
 assert.equal(godActorVisible("0","1"),false);assert.equal(godActorVisible("1","0"),false);
});
test("outside lane, wrong physical height and single-floor maps do not become connecting stairs",()=>{
 assert.equal(actorFloor({x:5.8,y:1.9,z:.93525},2,H,s),"1");
 assert.equal(actorFloor({x:6.69,y:0,z:.93525},2,H,s),"0");
 assert.equal(actorFloor({x:6.69,y:1.9,z:.93525},1,H,s),"0");
});
test("ordinary layer switch retains pan, yaw, pitch, actual and requested zoom",()=>{
 for(const [floor,y] of [["0",1.9],["1",5.7],["all",3.8]] as const){
  const p=centerGodFloor(pose,floor,2,H);
  assert.deepEqual({...p,target:pose.target},pose);assert.ok(Math.abs(p.target[1]-y)<1e-9);
  assert.equal(p.target[0],pose.target[0]);assert.equal(p.target[2],pose.target[2]);
 }
});
test("explicit fit includes the selected real bounds on both viewport axes at original angle",()=>{
 for(const aspect of [1366/768,390/844,320/568])for(const yaw of [0,.8,Math.PI-.001,6.28,-.8])for(const focus of ["0","1","all"] as const){
  const b=godFloorBounds(bounds,focus,2,H),original={...pose,yaw};
  const fitted=fitGodFloor(original,b,aspect);
  assert.equal(fitted.yaw,yaw);assert.equal(fitted.elevation,pose.elevation);
  assert.equal(fitted.distance,fitted.zoomDistance);
  const cam=new THREE.PerspectiveCamera(viewFov(aspect,"god",1),aspect,.01,250);
  cam.position.set(...cameraPosition(fitted));cam.lookAt(new THREE.Vector3(...fitted.target));cam.updateMatrixWorld(true);
  for(const x of [b.x0,b.x1])for(const y of [b.y0,b.y1])for(const z of [b.z0,b.z1]){
   const p=new THREE.Vector3(x,y,z).project(cam);
   assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&Math.abs(p.z)<1,JSON.stringify({focus,aspect,yaw,p}));
  }
 }
});
