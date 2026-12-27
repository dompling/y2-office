import {test} from "node:test";
import assert from "node:assert/strict";
import {prepareExpansion} from "../client/src/world/runtime/expansionRuntime";
import {y2OfficeMap} from "../client/src/maps/y2Office";
import {sampleCardroom,emptyExpansion} from "../server/src/world/expansion";
test("runtime refuses incomplete or mismatched active snapshots and accepts only exact validated revision",()=>{
 const plan=sampleCardroom();
 assert.throws(()=>prepareExpansion(y2OfficeMap,{revision:3,active:{revision:2,blueprint:plan}}),/未生效/);
 assert.throws(()=>prepareExpansion(y2OfficeMap,{revision:2,active:{revision:2,blueprint:emptyExpansion()}}),/校验/);
 const active=prepareExpansion(y2OfficeMap,{revision:2,active:{revision:2,blueprint:plan}});
 assert.equal(active.compiled?.slots.length,10);assert.ok(Math.abs(active.map.bounds.z1-14.9)<1e-6);
 const rollback=prepareExpansion(y2OfficeMap,{revision:3,active:null});
 assert.equal(rollback.map,y2OfficeMap);assert.equal(rollback.compiled,null);assert.equal(rollback.revision,3);
});
