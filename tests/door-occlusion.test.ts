import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {DoorOcclusionCandidates} from "../client/src/engine/doorOcclusion";
import {buildExpansionPortal} from "../client/src/world/runtime/gymDoorGeometry";

const direction=new THREE.Vector3(0,0,1);
function ray(origin:THREE.Vector3,meshes:THREE.Mesh[],distance=3){
  const r=new THREE.Raycaster(origin,direction,0,distance);
  return r.intersectObjects(meshes,false);
}
const owner=(o:THREE.Object3D)=>{for(let p:THREE.Object3D|null=o;p;p=p.parent)if(p.name.startsWith("expansion-door-"))return p.name;return "";};
function dispose(root:THREE.Object3D){
  const materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>();
  root.traverse(n=>{if(n instanceof THREE.Mesh){geometries.add(n.geometry);for(const m of Array.isArray(n.material)?n.material:[n.material])materials.add(m);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
}
test("actual hinged doors: broad phase appends only dynamic leaves; stationary camera ray hits closed door and clears on open",()=>{
  const a=buildExpansionPortal("cardroom",0),b=buildExpansionPortal("gym",0),root=new THREE.Group();root.add(a.root,b.root);
  const portals=new Map([["cardroom",a],["gym",b]]);
  const dynamic=new DoorOcclusionCandidates(portals),before=dynamic.version;
  const origin=new THREE.Vector3(-7.075,.8,6.31),staticMesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const results=[staticMesh],actual=dynamic.appendCandidatesInto(origin,direction,3,results);
  assert.equal(actual,results);assert.equal(actual[0],staticMesh);assert.ok(actual.length>1);
  assert.ok(actual.slice(1).every(m=>owner(m)==="expansion-door-gym"&&m.parent?.name.startsWith("door-leaf-")));
  const hits=ray(origin,actual.slice(1));assert.ok(hits.length>0);
  assert.ok(hits.every(h=>owner(h.object)==="expansion-door-gym"));
  const mats=new Map<THREE.Mesh,THREE.Material|THREE.Material[]>(),props=new Map<THREE.Material,readonly unknown[]>();
  root.traverse(o=>{if(o instanceof THREE.Mesh){mats.set(o,o.material);for(const m of Array.isArray(o.material)?o.material:[o.material])props.set(m,[m.opacity,m.transparent,m.depthWrite,m.depthTest,m.side]);}});
  b.setOpenness(1);assert.ok(dynamic.version>before);const openVersion=dynamic.version;
  const opened=dynamic.appendCandidatesInto(origin,direction,3,[]);
  assert.equal(ray(origin,opened).length,0);assert.equal(dynamic.version,openVersion);
  // Registration and detection never alter materials (including transparent
  // pane opacity); the actual fade controller owns its own isolated copies.
  for(const [m,mat] of mats)assert.equal(m.material,mat);
  for(const [m,p] of props)assert.deepEqual([m.opacity,m.transparent,m.depthWrite,m.depthTest,m.side],p);
  assert.equal(dynamic.appendCandidatesInto(new THREE.Vector3(30,1,6.31),direction,3,[]).length,0);
  assert.equal(dynamic.appendCandidatesInto(origin,direction,.05,[]).length,0);
  dispose(root);dispose(staticMesh);
});
test("late registration, hidden ancestor/floor, leaf visibility, and removal advance revision; no frame candidates",()=>{
  const portal=buildExpansionPortal("gym",0),parent=new THREE.Group(),map=new Map<string,typeof portal>();
  const p=new DoorOcclusionCandidates(map),origin=new THREE.Vector3(-7.075,1.8,6.31);
  assert.equal(p.version,0);assert.deepEqual(p.appendCandidatesInto(origin,direction,3,[]),[]);
  parent.add(portal.root);map.set("gym",portal);const added=p.version;assert.ok(added>0);
  const result=p.appendCandidatesInto(origin,direction,3,[]);assert.ok(result.length>0);
  assert.ok(!result.some(o=>o.parent===portal.frame));assert.equal(new Set(result).size,result.length);
  const first=result[0]!;first.visible=false;const meshChange=p.version;assert.ok(meshChange>added);
  assert.ok(!p.appendCandidatesInto(origin,direction,3,[]).includes(first));
  parent.visible=false;const hidden=p.version;assert.ok(hidden>meshChange);
  assert.equal(p.appendCandidatesInto(origin,direction,3,[]).length,0);
  parent.visible=true;assert.ok(p.version>hidden);
  map.delete("gym");assert.equal(p.appendCandidatesInto(origin,direction,3,[]).length,0);
  dispose(parent);
});

test("same real hinge is one visual obstacle, other leaf/portal frame excluded",()=>{
 const a=buildExpansionPortal("cardroom",0),b=buildExpansionPortal("gym",0),c=new DoorOcclusionCandidates(new Map([["cardroom",a],["gym",b]]));
 void c.version;
 const part=a.leaves[0]!.children.find(n=>n instanceof THREE.Mesh) as THREE.Mesh;
 const hits=new Set([part]);c.expandHitInto(part,hits);
 assert.ok(hits.size>1);assert.ok([...hits].every(m=>m.parent===a.leaves[0]));assert.ok(![...hits].some(m=>m.parent===a.leaves[1]||m.parent===b.leaves[0]));
});

test("part-local filter matches exhaustive actual triangle hits across hinge angles and reduces candidates",()=>{
 const a=buildExpansionPortal("cardroom",0),b=buildExpansionPortal("gym",0),c=new DoorOcclusionCandidates(new Map([["cardroom",a],["gym",b]]));
 const exhaustive=[...a.leaves,...b.leaves].flatMap(l=>l.children.filter((x):x is THREE.Mesh=>x instanceof THREE.Mesh));
 let total=0,filtered=0;
 for(const open of [0,.12,.32,.55,.81,1]){a.setOpenness(open);b.setOpenness(open);a.root.updateMatrixWorld(true);b.root.updateMatrixWorld(true);void c.version;
  for(const x of [-7.54,-7.25,-7.075,-6.78,-6.54,-.9,-.3,0,.3,.9])for(const y of [.14,.75,1.05,1.63,2.28]){
   const start=new THREE.Vector3(x,y,5.8),dir=new THREE.Vector3(.08,0,1).normalize(),length=3;
   const ref=new THREE.Raycaster(start,dir,.05,length).intersectObjects(exhaustive,false);
   const picks=c.appendCandidatesInto(start,dir,length,[]),got=new THREE.Raycaster(start,dir,.05,length).intersectObjects(picks,false);
   assert.deepEqual(got.map(h=>[h.object.uuid,Math.round(h.distance*1e6)]),ref.map(h=>[h.object.uuid,Math.round(h.distance*1e6)]));
   filtered+=picks.length;total+=exhaustive.length;
  }
 }
 assert.ok(filtered<total*.20,{total,filtered} as any);console.log("door exact ray candidates",filtered,"/",total);
});
