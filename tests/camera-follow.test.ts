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

test("fixed-view law: occlusion never changes desired zoom distance (delta = 0)",()=>{
  assert.equal(followCameraDistance(5.2,5.2,.9,1/60),5.2);
  assert.equal(followCameraDistance(5.2,5.2,.14,1/60),5.2);
  assert.equal(followCameraDistance(.9,5.2,.9,1/60),5.2);
  // Explicit user manual zoom change is still honored immediately.
  assert.equal(followCameraDistance(5.2,2.0,.9,1/60),2.0);
});

test("conservative index includes exact finite triangle hits, culls irrelevant objects",()=>{
  const geometry=new THREE.BoxGeometry(.8,.8,.8),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const meshes:THREE.Mesh[]=[];
  for(let i=0;i<60;i++){const mesh=new THREE.Mesh(geometry,material);mesh.position.set(i%10*2,Math.floor(i/10)*2,3);mesh.updateMatrixWorld(true);meshes.push(mesh);}
  const tree=new CameraBlockerIndex(meshes);
  const scratch:THREE.Mesh[]=[];
  for(let y=0;y<10;y+=1.3)for(let x=0;x<19;x+=1.7){
    const origin=new THREE.Vector3(x,y,0),dir=new THREE.Vector3(0,0,1);
    const ray=new THREE.Raycaster(origin,dir,0,7),full=ray.intersectObjects(meshes,false);
    const candidates=tree.candidatesInto(origin,dir,7,scratch);
    const indexed=ray.intersectObjects(candidates,false);
    assert.equal(indexed.length,full.length);
    assert.equal(indexed[0]?.distance,full[0]?.distance);
    assert.ok(candidates.length<meshes.length/4);
  }
  geometry.dispose();material.dispose();
});

test("stair proximity never contracts or clamps requested follow distance",()=>{
  const stair={x0:5.74,x1:7.64,zTop:-3.06,zBottom:4.55};
  assert.equal(stairFollowLimit([6.69,4.7,-3.68],5.2,stair),5.2);
  assert.equal(stairFollowLimit([6.69,2.45,1.74],5.2,stair),5.2);
  assert.equal(stairFollowLimit([6.69,.9,4.95],5.2,stair),5.2);
  assert.equal(stairFollowLimit([6.69,3,0],.95,stair),.95);
  assert.equal(stairFollowLimit([.1,.9,4.3],5.2,stair),5.2);
});
