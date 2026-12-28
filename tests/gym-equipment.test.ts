import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {buildGymEquipment} from "../client/src/world/runtime/gymEquipment";
const equipment=[
 ["gym-treadmill",.9,1.25,1.4],["gym-strength-rack",1.6,1.05,.6],["gym-strength-pad",1.3,.035,1.4],
 ["gym-yoga",1.15,.035,1.9],["gym-lockers",1.5,2,.55],["gym-bench",1.35,.45,.55],["gym-water",.55,1.25,.55],
] as const;
const EPS=1e-6;
const equal=(a:number,b:number,msg:string)=>assert.ok(Math.abs(a-b)<EPS,msg+": "+a+" ≠ "+b);
function dispose(holder:THREE.Group,materials:THREE.Material[]){for(const c of holder.children)(c as THREE.Mesh).geometry.dispose();materials.forEach(m=>m.dispose());}
test("all seven equipment geometries stay exactly in approved footprint; indexed colour batching succeeds",()=>{
 const counts=new Map<string,number>();
 for(const [id,w,h,d] of equipment){
  const holder=new THREE.Group(),materials=buildGymEquipment(holder,id,w,h,d);holder.updateMatrixWorld(true);
  assert.ok(holder.children.length>1);assert.equal(new Set(materials).size,materials.length);
  const bounds=new THREE.Box3().setFromObject(holder);const size=bounds.getSize(new THREE.Vector3());
  equal(size.x,w,id+" width");equal(size.y,h,id+" height");equal(size.z,d,id+" depth");
  equal(bounds.min.x,-w/2,id+" left");equal(bounds.max.x,w/2,id+" right");
  equal(bounds.min.y,0,id+" grounded");equal(bounds.min.z,-d/2,id+" rear");equal(bounds.max.z,d/2,id+" front");
  let triangles=0;
  const copy=holder.children.map(part=>{
   assert.ok(part instanceof THREE.Mesh);const g:THREE.BufferGeometry=part.geometry;
   assert.ok(g.index);assert.equal(Object.keys(g.attributes).sort().join(","),"normal,position,uv");
   assert.ok(part.material instanceof THREE.MeshStandardMaterial&&materials.includes(part.material));
   for(const a of Object.values(g.attributes))assert.ok(Array.from(a.array).every(Number.isFinite),id+" finite attributes");
   assert.ok(part.castShadow&&part.receiveShadow);
   triangles+=g.index!.count/3;part.updateMatrix();
   const v=g.clone().applyMatrix4(part.matrix);
   const rgb=part.material.color,colors=new Float32Array(v.getAttribute("position").count*3);
   for(let i=0;i<colors.length;i+=3){colors[i]=rgb.r;colors[i+1]=rgb.g;colors[i+2]=rgb.b;}
   v.setAttribute("color",new THREE.BufferAttribute(colors,3));return v;
  });
  const merged=mergeGeometries(copy,false);assert.ok(merged,id+" merge");assert.equal(merged.index!.count/3,triangles);
  counts.set(id,triangles);copy.forEach(g=>g.dispose());merged.dispose();dispose(holder,materials);
 }
 // Sample nine placements: two treadmills, two yoga mats, five others.
 const total=[...counts.values()].reduce((a,b)=>a+b,0)+counts.get("gym-treadmill")!+counts.get("gym-yoga")!;
 console.log("gym triangle budget",Object.fromEntries(counts),"nine placements",total);
 assert.ok(total<12000,"nine-item triangle budget exceeded");
});
test("walking, stretching and sitting supports have exact flat calibrated height and no center obstacle",()=>{
 for(const [id,w,h,d] of equipment){
  const top=({"gym-treadmill":.13,"gym-strength-pad":.035,"gym-yoga":.035,"gym-bench":.45} as Record<string,number>)[id];
  if(top===undefined)continue;
  const holder=new THREE.Group(),materials=buildGymEquipment(holder,id,w,h,d);holder.updateMatrixWorld(true);
  const coords=id==="gym-treadmill"?[-.25,0,.25].flatMap(x=>[-.45,-.1,.16].map(z=>[x,z])):[-.22,0,.22].flatMap(x=>[-.1,0,.1].map(z=>[x,z]));
  for(const [x,z] of coords){
   const hits=new THREE.Raycaster(new THREE.Vector3(x!,2,z!),new THREE.Vector3(0,-1,0),0,2).intersectObjects(holder.children);
   assert.ok(hits.length,id+" support missing");equal(hits[0]!.point.y,top,id+" clear support");
  }
  dispose(holder,materials);
 }
});
test("unknown or modified equipment dimensions fail before creating geometry",()=>{
 const holder=new THREE.Group();
 assert.throws(()=>buildGymEquipment(holder,"unknown",1,1,1));
 assert.throws(()=>buildGymEquipment(holder,"gym-treadmill",.9,1.24,1.4));
 assert.equal(holder.children.length,0);
});
