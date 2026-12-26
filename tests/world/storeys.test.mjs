import {test} from "node:test";
import assert from "node:assert/strict";
import {Raycaster,Vector3} from "three";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,draw,sample,walker}=await import("../../client/src/world/editor/room.ts");
const {copyStorey,prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
hooks.deregister();

function house(axis="x"){
  const session=workshop(),edit=op=>session.edit(session.read(),op);
  const read=()=>session.read().blueprint;
  const level=n=>read().levels[n];
  const tap=(n,...args)=>edit(draw(level(n),...args));
  const check=()=>prepareBuilding(read(),session.prepare().preview);
  if(axis==="x")edit(sample());
  else{
    const ps=[[1000,0],[7000,0],[7000,5500],[1000,5500]];
    ps.forEach((p,i)=>tap(0,"wall",ps[(i+1)%4],p));
    tap(0,"door",[4000,5500]);
  }
  edit(copyStorey(level(0)));
  edit([{type:"stair",level:"L0",stair:{axis,at:axis==="x"?[4000,1700]:[4000,2800]}}]);
  return {read,edit,level,tap,check};
}

test("copy preserves windows, drops exterior doors and gives independent IDs",()=>{
  const h=house();
  assert.deepEqual(h.level(1).openings.map(o=>o.type),["window"]);
  assert.equal(h.level(1).items.length,0);
  h.tap(1,"chair",[4000,2500]);
  const p=h.check();
  assert.equal(p.parcel.slots.length,2);
  assert.notEqual(p.parcel.slots[0].item,p.parcel.slots[1].item);
  assert.equal(p.parcel.slots[1].support[1],3.45);
  assert.equal(p.navigation.free(1,4,6),false);
  assert.equal(p.navigation.free(1,4,1.7),false);
  assert.equal(p.navigation.free(0,4,6),true);
});
test("walking reaches the lower landing, climbs progressively, returns and respects guard rails",()=>{
  const h=house("z"),p=walker(h.check());
  p.interact();assert.equal(p.climbing(),false);
  p.move(1,0);assert.ok(p.stairReady());
  p.interact();p.advance(1.3);
  assert.ok(Math.abs(p.pose().y-3.08)<.001);
  const middle=p.pose();p.move(2,Math.PI);p.interact();assert.deepEqual(p.pose(),middle);
  p.advance(1.3);assert.equal(p.floor(),1);assert.ok(p.stairReady());
  p.move(-2,0);assert.ok(p.pose().z<=.801);
  p.interact();p.advance(3);assert.equal(p.floor(),0);
  assert.equal(p.pose().z,5);
});
test("upper furniture cannot be used from the ground and standing retains elevation",()=>{
  const h=house("z");
  h.tap(1,"chair",[5500,1000],undefined,270);
  const w=walker(h.check());w.move(1,0);w.interact();w.advance(3);
  w.move(.8,-Math.PI/2);w.move(.4,-Math.PI/2);w.interact();assert.ok(w.pose().seated);
  w.interact();assert.equal(w.pose().y,4.58);
});
test("upper slab is cut to the flight, covered by a flat roof",()=>{
  const v=house().check(),m=buildScene(v,v.outlines[0]);
  m.scene.updateMatrixWorld(true);
  function hit(x,z,y,name){
    const r=new Raycaster(new Vector3(x,y,z),new Vector3(0,-1,0),0,1);
    return r.intersectObjects(m.scene.children,true).some(h=>h.object.name===name);
  }
  assert.equal(hit(4,1.7,3.5,"deck"),false);
  assert.ok(hit(4,3,3.5,"deck"));assert.ok(hit(4,1.7,6.5,"roof"));
  m.dispose();
});
test("missing stair, unsafe furniture, exterior door and isolated room block walk mode",()=>{
  const h=house();
  h.edit([{type:"stair",level:"L0",stair:null}]);assert.throws(h.check,/楼梯/);h.edit("undo");
  h.tap(1,"chair",[2500,1500]);assert.throws(h.check,/家具/);h.edit("undo");
  h.tap(1,"door",[4000,5000]);assert.throws(h.check,/外墙/);h.edit("undo");
  h.tap(1,"wall",[7000,3500],[1000,3500]);assert.throws(h.check,/不可达/);
  h.tap(1,"door",[4000,3500]);h.check();
});
test("undo restores deleted upper floor, furniture, stair and floor holes atomically",()=>{
  const h=house();h.tap(1,"chair",[3000,3500]);
  const before=h.read();
  h.edit([{type:"upper",level:"L0",floor:null}]);assert.equal(h.read().levels.length,1);
  assert.equal(h.read().stair,undefined);h.check();
  h.edit("undo");assert.deepEqual(h.read(),before);h.check();
  h.edit("redo");assert.equal(h.read().levels.length,1);
});
