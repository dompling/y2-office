import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
const {actors,placement}=await import("../../client/src/world/life/actors.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
hooks.deregister();
function house(){
  const s=workshop(),plan=grovePlan();
  s.edit(s.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  return prepareBuilding(plan,s.prepare().preview);
}
test("cutaway hides roof and inactive furniture without mutating the walking scene",()=>{
  const v=house(),model=buildScene(v,[]),walk=buildScene(v,[]);
  const solids=JSON.stringify(v.parcel.solids);
  for(const floor of [0,1,0]){
    model.cutaway(floor);
    assert.equal(model.scene.getObjectByName("roof").visible,false);
    assert.equal(walk.scene.getObjectByName("roof").visible,true);
    for(const o of model.scene.children){
      if(o.userData.item)assert.equal(o.visible,o.userData.floor===floor);
      if(o.name==="wall"&&o.visible)assert.ok(o.scale.y<=.321);
    }
  }
  assert.equal(JSON.stringify(v.parcel.solids),solids);
  model.dispose();walk.dispose();
});
test("seven rigs follow both stairs and occupied seat transforms, never advance the clock",()=>{
  const sim=life(house()),cast=actors(sim);
  assert.equal(new Set(sim.people.map(p=>p.at.join())).size,7);
  const stairs=new Set(),actions=new Set();
  for(let i=0;i<950;i++){
    sim.tick(.1);
    const time=sim.time();
    for(const floor of [0,1]){
      cast.update(floor,0);
      for(const p of sim.people){
        const root=cast.group.children[p.id],{climb,seated,height}=placement(p);
        assert.equal(root.visible,p.floor===floor||climb);
        assert.deepEqual(root.position.toArray(),[p.at[0],height,p.at[1]]);
        if(climb&&height>0&&height<3)stairs.add(p.floor);
        if(seated){
          actions.add(p.status);
          assert.equal(root.rotation.y,seated.yaw);
          assert.ok(Math.abs(root.children[0].position.y+height-.075-seated.support[1])<1e-6);
        }
      }
    }
    assert.equal(sim.time(),time);
  }
  assert.equal(stairs.size,2);
  assert.equal(actions.size,4);
  cast.dispose();sim.close();
});
test("offsite commuters disappear and return without retaining old meshes",()=>{
  const sim=life(house()),cast=actors(sim);
  assert.equal(sim.commute(0),"已安排");sim.tick(2);cast.update(0,0);
  assert.equal(cast.group.children[0].visible,false);
  sim.tick(35);cast.update(0,0);assert.equal(cast.group.children[0].visible,true);
  let released=0;
  cast.group.children[0].children[0].children[0].geometry.addEventListener("dispose",()=>released++);
  cast.dispose();assert.equal(released,1);
  sim.close();
});
test("batched picking maps each visible figure to its resident after a floor switch",async()=>{
  const {Raycaster,Vector3}=await import("three");
  const sim=life(house()),cast=actors(sim);
  for(const floor of [0,1,0]){
    cast.update(floor,2);
    for(const p of sim.people){
      const ray=new Raycaster(new Vector3(p.at[0],8,p.at[1]),new Vector3(0,-1,0));
      const hit=ray.intersectObject(cast.batch,false)[0];
      if(floor===1)assert.equal(hit,undefined);
      else assert.equal(cast.owner(hit.instanceId),p.id);
    }
  }
  cast.dispose();sim.close();
});
test("nap claims both sofa cushions, blocks a second sleeper and releases on takeover",()=>{
  const sim=life(house()),cast=actors(sim);
  for(const p of sim.people)sim.direct(p.id,"接管");
  sim.direct(0,"小睡");sim.direct(1,"小睡");sim.tick(.2);
  const a=sim.people[0],b=sim.people[1];
  assert.equal(sim.reservations(),2);assert.ok(a.nap);assert.equal(b.target,null);
  for(let i=0;i<300&&a.status!=="睡眠";i++)sim.tick(.1);
  assert.equal(a.status,"睡眠");assert.ok(a.nap.occupied);assert.equal(a.floor,1);
  cast.update(1,0);
  assert.equal(cast.group.children[0].children[0].rotation.z,Math.PI/2);
  const before=a.levels.精力;sim.tick(1);assert.ok(a.levels.精力>before);
  sim.direct(0,"接管");assert.equal(sim.reservations(),0);
  sim.tick(3.2);assert.ok(b.nap);sim.close();cast.dispose();
});
test("meal props appear after seating and disappear on interruption",()=>{
  const sim=life(house()),cast=actors(sim);
  sim.direct(1,"饱腹");
  const p=sim.people[1],model=cast.group.children[1],spoon=model.getObjectByName("spoon");
  cast.update(0,1);assert.equal(spoon.visible,false);
  for(let i=0;i<180&&p.status!=="用餐";i++)sim.tick(.1);
  cast.update(0,1);assert.equal(spoon.visible,true);
  const y=spoon.position.y;sim.tick(.3);cast.update(0,1);
  assert.notEqual(spoon.position.y,y);
  sim.direct(1,"接管");cast.update(0,1);assert.equal(spoon.visible,false);
  assert.equal(model.getObjectByName("bowl").visible,false);
  sim.close();cast.dispose();
});

test("wardrobe swaps in place, sanitizes local saves and stays within the cast budget",()=>{
  const v=house(),sim=life(v),cast=actors(sim),p=sim.people[0];
  cast.update(0,0);
  const batch=cast.batch,initial=batch.instanceColor.array.slice(),n=batch.count;
  assert.equal(new Set(sim.people.map(p=>batch.instanceColor.getX(Array.from({length:n},(_,i)=>i).find(i=>cast.owner(i)===p.id)))).size,7);
  p.profile.look={coat:3,hair:2,face:1};
  cast.update(0,0);
  assert.equal(cast.batch,batch);
  assert.notDeepEqual(batch.instanceColor.array,initial);
  assert.equal(batch.count,n+1);
  assert.ok(batch.count*batch.geometry.index.count/3<=7*16*168);
  const snapshot=sim.snapshot(),restored=life(v,snapshot);
  assert.deepEqual(restored.people[0].profile.look,p.profile.look);
  snapshot.people[1].profile.look={hair:-1,coat:19,face:"1"};
  const other=life(v,snapshot);
  assert.deepEqual(other.people[1].profile.look,{hair:1,face:1,coat:1});
  delete p.profile.look;cast.update(0,0);
  assert.deepEqual(batch.instanceColor.array.slice(0,3*n),initial.slice(0,3*n));
  cast.dispose();sim.close();restored.close();other.close();
});

test("turn interpolation holds while paused and approaches a new heading over time",()=>{
  const sim=life(house()),cast=actors(sim),p=sim.people[0],root=cast.group.children[0];
  cast.update(0,0);sim.tick(.05);
  p.at=[root.position.x+1,root.position.z];p.path=[p.at];p.status="寻路";p.waiting=undefined;
  cast.update(0,0);const angle=root.rotation.y;
  assert.ok(angle>0&&angle<Math.PI/2);
  cast.update(0,0);assert.equal(root.rotation.y,angle);
  sim.tick(.05);cast.update(0,0);assert.ok(root.rotation.y>angle);
  cast.dispose();sim.close();
});
