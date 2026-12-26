import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
hooks.deregister();
function start(){
  const s=workshop(),plan=grovePlan();s.edit(s.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  const v=prepareBuilding(plan,s.prepare().preview),sim=life(v);
  for(let i=0;i<7;i++)sim.direct(i,"接管");
  return {sim,v};
}
import {sky} from "../../client/src/world/life/environment.ts";
test("daylight, seven-day seasons and winter precipitation",()=>{
  assert.equal(sky(359).night,true);assert.equal(sky(360).night,false);
  assert.equal(sky(1140).night,true);assert.equal(sky(1440).weather,"雨");
  assert.equal(sky(22*1440).weather,"雪");assert.equal(sky(28*1440).season,"春");
});
test("play needs takeover, shares cooldown and restores bond without changing routes",()=>{
  const {sim,v}=start();
  sim.direct(0,"自主");assert.match(sim.play(0),/接管/);
  sim.direct(0,"接管");sim.people[0].levels.社交=10;
  assert.match(sim.play(0),/开心/);assert.equal(sim.people[0].levels.社交,25);
  sim.pet.simple=true;
  const next=life(v,sim.snapshot(0),0);
  next.direct(1,"接管");assert.match(next.play(1),/休息/);
  assert.equal(next.pet.bond,5);assert.equal(next.pet.simple,true);
  for(let i=0;i<65;i++)next.tick(1);
  assert.match(next.play(1),/开心/);
});
