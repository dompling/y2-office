import {test} from "node:test";
import assert from "node:assert/strict";
import type {MapStation} from "../client/src/maps/types";
import {exclusiveStation,stationsConflict} from "../client/src/engine/stationOccupancy";
const ground:MapStation={id:"ground",floor:0,x:1,z:2,yaw:0,action:"stand",zone:"lobby"};
const seat:MapStation={...ground,id:"seat",action:"rest",seatApproach:[1,3],restPose:"sit"};
const coffee:MapStation={...ground,id:"machine",coffeePickup:true};
test("NAV-006 ordinary ground is never a claim, even at the same point",()=>{
  assert.equal(exclusiveStation("y2-office",ground),false);
  assert.equal(stationsConflict("y2-office",ground,{...ground}),false);
  assert.equal(stationsConflict("y2-office",ground,seat),false);
  assert.equal(stationsConflict("y2-office",ground,coffee),false);
});
test("NAV-006 actual station IDs and overlapping furniture remain exclusive",()=>{
  assert.equal(exclusiveStation("y2-office",seat),true);
  assert.equal(stationsConflict("y2-office",seat,{...seat}),true);
  assert.equal(stationsConflict("y2-office",seat,{...seat,id:"duplicate",x:1.49}),true);
  assert.equal(stationsConflict("y2-office",seat,{...seat,id:"adjacent",x:1.51}),false);
  assert.equal(stationsConflict("y2-office",seat,{...seat,floor:1}),false);
  assert.equal(exclusiveStation("y2-office",coffee),true);
  assert.equal(stationsConflict("y2-office",coffee,{...coffee}),true);
});
test("NAV-006 invalid legacy outdoor rest cannot recreate an exclusive imaginary seat",()=>{
  const scenic:MapStation={...ground,id:"scenic",action:"rest"};
  assert.equal(exclusiveStation("qingyu-island",scenic),false);
  assert.equal(exclusiveStation("qingyu-island",seat),true);
});
