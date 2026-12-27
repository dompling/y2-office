import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
const {movePiece,previewChange,inspect}=await import("../../client/src/world/editor/placementPreview.ts");
const {studioSizes}=await import("../../server/src/world/dimensions.ts");
const {furnish}=await import("../../client/src/world/furniture/catalog.ts");
hooks.deregister();
function setup(){
  const plan=grovePlan(),session=workshop();
  const room=session.edit(session.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  const base=session.edit(room,furnish(plan,plan.levels[0],{source:"studio",id:"day-bed",size:studioSizes["day-bed"],version:1},[2000,10000],0));
  const sim=life(inspect(base));
  for(const p of sim.people)sim.direct(p.id,"接管");
  const floor=()=>previewChange(base,[{type:"finish",level:"L0",finish:"stone"}]).preview;
  return {base,session,sim,floor};
}
test("a finish preserves sleep, time, held residents and lease revision",()=>{
  const {sim,floor,base}=setup();
  sim.direct(0,"小睡");sim.tick(14);
  const p=sim.people[0],old=p.claim,at=p.at.slice(),before=sim.snapshot(0),remaining=p.remaining;
  assert.equal(p.status,"睡眠");
  sim.relayout(floor(),()=>{});
  assert.notEqual(p.claim,old);assert.equal(p.claim.revision,base.revision+1);
  assert.equal(p.remaining,remaining);assert.equal(p.status,"睡眠");
  assert.equal(sim.people[1].hold,true);assert.deepEqual(p.at,at);
  assert.deepEqual(sim.snapshot(0),before);
  assert.throws(()=>sim.relayout(floor(),()=>{}),/版本/);
  sim.close();
});
test("moving occupied bed puts sleeper at its previous free approach and releases it",()=>{
  const {sim,base,session}=setup();
  sim.direct(0,"小睡");sim.tick(14);
  const p=sim.people[0],exit=p.target.approach;
  const change=movePiece(base,0,p.target.item,[4500,11000]);
  sim.relayout(change.preview,()=>session.edit(base,change.commands));
  assert.equal(sim.reservations(),0);
  assert.deepEqual(p.at,[exit[0],exit[2]]);assert.equal(p.status,"空闲");
  sim.direct(0,"小睡");sim.tick(6);
  assert.equal(p.status,"睡眠");assert.deepEqual(p.at,[4.5,11]);sim.close();
});
test("blocked resident and failed editor commit leave all old handles intact",()=>{
  const {sim,base,floor}=setup();
  sim.direct(0,"小睡");sim.tick(14);
  const p=sim.people[0],old=p.claim;
  let writes=0;
  const blocked=movePiece(base,0,p.target.item,[2000,11000]);
  assert.throws(()=>sim.relayout(blocked.preview,()=>writes++),/挡住/);
  assert.equal(writes,0);
  assert.throws(()=>sim.relayout(floor(),()=>{throw Error("stale");}),/stale/);
  assert.equal(p.claim,old);assert.equal(sim.reservations(),1);
  sim.direct(0,"接管");assert.equal(sim.reservations(),0);sim.close();
});
test("stair traversal retains direction and reaches the upper meeting seat",()=>{
  const {sim,floor}=setup();
  sim.direct(0,"社交");
  const p=sim.people[0];
  for(let i=0;i<200&&p.status!=="楼梯";i++)sim.tick(.1);
  assert.equal(p.status,"楼梯");const remaining=p.remaining;
  sim.relayout(floor(),()=>{});assert.equal(p.remaining,remaining);
  for(let i=0;i<200&&p.status!=="交谈";i++)sim.tick(.1);
  assert.equal(p.status,"交谈");assert.equal(p.floor,1);sim.close();
});
test("one active shift survives remodeling with a single payout",()=>{
  const {sim,floor}=setup();sim.commute(0);sim.tick(10);
  assert.equal(sim.people[0].status,"值班");
  sim.relayout(floor(),()=>{});sim.tick(28);
  assert.equal(sim.book.balance,70);assert.equal(sim.people[0].trip,undefined);
  assert.equal(sim.commute(0),"今天已值班");sim.close();
});
test("a resident walking to bed follows the new approach, not the removed route",()=>{
  const {sim,base}=setup();
  sim.direct(0,"小睡");sim.tick(.4);
  const p=sim.people[0],at=p.at.slice(),old=p.target;
  const change=movePiece(base,0,old.item,[4500,11000]);
  sim.relayout(change.preview,()=>{});
  assert.deepEqual(p.at,at);assert.notDeepEqual(p.target.approach,old.approach);
  assert.deepEqual(p.path.at(-1),[4.5,11.95]);
  sim.tick(13);assert.equal(p.status,"睡眠");assert.deepEqual(p.at,[4.5,11]);
  sim.close();
});
test("both cushions transfer together while sleeping and release together on a move",()=>{
  const plan=grovePlan(),session=workshop();
  const base=session.edit(session.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  const sim=life(inspect(base));for(const p of sim.people)sim.direct(p.id,"接管");
  sim.direct(0,"小睡");sim.tick(19);
  const p=sim.people[0];assert.equal(p.status,"睡眠");
  const change=previewChange(base,[{type:"finish",level:"L1",finish:"stone"}]);
  let next;
  sim.relayout(change.preview,()=>{next=session.edit(base,change.commands);});
  assert.equal(sim.reservations(),2);assert.equal(p.nap.revision,next.revision);
  const moved=movePiece(next,1,p.target.item,[2500,8500]);
  sim.relayout(moved.preview,()=>session.edit(next,moved.commands));
  assert.equal(p.nap,undefined);assert.equal(sim.reservations(),0);assert.equal(p.floor,1);
  sim.close();
});
