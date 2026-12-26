import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {workshop}=await import("../../client/src/world/editor/room.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
const {studioMap}=await import("../../client/src/maps/studio.ts");
const {privateDraft}=await import("../../server/src/world/validate.ts");
hooks.deregister();

function setup(){
  const s=workshop(),edit=ops=>s.edit(s.read(),ops).blueprint;
  const plan=edit([{type:"restore",level:"L0",blueprint:grovePlan()}]);
  const build=()=>prepareBuilding(s.read().blueprint,s.prepare().preview);
  return {s,edit,plan,build};
}
test("editable studio preserves six desk IDs, eight meeting IDs and both coffee station IDs",()=>{
  const {build,plan}=setup(),v=build();
  assert.equal(v.parcel.slots.length,19);
  for(const seat of [...studioMap.stations.desks,...studioMap.stations.meet,...studioMap.stations.coffeeStools.slice(-2)]){
    const slot=v.parcel.slots.find(s=>s.item===seat.id);
    assert.equal(slot.floor,seat.floor);
    assert.ok(v.navigation.free(slot.floor,slot.approach[0],slot.approach[2]));
  }
  assert.deepEqual(privateDraft(plan,true),plan);
});
test("moving studio furniture is reversible and cannot change the legacy map",()=>{
  const before=JSON.stringify(studioMap.stations),{plan,edit,build}=setup();
  const changed=edit([{type:"transform",level:"L1",id:"reading",at:[11500,1500],yaw:0}]);
  assert.notDeepEqual(changed,plan);build();
  assert.deepEqual(edit("undo"),plan);
  assert.equal(edit("undo").footprint.width,8000);
  assert.equal(JSON.stringify(studioMap.stations),before);
  assert.deepEqual(grovePlan(),plan);
});
test("the upper study cannot be isolated from its stair and meeting floor",()=>{
  const {edit,build}=setup();
  edit([{type:"remove",level:"L1",id:"upper-cut-0"},{type:"remove",level:"L1",id:"upper-cut-1"}]);
  assert.throws(build,/不可达/);edit("undo");build();
});
