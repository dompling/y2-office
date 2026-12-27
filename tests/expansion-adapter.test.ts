import {test} from "node:test";
import assert from "node:assert/strict";
import {y2OfficeMap} from "../client/src/maps/y2Office";
import {createExpansionAdapter,type ExpansionRecord,type ExpansionRepository,type ExpansionContext} from "../server/src/world/expansionAdapter";
const mapId="y2-office";
function fixture(){
 const rows:ExpansionRecord[]=[];
 const repo:ExpansionRepository={
  latest:async()=>rows.at(-1)??null,get:async n=>rows[n-1]??null,
  append:async(base,record)=>{if(base!==rows.length||record.revision!==base+1)return false;rows.push(structuredClone(record));return true;},
 };
 const a=createExpansionAdapter(y2OfficeMap,repo),owner:ExpansionContext={owner:true};
 const call=(name:Parameters<typeof a.call>[0],args:object={},ctx=owner)=>a.call(name,{mapId,...args},ctx) as Promise<any>;
 return {a,call,rows,owner};
}
test("real authenticated context required; no caller-supplied approval/extra fields/arbitrary map",async()=>{
 const {call}=fixture();
 await assert.rejects(call("map_status",{}, {owner:false}),/所有者/);
 await assert.rejects(call("map_status",{mapId:"other"}),/白名单/);
 await assert.rejects(call("draft_create",{base:0,requestId:"r",sample:"cardroom",approved:true}),/契约/);
 await assert.rejects(call("catalog_list",{path:"/etc/passwd"}),/契约/);
});
test("draft validation/preview immutable; no approval leaves active unchanged; wrong digest rejected",async()=>{
 const {call,a,rows}=fixture();
 await call("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await call("preview");assert.equal(p.valid,true);assert.equal(p.stats.reachable,10);assert.equal(await a.active(),null);
 await assert.rejects(call("commit",{base:1,requestId:"commit",digest:p.digest}),/确认/);
 await assert.rejects(call("commit",{base:1,requestId:"commit",digest:"0".repeat(64)},{owner:true,confirmPreview:async()=>true}),/指纹/);
 assert.equal(rows.length,1);assert.equal(await a.active(),null);
});
test("trusted exact preview approval, CAS append, duplicate replay and private later draft",async()=>{
 const {call,a,rows}=fixture();
 await call("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await call("preview");let checks=0;
 const ctx={owner:true,confirmPreview:async r=>{checks++;return r.digest===p.digest&&r.base===1&&r.targetRevision===2;}};
 const args={base:1,requestId:"commit",digest:p.digest};
 const [first,second]=await Promise.allSettled([call("commit",args,ctx),call("commit",{...args,requestId:"other"},ctx)]);
 assert.equal([first,second].filter(r=>r.status==="fulfilled").length,1);
 const committed=rows[1]!;const checked=checks;
 assert.deepEqual(await call("commit",{...args,requestId:committed.requestId},ctx),committed);assert.equal(checks,checked);
 assert.equal((await a.active())?.revision,2);
 await call("room_remove",{base:2,requestId:"remove"});
 assert.equal((await call("validate")).valid,false);
 assert.equal((await a.active())?.blueprint.levels[0].items.length,12);
 await assert.rejects(call("room_add",{base:2,requestId:"stale"}),/变化/);
 const invalid=await call("preview");
 await assert.rejects(call("commit",{base:3,requestId:"bad",digest:invalid.digest},ctx),/未通过校验/);
});
test("rollback preview is revision bound and independently approved, preserves immutable history",async()=>{
 const {call,a,rows}=fixture();const ctx={owner:true,confirmPreview:async()=>true};
 await call("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await call("preview");await call("commit",{base:1,requestId:"commit",digest:p.digest},ctx);
 const rollback0=await call("blueprint_get",{layer:"rollback",targetRevision:0});
 await assert.rejects(call("rollback",{base:2,requestId:"rollback",targetRevision:0,digest:rollback0.digest}),/确认/);
 await call("rollback",{base:2,requestId:"rollback",targetRevision:0,digest:rollback0.digest},ctx);assert.equal(await a.active(),null);
 const rollback2=await call("blueprint_get",{layer:"rollback",targetRevision:2});
 await call("rollback",{base:3,requestId:"restore",targetRevision:2,digest:rollback2.digest},ctx);
 assert.equal((await a.active())?.revision,4);assert.equal(rows[1]?.active?.revision,2);
 await assert.rejects(call("blueprint_get",{layer:"rollback",targetRevision:1}),/生效版本/);
});
test("committed delivery excludes draft edits and advances epoch on rollback to blank",async()=>{
 const {call,a}=fixture(),ctx={owner:true,confirmPreview:async()=>true};
 assert.deepEqual(await a.activeDelivery(),{revision:0,active:null});
 await call("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await call("preview");assert.deepEqual(await a.activeDelivery(),{revision:0,active:null});
 await call("commit",{base:1,requestId:"commit",digest:p.digest},ctx);
 const delivery=await a.activeDelivery();
 await call("furniture_move",{base:2,requestId:"draftmove",id:"poker-table",at:[2750,4150],yaw:0});
 assert.deepEqual(await a.activeDelivery(),delivery);
 const rb=await call("blueprint_get",{layer:"rollback",targetRevision:0});
 await call("rollback",{base:3,requestId:"rollback",targetRevision:0,digest:rb.digest},ctx);
 assert.deepEqual(await a.activeDelivery(),{revision:4,active:null});
});
