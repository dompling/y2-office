import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
hooks.deregister();
function house(){
  const s=workshop(),plan=grovePlan();
  s.edit(s.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  return prepareBuilding(plan,s.prepare().preview);
}
test("seven residents go to both floors, eating and socializing only after arriving",()=>{
  const sim=life(house()),events=new Set();
  const initial=sim.people[1].levels.饱腹;
  sim.tick(1);assert.ok(sim.people[1].levels.饱腹<initial);
  for(let i=0;i<110;i++){
    sim.tick(.5);
    const reserved=new Set();let crossing=0;
    for(const p of sim.people){
      if(p.status==="楼梯")crossing++;
      if(p.target){
        const id=p.target.item+"/"+p.target.id;
        assert.ok(!reserved.has(id));reserved.add(id);
      }
      if(p.claim?.occupied){assert.equal(p.floor,p.target.floor);events.add(p.status);}
    }
    assert.ok(crossing<=1);
  }
  for(const k of ["休息","用餐","交谈","工作"])assert.ok(events.has(k),k);
  assert.ok(sim.people[1].levels.饱腹>initial);
  sim.close();assert.equal(sim.reservations(),0);
});
test("takeover releases a claim, pauses the resident and allows autonomous resumption",()=>{
  const sim=life(house());sim.tick(.1);assert.equal(sim.reservations(),1);
  sim.direct(0,"接管");assert.equal(sim.reservations(),0);
  const at=sim.people[0].at.slice();sim.tick(5);
  assert.equal(sim.people[0].status,"接管");assert.deepEqual(sim.people[0].at,at);
  sim.direct(0,"自主");sim.tick(.1);assert.notEqual(sim.people[0].status,"接管");
});
test("offline time caps at 120 minutes and no stale seats, paths or real messages are replayed",()=>{
  const v=house(),sim=life(v);sim.tick(2);
  const save=sim.snapshot(1000);
  const next=life(v,save,1000+86400000);
  assert.equal(next.time(),save.minutes+120);assert.equal(next.reservations(),0);
  assert.ok(next.people.every(p=>p.status==="空闲"&&p.path.length===0));
  assert.equal(next.log.length,1);
  assert.equal(life(v,{...save,version:9},0).time(),480);
});
