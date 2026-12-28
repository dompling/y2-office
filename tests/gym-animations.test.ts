import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {gymAnimations,attachGymProps} from "../client/src/engine/gymAnimations";
// Original delivered Mint GLB bone hierarchy and animation accessors, not
// invented bone positions. Mesh textures aren't needed for quaternion FK.
function actualMint(){
 const buf=gunzipSync(readFileSync("client/src/assets/mint-template.glb.gz")),n=buf.readUInt32LE(12),j=JSON.parse(buf.subarray(20,20+n).toString());
 type Node={name:string;translation?:number[];rotation?:number[];scale?:number[];children?:number[]};
 const joints=new Set<number>(j.skins[0].joints);
 const nodes:THREE.Object3D[]=j.nodes.map((data:Node,i:number)=>{
  const o=joints.has(i)?new THREE.Bone():new THREE.Object3D();o.name=data.name;
  if(data.translation)o.position.fromArray(data.translation);if(data.rotation)o.quaternion.fromArray(data.rotation);
  if(data.scale)o.scale.fromArray(data.scale);return o;
 });
 for(const [i,data] of (j.nodes as Node[]).entries())for(const child of data.children??[])nodes[i]!.add(nodes[child]!);
 const scene=new THREE.Group();for(const i of j.scenes[j.scene??0].nodes)scene.add(nodes[i]!);
 const accessor=(i:number)=>{
  const a=j.accessors[i],view=j.bufferViews[a.bufferView],size=({SCALAR:1,VEC3:3,VEC4:4} as Record<string,number>)[a.type]!;
  assert.equal(a.componentType,5126);const data=new Float32Array(a.count*size),start=28+n+(view.byteOffset??0)+(a.byteOffset??0);
  for(let k=0;k<a.count;k++)for(let c=0;c<size;c++)data[k*size+c]=buf.readFloatLE(start+k*(view.byteStride??4*size)+4*c);
  return data;
 };
 const animations:THREE.AnimationClip[]=j.animations.map((a:any)=>new THREE.AnimationClip(a.name,-1,a.channels.map((c:any)=>{
  const sampler=a.samplers[c.sampler],prop=({rotation:"quaternion",translation:"position",scale:"scale"} as Record<string,string>)[c.target.path]!;
  const Track=prop==="quaternion"?THREE.QuaternionKeyframeTrack:THREE.VectorKeyframeTrack;
  return new Track(j.nodes[c.target.node].name+"."+prop,accessor(sampler.input),accessor(sampler.output));
 })));
 return {scene,animations};
}
const point=(rig:THREE.Object3D,n:string)=>rig.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
function samples(clip:THREE.AnimationClip,rig:THREE.Object3D,times:number[]){
 const mixer=new THREE.AnimationMixer(rig);mixer.clipAction(clip).play();
 const poses=times.map(time=>{
  mixer.setTime(time);rig.updateMatrixWorld(true);
  return {left:point(rig,"L_Hand"),right:point(rig,"R_Hand"),le:point(rig,"L_Forearm"),re:point(rig,"R_Forearm"),
   lf:point(rig,"L_Foot"),rf:point(rig,"R_Foot"),head:point(rig,"Head"),root:point(rig,"Root"),
   leftWeight:rig.getObjectByName("L_GymDumbbell")?.getWorldPosition(new THREE.Vector3()),
   bottle:rig.getObjectByName("GymWaterBottle")?.getWorldPosition(new THREE.Vector3())};
 });
 mixer.stopAllAction();mixer.uncacheRoot(rig);return poses;
}
test("actual delivered Mint skeleton supports distinct custom loops without mutation to stock Run or Stretch",()=>{
 const {scene,animations}=actualMint();const original=animations.map(a=>THREE.AnimationClip.toJSON(a));
 assert.ok(animations.some(a=>a.name==="Run"));assert.ok(animations.some(a=>a.name==="Stretch"));
 const clips=gymAnimations(animations,scene);
 assert.deepEqual(clips.map(c=>c.name),["GymLift","GymYoga","GymDrink"]);
 assert.deepEqual(animations.map(a=>THREE.AnimationClip.toJSON(a)),original);
 assert.deepEqual(gymAnimations([...animations,...clips],scene),[]);
 for(const c of clips){assert.ok(c.duration>2);assert.ok(c.tracks.length>=17);assert.ok(c.validate());
  for(const track of c.tracks){
   const size=track.getValueSize(),first=track.values.slice(0,size),last=track.values.slice(-size);
   assert.ok(track.values.every(Number.isFinite));assert.ok(first.every((x,i)=>Math.abs(x-last[i]!)<1e-5)||first.every((x,i)=>Math.abs(x+last[i]!)<1e-5));
  }
  assert.ok(c.tracks.find(t=>t.name==="Root.position")!.values.every(x=>x===0));
 }
});
test("GymLift: bilateral genuine elbow flexion; hand rises while elbow stays still, feet fixed, props follow hands",()=>{
 const {scene,animations}=actualMint();
 const props=attachGymProps(scene),clips=gymAnimations(animations,scene);
 assert.equal(props.weights.length,2);assert.equal(props.weights[0]!.parent?.name,"L_Hand");assert.equal(props.weights[1]!.parent?.name,"R_Hand");
 assert.ok(props.weights.every(w=>!w.visible));assert.equal(props.bottle?.parent?.name,"R_Hand");assert.equal(props.bottle?.visible,false);
 assert.equal(attachGymProps(scene).weights[0],props.weights[0]);
 const clip=clips.find(c=>c.name==="GymLift")!,[a,b,c]=samples(clip,scene,[0,1.3,2.72]);
 assert.ok(b!.left.y-a!.left.y>.18);assert.ok(b!.right.y-a!.right.y>.18);
 assert.ok(b!.le.distanceTo(a!.le)<.002&&b!.re.distanceTo(a!.re)<.002);
 assert.ok(c!.left.y<b!.left.y-.10);assert.ok(c!.right.y<b!.right.y-.10);
 assert.ok(b!.leftWeight!.distanceTo(a!.leftWeight!)>.15);
 for(const x of [b,c])assert.ok(x!.lf.distanceTo(a!.lf)<1e-5&&x!.rf.distanceTo(a!.rf)<1e-5);
});
test("GymYoga: multiple upright crescent and reach poses, both feet remain on authored standing supports",()=>{
 const {scene,animations}=actualMint(),clip=gymAnimations(animations,scene).find(c=>c.name==="GymYoga")!;
 const [base,left,right,reach,end]=samples(clip,scene,[0,2.5,5.8,9,10.5]);
 assert.ok(left!.left.y>base!.left.y+.4&&left!.right.y>base!.right.y+.4);
 assert.ok(Math.abs(left!.head.x-right!.head.x)>.05);
 assert.ok(Math.abs(reach!.left.x-reach!.right.x)>.9);
 assert.ok(end!.left.distanceTo(base!.left)<1e-5);
 for(const x of [left,right,reach,end])assert.ok(x!.lf.distanceTo(base!.lf)<1e-5&&x!.rf.distanceTo(base!.rf)<1e-5&&x!.root.distanceTo(base!.root)<1e-5);
});
test("GymDrink: real standing hand/bottle raise, pause and lower; no seated translations; unsupported rig produces no props/tracks",()=>{
 const {scene,animations}=actualMint(),props=attachGymProps(scene),clip=gymAnimations(animations,scene).find(c=>c.name==="GymDrink")!;
 assert.ok(props.bottle);
 const [a,b,c]=samples(clip,scene,[0,1.8,4.1]);
 assert.ok(b!.right.y-a!.right.y>.17&&b!.bottle!.y-a!.bottle!.y>.14);
 assert.ok(b!.right.z>a!.right.z+.08);
 assert.ok(c!.right.distanceTo(a!.right)<.01);
 assert.ok(b!.lf.distanceTo(a!.lf)<1e-5&&b!.rf.distanceTo(a!.rf)<1e-5);
 const broken=new THREE.Group();assert.deepEqual(gymAnimations(animations,broken),[]);assert.deepEqual(attachGymProps(broken),{weights:[]});
});
