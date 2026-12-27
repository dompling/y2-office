import test from "node:test";
import assert from "node:assert/strict";
import {expansionFixture} from "./expansion-action-fixture.mjs";
const read=(f,knownRevision=-1)=>f.call("readActiveExpansion",{knownRevision},"peer");
test("actual SDK handler contract over SQLite: only trusted owner may draft or approve, visible read contains no draft",async()=>{
 const f=await expansionFixture();
 try{
  assert.deepEqual(await read(f),{revision:0,changed:true,content:"null"});
  await assert.rejects(f.tool("draft_create",{base:0,requestId:"peer",sample:"cardroom"},"peer"),/主人/);
  await assert.rejects(f.tool("draft_create",{base:0,requestId:"wrong",sample:"cardroom"},"wrongSource"),/身份/);
  await f.tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
  const p=await f.tool("preview");assert.equal(p.valid,true);assert.equal(p.stats.reachable,10);
  assert.deepEqual(await read(f,0),{revision:0,changed:false,content:""});
  await assert.rejects(f.tool("commit",{base:1,requestId:"fake",digest:p.digest,approved:true}),/契约/);
  await assert.rejects(f.tool("commit",{base:1,requestId:"commit",digest:p.digest}),/真实确认/);
  await assert.rejects(f.approve("commit",p,2,"peer"),/主人/);
  await assert.rejects(f.approve("commit",{...p,digest:"0".repeat(64)},2),/预览/);
  await assert.rejects(f.approve("commit",p,3),/预览/);
  await f.approve("commit",p,2);assert.equal((await read(f)).revision,0,"approval alone not active");
  const committed=await f.tool("commit",{base:1,requestId:"commit",digest:p.digest});
  assert.equal(committed.activeEpoch,2);const delivery=await read(f,0);
  assert.equal(delivery.revision,2);assert.equal(JSON.parse(delivery.content).blueprint.levels[0].items.length,12);
  assert.deepEqual(await read(f,2),{revision:2,changed:false,content:""});
  await assert.rejects(read(f,3),/回退/);
 }finally{f.close();}
});
test("actual handler edits require new preview receipt, duplicate replay succeeds, rollback keeps history",async()=>{
 const f=await expansionFixture();try{
  await f.tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
  const p=await f.tool("preview");await f.approve("commit",p,2);
  const a=await f.tool("commit",{base:1,requestId:"commit",digest:p.digest});
  assert.deepEqual(await f.tool("commit",{base:1,requestId:"commit",digest:p.digest}),a);
  await f.tool("furniture_move",{base:2,requestId:"move",id:"poker-table",at:[2750,4150],yaw:0});
  const q=await f.tool("preview");assert.equal(q.valid,true);
  assert.equal((await read(f,2)).changed,false,"draft edit must not affect active");
  await assert.rejects(f.tool("commit",{base:3,requestId:"movecommit",digest:p.digest}),/指纹/);
  await assert.rejects(f.tool("commit",{base:3,requestId:"movecommit",digest:q.digest}),/真实确认/);
  await f.approve("commit",q,4);await f.tool("commit",{base:3,requestId:"movecommit",digest:q.digest});
  assert.equal(JSON.parse((await read(f)).content).blueprint.levels[0].items.find(i=>i.id==="poker-table").at[1],4150);
  const rb=await f.tool("blueprint_get",{layer:"rollback",targetRevision:0});
  await assert.rejects(f.tool("rollback",{base:4,requestId:"rollback",targetRevision:0,digest:rb.digest}),/真实确认/);
  await f.approve("rollback",rb,0);await f.tool("rollback",{base:4,requestId:"rollback",targetRevision:0,digest:rb.digest});
  assert.deepEqual(await read(f,4),{revision:5,changed:true,content:"null"});
  assert.equal((await f.rows()).filter(r=>r.key.includes("revision:")).length,5);
 }finally{f.close();}
});
test("SQLite CAS permits only one concurrent draft edit; old approval cannot activate changed revision",async()=>{
 const f=await expansionFixture();try{
  await f.tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
  const p=await f.tool("preview");await f.approve("commit",p,2);
  const revisions=await Promise.allSettled([f.tool("furniture_move",{base:1,requestId:"a",id:"poker-table",at:[2750,4150],yaw:0}),f.tool("furniture_move",{base:1,requestId:"b",id:"poker-table",at:[2750,4250],yaw:0})]);
  assert.equal(revisions.filter(r=>r.status==="fulfilled").length,1);
  await assert.rejects(f.tool("commit",{base:1,requestId:"commit",digest:p.digest}),/变化/);
  assert.equal((await read(f)).revision,0);
 }finally{f.close();}
});
test("bounded MCP adapter uses real Space action handler; no approval/identity injection",async()=>{
 const f=await expansionFixture();try{
  const {createExpansionMcpBridge}=await import("../../server/src/world/expansionMcpBridge.ts");
  const m=createExpansionMcpBridge((name,args)=>f.call(name,args,"owner"));
  assert.equal(m.tools.length,15);assert.ok(!m.tools.some(t=>t.name==="approveExpansionPreview"));
  await assert.rejects(m.invoke("exec_command",{cmd:"anything"}),/未知/);
  const args={mapId:"y2-office",base:0,requestId:"draft",sample:"cardroom"};
  await assert.rejects(m.invoke("draft_create",{...args,owner:true}),/契约/);
  await m.invoke("draft_create",args);
  const p=await m.invoke("preview",{mapId:"y2-office"});assert.equal(p.stats.reachable,10);
  const commit={mapId:"y2-office",base:1,requestId:"commit",digest:p.digest};
  await assert.rejects(m.invoke("commit",commit),/真实确认/);
  await f.approve("commit",p,2);await m.invoke("commit",commit);
  assert.equal((await read(f)).revision,2);
  const peer=createExpansionMcpBridge((name,args)=>f.call(name,args,"peer"));
  await assert.rejects(peer.invoke("map_status",{mapId:"y2-office"}),/主人/);
 }finally{f.close();}
});
