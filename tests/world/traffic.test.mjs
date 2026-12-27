import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
const {clears,walk,obstacles,standingSpot}=await import("../../client/src/world/life/traffic.ts");
hooks.deregister();
function house(){
  const s=workshop(),plan=grovePlan();
  s.edit(s.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  return prepareBuilding(plan,s.prepare().preview);
}
test("sweep checks the whole step, not just the destination",()=>{
  assert.equal(clears([0,0],[2,0],[1,.39]),false);
  assert.equal(clears([0,0],[2,0],[1,.41]),true);
  assert.equal(clears([1,1],[1,1],[1,1]),false);
});
test("two opposing walkers pass a narrow doorway without crossing walls or one another",()=>{
  const free=(x,z)=>Math.abs(x)<3&&Math.abs(z)<1.5&&(Math.abs(x)>.32||Math.abs(z)<.18);
  const people=[{id:0,at:[-2,0],path:[[2,0]],floor:0},{id:1,at:[2,0],path:[[-2,0]],floor:0}];
  for(let i=0;i<300;i++){
    for(const p of people){
      const at=[...p.at];
      walk(p,obstacles(p,people),.0775,i*.05,free);
      assert.ok(Math.hypot(at[0]-p.at[0],at[1]-p.at[1])<.078);
      assert.ok(free(...p.at));
      assert.ok(clears(at,p.at,people[1-p.id].at));
    }
    if(people.every(p=>!p.path.length))break;
  }
  assert.deepEqual(people.map(p=>p.at),[[2,0],[-2,0]]);
});
test("separate floors and offsite trips do not obstruct paths, stairs reserve both landings",()=>{
  const v=house(),sim=life(v),[p,q]=sim.people;
  q.floor=1;q.at=p.at;assert.deepEqual(obstacles(p,[p,q],v.flight),[]);
  q.floor=0;q.trip={phase:"值班"};assert.deepEqual(obstacles(p,[p,q],v.flight),[]);
  delete q.trip;q.status="楼梯";assert.deepEqual(obstacles(p,[p,q],v.flight),[v.flight.low]);
  p.floor=1;assert.deepEqual(obstacles(p,[p,q],v.flight),[v.flight.high]);sim.close();
});
test("return spot stays on the accessible side of a wall and avoids an occupied door",()=>{
  const free=(x,z)=>x<=.18&&Math.abs(z)<=1;
  const at=standingSpot([0,0],[[0,0]],free);
  assert.ok(free(...at)&&Math.hypot(...at)>=.4);
  assert.equal(standingSpot([0,0],[[0,0]],(x,z)=>Math.abs(x)<.1&&Math.abs(z)<.1),undefined);
});
for(const [seconds,dt] of [[180,.1],[480,.05]])test("seven residents keep moving and separate for "+seconds+" seconds",()=>{
  const v=house(),sim=life(v);
  const occupied=sim.people.map(()=>0),stairs=new Set();
  let collisions=0;
  for(let i=0;i<seconds/dt;i++){
    sim.tick(dt);
    assert.ok(sim.people.filter(p=>p.status==="楼梯").length<=1);
    for(const a of sim.people){
      if(a.status==="楼梯"){stairs.add(a.floor);continue;}
      if(a.claim?.occupied)occupied[a.id]++;
      else assert.ok(v.navigation.free(a.floor,...a.at));
      for(const b of sim.people){
        if(b.id<=a.id||a.floor!==b.floor||b.status==="楼梯")continue;
        if(Math.hypot(a.at[0]-b.at[0],a.at[1]-b.at[1])<.4-1e-8)collisions++;
      }
    }
  }
  assert.equal(collisions,0);
  assert.equal(stairs.size,2);
  assert.ok(occupied.every(n=>n*dt>=seconds*.2),"no resident can spend the run stuck in a queue");
  sim.close();
});
test("an expired stair reservation returns to the landing and releases the queue",()=>{
  const v=house(),sim=life(v),p=sim.people[0];
  for(const q of sim.people)sim.direct(q.id,"接管");
  sim.direct(0,"社交");
  for(let i=0;i<200&&p.status!=="楼梯";i++)sim.tick(.1);
  assert.equal(p.status,"楼梯");sim.tick(1);
  p.claim.expires=0;sim.tick(.1);
  assert.equal(sim.reservations(),0);
  assert.deepEqual(p.at,v.flight.low);assert.ok(v.navigation.free(p.floor,...p.at));
  sim.direct(0,"社交");sim.tick(4);assert.equal(p.floor,1);sim.close();
});
