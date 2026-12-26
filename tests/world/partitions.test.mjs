import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,draw,sample,adjust,assignUse,segment,outline,selectPart,validateRoom}=await import("../../client/src/world/editor/room.ts");
hooks.deregister();

function plan(){
  const s=workshop(),edit=op=>s.edit(s.read(),op);
  const l=()=>s.read().blueprint.levels[0];
  const tap=(tool,p,start)=>edit(draw(l(),tool,p,start));
  const check=()=>validateRoom(l(),s.prepare().preview);
  edit(sample());tap("wall",[5500,5000],[5500,1000]);
  const wall=selectPart(l(),[5500,2000]);
  return {s,edit,l,tap,check,wall};
}
test("T junction creates two rooms, a window cannot replace an internal door",()=>{
  const {l,tap,check,edit}=plan();
  assert.deepEqual(outline(l()).rooms.map(r=>r.area),[18,6]);
  edit(assignUse(l(),[6000,3000],"卧室"));
  assert.throws(check,/卧室 不可达/);
  tap("window",[5500,3000]);assert.throws(check,/卧室 不可达/);
  edit("undo");tap("door",[5500,3000]);check();
  tap("erase",[5500,3000]);assert.throws(check,/卧室 不可达/);
  edit("undo");check();
});
test("drag keeps room purpose and door on their own side across history",()=>{
  const {s,l,tap,edit,check,wall}=plan();
  tap("door",[5500,3000]);edit(assignUse(l(),[6000,3000],"卧室"));
  const id=selectPart(l(),[5500,3000]);
  const area=()=>check().rooms.find(r=>r.use==="卧室").area;
  edit(adjust(l(),wall,{to:[6000,3000]}));
  assert.equal(area(),4);
  assert.equal(selectPart(l(),[6000,3000]),id);
  assert.ok(s.prepare().preview.navigation.free(0,6,3));
  edit("undo");assert.equal(area(),6);
  edit("redo");assert.equal(area(),4);
});
test("four bounded faces from intersecting dividers, no path to isolated corner",()=>{
  const {l,tap,check,s}=plan();
  tap("erase",[4000,2500]);
  tap("wall",[7000,3000],[1000,3000]);
  assert.equal(outline(l()).rooms.length,4);
  assert.equal(outline(l()).area,24);
  tap("door",[2500,3000]);tap("door",[5500,2000]);
  assert.throws(check,/不可达/);
  tap("door",[5500,4000]);check();
  const before=s.read();
  assert.throws(()=>tap("wall",[5500,3500],[5500,1500]),/重叠/);
  assert.deepEqual(s.read(),before);
});
test("doors and windows cannot overlap a partition or project outside the wall",()=>{
  const {l,edit,tap,s}=plan();
  const window=selectPart(l(),[4000,1000]),before=s.read();
  assert.throws(()=>tap("wall",[4000,3000],[4000,1000]),/门窗/);
  assert.throws(()=>edit(adjust(l(),window,{to:[5000,1000]})),/门窗/);
  assert.throws(()=>edit(adjust(l(),window,{height:2400})),/超出/);
  assert.deepEqual(s.read(),before);
  edit(adjust(l(),window,{to:[3000,1000],length:1400,height:1100}));
  assert.equal(selectPart(l(),[3000,1000]),window);
  assert.equal(l().openings.find(o=>o.id===window).width,1400);
});
test("resize connected walls, undo and merge labelled rooms explicitly",()=>{
  const {l,edit,tap}=plan();
  const north=selectPart(l(),[2000,1000]);
  edit(adjust(l(),north,{length:6500}));
  assert.equal(outline(l()).area,26);
  assert.equal(segment(l(),l().walls.find(w=>w.id===north)).length,6500);
  edit("undo");assert.equal(outline(l()).area,24);
  edit(assignUse(l(),[6000,2000],"卧室"));edit(assignUse(l(),[2000,2000],"客厅"));
  tap("erase",[5500,2000]);assert.equal(outline(l()).rooms[0].use,"待确认");
  edit(assignUse(l(),[2000,2000],"厨房"));assert.equal(outline(l()).rooms[0].use,"厨房");
  edit("undo");edit("undo");assert.deepEqual(outline(l()).rooms.map(r=>r.use),["客厅","卧室"]);
});
test("invalid room use never updates the draft",()=>{
  const {s,edit}=plan(),before=s.read();
  assert.throws(()=>edit([{level:"L0",type:"uses",entries:[{at:[1500,1500],use:"invalid"}]}]),/用途/);
  assert.deepEqual(s.read(),before);
});
