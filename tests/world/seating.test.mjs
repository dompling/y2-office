import {test} from "node:test";
import assert from "node:assert/strict";
import {Raycaster,Vector3} from "three";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,draw,sample,walker}=await import("../../client/src/world/editor/room.ts");
const {catalog,furnish}=await import("../../client/src/world/furniture/catalog.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
const {seating}=await import("../../client/src/world/runtime/seats.ts");
const {route}=await import("../../client/src/world/runtime/route.ts");
hooks.deregister();
function setup(yaw=0){
  const s=workshop(),edit=op=>s.edit(s.read(),op);
  const plan=()=>s.read().blueprint;
  edit(sample());edit(draw(plan().levels[0],"erase",[4000,2500]));
  edit(furnish(plan(),plan().levels[0],catalog.find(k=>k.asset.id==="loungesofa").asset,[4000,2500],yaw));
  return prepareBuilding(plan(),s.prepare().preview);
}
test("two actors claim separate cushions, stale and expired handles cannot take seats",()=>{
  const {parcel}=setup(),book=seating(parcel),[left,right]=parcel.slots;
  const a=book.reserve("a",left,parcel.revision,0);
  assert.ok(a);assert.equal(book.reserve("b",left,parcel.revision,5),undefined);
  assert.equal(book.reserve("b",right,parcel.revision-1,5),undefined);
  const b=book.reserve("b",right,parcel.revision,5);assert.ok(book.sit(b,6));
  assert.equal(book.sit(a,30001),false);
  const c=book.reserve("c",left,parcel.revision,31000);assert.ok(c);
  assert.equal(book.release(a),false);assert.equal(book.count(),2);
  book.close();assert.equal(book.count(),0);assert.equal(book.sit(c,31001),false);
});
test("mesh rays at rotated support points hit the actual sofa, without fixture proxies",()=>{
  for(const angle of [0,90,180,270]){
    const v=setup(angle),m=buildScene(v,v.outlines[0]);m.scene.updateMatrixWorld(true);
    for(const slot of v.parcel.slots){
      const [x,y,z]=slot.support;
      const r=new Raycaster(new Vector3(x,1.2,z),new Vector3(0,-1,0),0,1.2);
      const hit=r.intersectObjects(m.scene.children,true)[0];
      assert.equal(hit.object.parent.userData.item,slot.item);assert.ok(Math.abs(hit.point.y-y)<.002);
    }
    m.dispose();
  }
});
test("click route reaches the chosen seat, manual input cancels and stand releases",()=>{
  const v=setup(),book=seating(v.parcel),a=walker(v,book,"a"),b=walker(v,book,"b");
  const [left,right]=v.parcel.slots;
  assert.ok(a.goToSeat(left.item,3.6,2.5));assert.ok(b.goToSeat(right.item,3.6,2.5));
  assert.equal(book.count(),2);
  b.move(.1,0);assert.equal(book.count(),1);assert.equal(b.walkingToSeat(),false);
  for(let i=0;i<100;i++)a.advance(.05);
  assert.ok(a.pose().seated);assert.equal(a.pose().x,3.6);a.interact();assert.equal(book.count(),0);
  a.goToSeat(right.item,4.4,2.5);a.dispose();assert.equal(book.count(),0);
});
test("route samples obstacles between endpoints and cannot cross a sealed wall",()=>{
  const open=(x,z)=>x>=0&&x<=4&&z>=0&&z<=4&&(Math.abs(x-2)>.2||z>3);
  const path=route([1,1],[3,1],open);assert.ok(path.some(([,z])=>z>3));
  assert.equal(route([1,1],[3,1],(x,z)=>open(x,z)&&z<3),null);
});
