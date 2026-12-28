import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {openAuthoredDoor} from "../client/src/world/runtime/expansionGeometry";
import {openAuthoredGymDoor,buildExpansionPortal,gymPortalBounds} from "../client/src/world/runtime/gymDoorGeometry";

async function authored(){
 const b=readFileSync(new URL("../client/src/assets/y2-office.glb",import.meta.url)),end=20+b.readUInt32LE(12);
 const d=JSON.parse(b.subarray(20,end).toString());
 // Remove texture references only because this Node fixture has no browser
 // image decoder. All real geometry, hierarchy and transforms are unchanged.
 d.materials=d.materials.map(({name}:{name:string})=>({name}));
 const json=Buffer.alloc(end-20,32),stripped=Buffer.from(JSON.stringify(d));
 assert.ok(stripped.length<=json.length);stripped.copy(json);json.copy(b,20);
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(b).buffer,"");
 scene.updateMatrixWorld(true);return scene;
}
function count(root:THREE.Object3D,x:number,y:number,length=.7){
 const sides=new Map<THREE.Material,THREE.Side>();
 root.traverse(n=>{if(n instanceof THREE.Mesh)for(const m of Array.isArray(n.material)?n.material:[n.material]){if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}}});
 try{return new THREE.Raycaster(new THREE.Vector3(x,y,6.31),new THREE.Vector3(0,0,1),0,length).intersectObject(root,true).length;}
 finally{for(const [m,s] of sides)m.side=s;}
}
function dispose(root:THREE.Object3D){
 const materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>();
 root.traverse(n=>{if(n instanceof THREE.Mesh){geometries.add(n.geometry);for(const m of Array.isArray(n.material)?n.material:[n.material])materials.add(m);}});
 for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
}
test("actual authored office GLB: center doorway stays open, west 1.15m passage cleared and artwork/upper walls unchanged",async()=>{
 const scene=await authored();const center=openAuthoredDoor(scene);
 assert.ok(center.after.every(n=>n===0));const before=new Map<THREE.Mesh,THREE.BufferGeometry>();
 scene.traverse(o=>{if(o instanceof THREE.Mesh)before.set(o,o.geometry);});
 const art=scene.getObjectByName("custom_Print_01__Alpine") as THREE.Mesh;
 assert.ok(art instanceof THREE.Mesh);
 const artBox=new THREE.Box3().setFromObject(art);
 assert.ok(artBox.min.x>gymPortalBounds.x1);
 const proof=openAuthoredGymDoor(scene);
 assert.equal(proof.before.length,42);assert.ok(proof.before.every(n=>n>0));assert.ok(proof.after.every(n=>n===0));
 assert.deepEqual(proof.outsideBefore,proof.outsideAfter);
 const modified=[...before].filter(([o,g])=>o.geometry!==g).map(([o])=>o.name).sort();
 assert.deepEqual(modified,proof.changed.slice().sort());assert.equal(art.geometry,before.get(art));
 assert.equal(count(scene,-7.075,1.1),0);assert.equal(count(scene,0,1.1),0);assert.ok(count(scene,-6.4,2.1)>0);
 assert.ok(count(scene,-7.075,5.5)>0);
 console.log("actual GLB: west rays before/after",proof.before,proof.after,"outside",proof.outsideAfter,"changed",proof.changed);
 dispose(scene);
});
test("failed physical proof preserves every original mesh geometry",async()=>{
 const scene=await authored(),blocked=new THREE.Mesh(new THREE.BoxGeometry(.2,.6,.08),new THREE.MeshStandardMaterial());
 blocked.position.set(-7.075,1.1,6.61);scene.add(blocked);scene.updateMatrixWorld(true);
 const before=new Map<THREE.Mesh,THREE.BufferGeometry>();scene.traverse(n=>{if(n instanceof THREE.Mesh)before.set(n,n.geometry);});
 assert.throws(()=>openAuthoredGymDoor(scene),/穿透认证失败/);
 for(const [o,g] of before)assert.equal(o.geometry,g);
 dispose(scene);
});
test("both portals have real hinged opening, clear center lane and outside-only frames",()=>{
 for(const id of ["cardroom","gym"] as const){
  const d=buildExpansionPortal(id,0),center=d.root.position.x;
  const offsets=id==="gym"?[-.18,0,.18]:[-.7,-.25,.25,.7],half=id==="gym"?.575:1.1;
  assert.equal(d.leaves.length,id==="gym"?1:2);
  for(const x of offsets)for(const y of [.25,1.1,1.8])assert.ok(count(d.root,center+x,y,2)>0,id+" closed pane");
  const local=d.leaves.map(h=>h.position.clone());d.setOpenness(.5);
  const swingBoxes=d.leaves.map(h=>new THREE.Box3().setFromObject(h));
  assert.ok(swingBoxes.every(b=>b.min.z>6.54&&b.max.z>6.9),"outward only");
  d.setOpenness(1);for(const [i,h] of d.leaves.entries())assert.ok(h.position.equals(local[i]!));
  for(const x of offsets)for(const y of [.25,1.1,1.8])assert.equal(count(d.root,center+x,y,2),0,id+" clear open center");
  for(const jamb of d.frame.children.filter(n=>n.name==="portal-jamb")){
    const b=new THREE.Box3().setFromObject(jamb);assert.ok(b.max.x<=center-half+1e-6||b.min.x>=center+half-1e-6);
  }
  const openBoxes=d.leaves.map(h=>new THREE.Box3().setFromObject(h));
  console.log(id,"open leaves bbox",openBoxes.map(b=>[b.min.toArray(),b.max.toArray()]));
  d.setOpenness(0);assert.ok(d.leaves.every(h=>Math.abs(h.rotation.y)<1e-9));dispose(d.root);
 }
});
