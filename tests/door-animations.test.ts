import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {DOOR_OPEN_SECONDS,doorAnimations} from "../client/src/engine/doorAnimations";
function actualMint(){
 const data=gunzipSync(readFileSync("client/src/assets/mint-template.glb.gz")),n=data.readUInt32LE(12),j=JSON.parse(data.subarray(20,20+n).toString());
 const jointIds=new Set<number>(j.skins[0].joints),nodes:THREE.Object3D[]=j.nodes.map((a:any,i:number)=>{
  const o=jointIds.has(i)?new THREE.Bone():new THREE.Object3D();o.name=a.name;
  if(a.translation)o.position.fromArray(a.translation);if(a.rotation)o.quaternion.fromArray(a.rotation);if(a.scale)o.scale.fromArray(a.scale);return o;
 });
 j.nodes.forEach((a:any,i:number)=>(a.children??[]).forEach((k:number)=>nodes[i]!.add(nodes[k]!)));
 const rig=new THREE.Group();for(const i of j.scenes[j.scene??0].nodes)rig.add(nodes[i]!);
 return rig;
}
test("DoorOpen uses actual Mint right arm, genuine reach forward, no moving feet or root",()=>{
 const rig=actualMint(),old=new THREE.AnimationClip("Idle",1,[]),clips=doorAnimations([old],rig);
 assert.equal(clips.length,1);const clip=clips[0]!;
 assert.equal(clip.name,"DoorOpen");assert.equal(clip.duration,DOOR_OPEN_SECONDS);assert.ok(clip.validate());
 assert.equal(old.tracks.length,0);assert.deepEqual(doorAnimations([...clips],rig),[]);
 assert.deepEqual(doorAnimations([],new THREE.Group()),[]);
 const mixer=new THREE.AnimationMixer(rig);mixer.clipAction(clip).play();
 const get=(n:string)=>rig.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
 const sample=(t:number)=>{
  mixer.setTime(t);rig.updateMatrixWorld(true);return {r:get("R_Hand"),l:get("L_Hand"),e:get("R_Forearm"),lf:get("L_Foot"),rf:get("R_Foot"),root:get("Root")};
 };
 const start=sample(0),push=sample(.4),end=sample(DOOR_OPEN_SECONDS);
 assert.ok(push.r.z-start.r.z>.22);assert.ok(push.r.y-start.r.y>.18);
 assert.ok(push.r.z-push.e.z>.09);assert.ok(push.l.distanceTo(start.l)<.08);
 assert.ok(push.lf.distanceTo(start.lf)<1e-5&&push.rf.distanceTo(start.rf)<1e-5);
 assert.ok(push.root.distanceTo(start.root)<1e-5&&end.r.distanceTo(start.r)<1e-5);
});
