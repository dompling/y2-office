import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
const {copyStorey}=await import("../../client/src/world/editor/storeys.ts");
const {nextRevision,restorePlot}=await import("../../client/src/world/editor/archive.ts");
hooks.deregister();
function home(){
  const s=workshop();
  const edit=commands=>s.edit(s.read(),commands);
  const first=edit(sample()).blueprint;
  edit(copyStorey(first.levels[0]));
  const second=edit([{type:"stair",level:"L0",stair:{axis:"x",at:[4000,1700]}}]).blueprint;
  return {s,first,second,edit};
}
test("saving makes an owned version, refusing stale revisions and empty titles",()=>{
  const {first}=home(),row=nextRevision(0,0," 书房 ",first);
  assert.equal(row.name,"书房");assert.equal(row.version,1);
  first.levels[0].items.pop();assert.equal(row.blueprint.levels[0].items.length,1);
  assert.throws(()=>nextRevision(1,0,"旧页面",first),/刷新/);
  assert.throws(()=>nextRevision(1,1," ",first),/蓝图名/);
});
test("restoring a one-storey plan drops the stair without losing the previous undo state",()=>{
  const {s,first,second,edit}=home(),before=s.read().revision;
  const row=nextRevision(2,2,"历史",first);
  edit([{level:"L0",type:"restore",blueprint:restorePlot(row.blueprint)}]);
  assert.deepEqual(s.read(),{...s.read(),blueprint:first,revision:before+1});
  assert.deepEqual(edit("undo").blueprint,second);
  assert.deepEqual(edit("redo").blueprint,first);
  assert.deepEqual(row.blueprint,first);
});
test("bad schema, corrupt stair and wrong site leave the live revision intact",()=>{
  const {s,edit,second}=home(),before=s.read();
  for(const change of [{schemaVersion:9},{stair:{axis:"bad",at:[1,2]}},{id:"other"}]){
    const raw={...second,...change};
    assert.throws(()=>restorePlot(raw));
    assert.throws(()=>edit([{type:"restore",level:"L0",blueprint:raw}]));
    assert.deepEqual(s.read(),before);
  }
});
test("unfinished but structurally sound plans remain recoverable",()=>{
  const s=workshop();
  const partial=s.edit(s.read(),sample().slice(0,1)).blueprint;
  assert.deepEqual(restorePlot(nextRevision(0,0,"草图",partial).blueprint),partial);
});
