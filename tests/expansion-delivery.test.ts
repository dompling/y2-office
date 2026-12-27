import {test} from "node:test";
import assert from "node:assert/strict";
import {acceptExpansionPoll,EXPANSION_POLL_MS} from "../client/src/world/runtime/expansionDelivery";
import {sampleCardroom} from "../server/src/world/expansion";
test("only newer committed delivery advances client version; errors/stale/duplicate do not clear it",()=>{
 const original=acceptExpansionPoll(undefined,{revision:0,changed:true,content:"null"});
 const data={revision:3,blueprint:sampleCardroom()};
 const active=acceptExpansionPoll(original,{revision:3,changed:true,content:JSON.stringify(data)});
 assert.deepEqual(active,{revision:3,active:data});
 assert.equal(acceptExpansionPoll(active,{revision:3,changed:false,content:""}),active);
 assert.equal(acceptExpansionPoll(active,{revision:3,changed:true,content:"null"}),active);
 assert.throws(()=>acceptExpansionPoll(active,{revision:2,changed:true,content:"null"}),/过期/);
 assert.throws(()=>acceptExpansionPoll(active,{revision:4,changed:true,content:JSON.stringify(data)}),/不一致/);
 assert.equal(active.revision,3);
 assert.deepEqual(acceptExpansionPoll(active,{revision:5,changed:true,content:"null"}),{revision:5,active:null});
 assert.ok(EXPANSION_POLL_MS<=3000);
});
