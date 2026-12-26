import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {emptyPlot,parseBlueprint,PlanError}=await import("../../client/src/world/domain/blueprint.ts");
const {createDraft}=await import("../../client/src/world/domain/draft.ts");
const {compileParcel}=await import("../../client/src/world/domain/compile.ts");
const {prepareParcel}=await import("../../client/src/world/runtime/parcel.ts");
const {createWorldSession}=await import("../../client/src/world/runtime/session.ts");
hooks.deregister();
const fixture=()=>JSON.parse(readFileSync(new URL("../../docs/world/room-v1.json",import.meta.url),"utf8"));
const move={type:"transform",level:"L0",id:"chair-1",at:[4000,2500],yaw:90};

test("empty land does not require office assets or an SDK",()=>{
  const snapshot=createDraft(emptyPlot("land","草地")).read();
  assert.equal(prepareParcel(false,{revision:0,blueprint:null}),null);
  const {parcel,navigation}=prepareParcel(true,snapshot);
  assert.equal(parcel.solids.length,0);
  assert.deepEqual(parcel.spawn.at,[8,0,7]);
  assert.equal(navigation.free(0,8,7),true);
});
test("sample is lossless, isolated and deterministic",()=>{
  const raw=fixture(),d=createDraft(raw);
  assert.deepEqual(JSON.parse(JSON.stringify(d.read().blueprint)),raw);
  raw.name="edited";
  d.read().blueprint.levels[0].walls.pop();
  assert.deepEqual(d.read().blueprint,fixture());
  assert.deepEqual(compileParcel(d.read()),compileParcel(d.read()));
});
for(const [title,edit] of [
  ["bad vertex",l=>delete l.vertices.a],
  ["duplicate object",l=>l.items[0].id="north"],
  ["reversed duplicate wall",l=>l.walls.push({id:"other",from:"b",to:"a",thickness:100})],
  ["overlapping openings",l=>l.openings[1].wall="south"],
  ["outside wall",l=>l.openings[0].offset=40],
  ["wrong asset version",l=>l.items[0].version=2],
  ["unknown property",l=>l.items[0].employeeId=7],
  ["invalid angle",l=>l.items[0].yaw=41],
  ["non-finite point",l=>l.items[0].at[0]=Infinity],
  ["prototype key",l=>l.walls[0].from="constructor"],
  ["unknown schema",(_,p)=>p.schemaVersion=2],
  ["cross-level opening",(l,p)=>p.levels.push({...l,id:"L1",elevation:3000,walls:[],items:[],openings:[{...l.openings[0],id:"new-door"}]})],
])test("refuses "+title,()=>{
  const raw=fixture();edit(raw.levels[0],raw);
  assert.throws(()=>parseBlueprint(raw),e=>e instanceof PlanError&&!!e.path);
});
test("atomic command batches, stale updates, copy, undo, redo and fork",()=>{
  const d=createDraft(fixture());
  assert.throws(()=>d.commit(0,[move,{type:"remove",level:"L0",id:"south"}]),/同层墙/);
  assert.deepEqual(d.read(),{revision:0,blueprint:fixture()});
  const v=d.commit(0,[move,{type:"copy",level:"L0",id:"chair-1",newId:"chair-2",at:[5500,2500]}]);
  assert.equal(v.blueprint.levels[0].items.length,2);
  assert.throws(()=>d.commit(0,[move]),/更新/);
  assert.deepEqual(d.undo(1).blueprint,fixture());
  assert.deepEqual(d.redo(2).blueprint,v.blueprint);
  d.undo(3);d.commit(4,[move]);
  assert.equal(d.redo(5).revision,5);
  assert.deepEqual(compileParcel(d.read()).slots[0].approach,[4.8,0,2.5]);
});
test("empty plot accepts a whole wall and door batch as a single undo",()=>{
  const d=createDraft(emptyPlot("site","空地"));
  d.commit(0,[{type:"vertex",level:"L0",id:"a",at:[1000,1000]},
    {type:"vertex",level:"L0",id:"b",at:[7000,1000]},
    {type:"wall",level:"L0",wall:fixture().levels[0].walls[0]},
    {type:"opening",level:"L0",opening:fixture().levels[0].openings[1]}]);
  assert.equal(compileParcel(d.read()).solids.length,4);
  assert.deepEqual(d.undo(1).blueprint,emptyPlot("site","空地"));
});
test("live collision module passes door, blocks window and chair, seals removed door",()=>{
  const d=createDraft(fixture());
  const {parcel,navigation}=prepareParcel(true,d.read());
  assert.deepEqual(parcel.spawn.at,[4,0,6]);
  assert.deepEqual(parcel.slots[0].support,[4,.45,2.5]);
  assert.deepEqual(parcel.slots[0].approach,[4,0,3.3]);
  for(let i=60;i>=33;i--)assert.ok(navigation.free(0,4,i/10));
  assert.equal(navigation.free(0,4,1),false);
  assert.equal(navigation.free(0,4,2.5),false);
  d.commit(0,[{level:"L0",type:"remove",id:"entry"}]);
  assert.equal(prepareParcel(true,d.read()).navigation.free(0,4,5),false);
  assert.ok(navigation.free(0,4,5));
});
test("level IDs survive reorder, elevation is applied exactly once",()=>{
  const p=fixture();
  p.levels.unshift({...emptyPlot("upper","二楼").levels[0],id:"L1",elevation:3200});
  p.spawn.level="L1";
  const {parcel,navigation}=prepareParcel(true,{revision:8,blueprint:p});
  assert.equal(parcel.revision,8);
  assert.deepEqual(parcel.spawn,{floor:1,at:[4,3.2,6]});
  assert.ok(navigation.free(1,4,2.5));
});

test("same blueprint on two plots and in another world has independent revisions",()=>{
  const a=createWorldSession("a",{enabled:true}),b=createWorldSession("b",{enabled:false});
  for(const session of [a,b])session.add("office",fixture());
  a.add("home",fixture());
  const office=a.select("office");
  const home=a.select("home");
  assert.throws(()=>a.edit(office,[move]),/目标/);
  a.edit(home,[move]);
  assert.equal(a.select("office").revision,0);
  b.select("office");
  assert.throws(()=>b.edit(office,[move]),/目标/);
  assert.equal(b.prepare(),null);
  assert.equal(b.read().revision,0);
  assert.equal(a.select("home").blueprint.levels[0].items[0].yaw,90);
});
test("stale parcel previews cannot replace the last accepted navigation",()=>{
  const s=createWorldSession("local",{enabled:true});
  s.add("office",fixture());s.add("home",emptyPlot("land","空地"));
  const base=s.select("office");
  const first=s.prepare();
  assert.ok(first.commit());assert.equal(first.commit(),false);
  const obsolete=s.prepare();
  s.edit(base,[move]);
  assert.equal(obsolete.commit(),false);
  assert.equal(s.active().preview.parcel.revision,0);
  const next=s.prepare();s.select("home");
  assert.equal(next.commit(),false);
  assert.equal(s.active().plotId,"office");
  const last=s.prepare();s.close();
  assert.equal(last.commit(),false);assert.equal(s.active(),undefined);
});
