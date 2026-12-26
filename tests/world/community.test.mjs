import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
const {ledger,settle}=await import("../../client/src/world/life/community.ts");
hooks.deregister();
function start(){
  const s=workshop(),plan=grovePlan();s.edit(s.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  const v=prepareBuilding(plan,s.prepare().preview),sim=life(v);
  for(let i=0;i<7;i++)sim.direct(i,"接管");
  return {sim,v};
}
test("work pays once only after arrival and a completed shift, survives reopening",()=>{
  const {sim,v}=start();sim.people[0].profile.job="工程师";
  assert.equal(sim.commute(0),"已安排");sim.tick(2);
  assert.equal(sim.people[0].trip.to,"研究所");assert.equal(sim.book.balance,40);
  sim.tick(8);assert.equal(sim.people[0].status,"值班");assert.equal(sim.book.balance,40);
  sim.tick(23);assert.equal(sim.book.balance,70);
  sim.tick(6);assert.equal(sim.people[0].trip,undefined);
  const restored=life(v,sim.snapshot(100),100);
  assert.equal(restored.commute(0),"今天已值班");assert.equal(restored.book.balance,70);
  restored.buyMeal(0);restored.buyMeal(0);assert.equal(restored.book.balance,62);
});
test("manual interruption and offline time never grant wages",()=>{
  const {sim,v}=start();sim.commute(0);sim.tick(15);
  const restore=life(v,sim.snapshot(0),50000000);
  assert.equal(restore.book.balance,40);
  sim.direct(0,"接管");sim.tick(35);assert.equal(sim.book.balance,40);
});
test("ledger rejects overdraft and historical events beyond the visible log",()=>{
  const book=ledger();
  for(let i=0;i<5;i++)assert.ok(settle(book,i,0,"meal"));
  assert.equal(settle(book,6,0,"meal"),false);
  for(let i=0;i<40;i++)assert.ok(settle(book,0,i,"shift"));
  assert.equal(book.events.length,20);assert.equal(settle(book,0,0,"shift"),false);
  assert.equal(book.balance,1200);
});
