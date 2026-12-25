import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {readCameraLock,cameraFollowActive,followCameraTarget,followCameraDistance,pointDistance,stairFollowLimit} from "../client/src/engine/cameraFollow";
import {CameraBlockerIndex} from "../client/src/engine/cameraBlockerIndex";
test("legacy/no preference defaults locked, explicit off and God suspend",()=>{
  assert.equal(readCameraLock(undefined),true);assert.equal(readCameraLock(null),true);
  assert.equal(readCameraLock("off"),false);assert.equal(readCameraLock("on"),true);
  assert.equal(cameraFollowActive(true,"god",true),false);assert.equal(cameraFollowActive(true,"boss",false),false);
  assert.equal(cameraFollowActive(true,"fps",true),true);
});
test("position follows visual root with bounded lag; never uses a heading or zoom",()=>{
  const visual=[3,1.9,4] as const;
  const target=followCameraTarget([0,.9,0],visual,1/60,5.2);
  assert.ok(pointDistance(target,visual)<=.161);
  const close=followCameraTarget([0,.9,0],visual,1/60,.5);
  assert.ok(pointDistance(close,visual)<=.046);
  assert.deepEqual(followCameraTarget(visual,visual,1/60,5.2),visual);
});
test("actual safe distance contracts immediately and returns without overshoot",()=>{
  assert.equal(followCameraDistance(5.2,5.2,.9,1/60),.9);
  let current=.9;
  for(let i=0;i<180;i++){
    const next=followCameraDistance(current,5.2,5.2,1/60);
    assert.ok(next>=current&&next<=5.2&&next-current<=4/60+.004);current=next;
  }
  assert.ok(current>5.19);
  assert.equal(followCameraDistance(5.2,2,9,1/60),2);
});
test("conservative index includes exact finite triangle hits, culls irrelevant objects",()=>{
  const geometry=new THREE.BoxGeometry(.8,.8,.8),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const meshes:THREE.Mesh[]=[];
  for(let i=0;i<60;i++){const mesh=new THREE.Mesh(geometry,material);mesh.position.set(i%10*2,Math.floor(i/10)*2,3);mesh.updateMatrixWorld(true);meshes.push(mesh);}
  const tree=new CameraBlockerIndex(meshes);
  for(let y=0;y<10;y+=1.3)for(let x=0;x<19;x+=1.7){
    const origin=new THREE.Vector3(x,y,0),dir=new THREE.Vector3(0,0,1);
    const ray=new THREE.Raycaster(origin,dir,0,7),full=ray.intersectObjects(meshes,false);
    const candidates=tree.candidates(origin,dir,7);
    const indexed=ray.intersectObjects(candidates,false);
    assert.equal(indexed.length,full.length);
    assert.equal(indexed[0]?.distance,full[0]?.distance);
    assert.ok(candidates.length<meshes.length/4);
  }
  geometry.dispose();material.dispose();
});

test("stair-follow retracts actual rig before landing, never changes a close user zoom, and clears beyond the approach",()=>{
  const stair={x0:5.74,x1:7.64,zTop:-3.06,zBottom:4.55};
  assert.equal(stairFollowLimit([6.69,4.7,-3.68],5.2,stair),1.45);
  assert.equal(stairFollowLimit([6.69,2.45,1.74],5.2,stair),1.45);
  assert.equal(stairFollowLimit([6.69,.9,4.95],5.2,stair),1.45);
  assert.equal(stairFollowLimit([6.69,3,0],.95,stair),.95);
  assert.equal(stairFollowLimit([.1,.9,4.3],5.2,stair),5.2);
  let last=stairFollowLimit([6.69,4.7,-6.5],5.2,stair);
  for(let z=-6.49;z<=-3.06;z+=.01){const next=stairFollowLimit([6.69,4.7,z],5.2,stair);assert.ok(next<=last+1e-8&&last-next<.022);last=next;}
});
