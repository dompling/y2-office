import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {life}=await import("../../client/src/world/life/simulation.ts");
const {movePiece,previewChange,inspect}=await import("../../client/src/world/editor/placementPreview.ts");
const {compareDrafts}=await import("../../client/src/world/editor/compare.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
const {daylight}=await import("../../client/src/world/life/daylight.ts");
const {suggest}=await import("../../client/src/world/life/decision.ts");
const {destination,district}=await import("../../client/src/world/life/district.ts");
const {studioSizes}=await import("../../server/src/world/dimensions.ts");
const {privateDraft}=await import("../../server/src/world/validate.ts");
const {furnish}=await import("../../client/src/world/furniture/catalog.ts");
hooks.deregister();
function start(){
  const session=workshop(),plan=grovePlan();
  const base=session.edit(session.read(),[{type:"restore",level:"L0",blueprint:plan}]);
  return {session,base,plan};
}
function bed(plan){
  return furnish(plan,plan.levels[0],{source:"studio",id:"day-bed",size:studioSizes["day-bed"],version:1},[2000,10000],0);
}
test("stage, validate and undo without changing world or accepting stale edits",()=>{
  const {session,base}=start(),key=session.localKey();
  const staged=movePiece(base,0,"team-0",[3500,2500]);
  assert.deepEqual(session.read(),base);
  const next=session.edit(base,staged.commands);
  assert.throws(()=>session.edit(base,staged.commands));
  assert.equal(session.localKey(),key);
  assert.deepEqual(session.edit(next,"undo").blueprint,base.blueprint);
});
test("reject a stair collision, cross-wall drag and overlapping furniture",()=>{
  const {base}=start();
  for(const at of [[12000,8000],[500,1000],[5000,9000]])assert.throws(()=>movePiece(base,0,"team-0",at));
});
test("new bed is navigable, exclusive and releases when the resident is interrupted",()=>{
  const {base,plan,session}=start(),commands=bed(plan);
  const sim=life(previewChange(base,commands).preview);
  for(const p of sim.people)sim.direct(p.id,"接管");
  sim.direct(0,"小睡");sim.tick(15);
  assert.equal(sim.people[0].target.id,"bed");
  assert.equal(sim.people[0].status,"睡眠");
  assert.equal(sim.reservations(),1);sim.direct(0,"接管");assert.equal(sim.reservations(),0);
  const next=session.edit(base,commands);
  assert.deepEqual(privateDraft(next.blueprint,true),next.blueprint);
  sim.close();
});
test("finish survives compilation, changes are compared without overwriting the original",()=>{
  const {base,plan,session}=start();
  const next=session.edit(base,[...bed(plan),{type:"finish",level:"L0",finish:"stone"}]);
  assert.equal(inspect(next).parcel.levels[0].finish,"stone");
  assert.deepEqual(compareDrafts(next.blueprint,plan),{localOnly:1,remoteOnly:0,changed:0,structure:true});
  assert.deepEqual(plan,base.blueprint);
});
test("day and night lamps respect selected floor and effects toggle",()=>{
  const v=inspect(start().base),model=buildScene(v,[]),update=daylight(model.scene,v);
  const lights=model.scene.children.filter(o=>o.isPointLight);
  for(const [time,floor,off,lit] of [[500,1,false,false],[1200,1,false,true],[1200,0,false,false],[1200,1,true,false]]){
    update(time,floor,off);assert.equal(lights.some(o=>o.intensity>0),lit);
  }
  model.dispose();
});
test("only three bounded decisions, no private prompt content or implicit execution",async()=>{
  const sim=life(inspect(start().base)),p=sim.people[0];p.profile.notes=["PRIVATE"];
  let prompt="",closed=0;
  const model=answer=>({availability:async()=>"available",create:async()=>({
    prompt:async s=>{prompt=s;return answer;},destroy:()=>closed++
  })});
  assert.equal((await suggest(p,model("eat"))).need,"饱腹");
  assert.doesNotMatch(prompt,/PRIVATE|安静|museId/);
  for(const raw of ["send","__proto__","rest\nemail","constructor"])
    assert.equal((await suggest(p,model(raw))).source,"本地规则");
  assert.equal(closed,5);
  assert.equal((await suggest(p,{availability:()=>new Promise(()=>{})},5)).source,"本地规则");
  assert.equal(p.status,"空闲");sim.close();
});
test("town and home use one commuting timeline, no duplicate settlements",()=>{
  const sim=life(inspect(start().base)),view=district(sim);
  sim.commute(0);sim.tick(2);
  const trip=sim.people[0].trip;
  assert.ok(destination(trip)[0]>-6);sim.tick(6);
  assert.deepEqual(destination(trip),[6,6]);
  for(let i=0;i<50;i++)view.update(0);
  assert.equal(sim.book.balance,40);
  sim.tick(30);assert.equal(sim.book.balance,70);
  assert.equal(sim.people[0].trip,undefined);
  view.dispose();assert.equal(view.scene.children.length,0);sim.close();
});
test("free visits use either destination without spending a shift or paying wages",()=>{
  const sim=life(inspect(start().base));
  for(const to of ["商街","研究所"]){
    assert.equal(sim.commute(0,to),"已安排");sim.tick(9);
    assert.equal(sim.people[0].status,"参观");assert.equal(sim.people[0].trip.to,to);
    assert.equal(sim.commute(0),"暂不可出发");sim.tick(16);
    assert.equal(sim.people[0].trip,undefined);assert.equal(sim.book.balance,40);
  }
  assert.equal(sim.commute(0),"已安排");sim.close();
});
