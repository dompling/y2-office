import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample,outline}=await import("../../client/src/world/editor/room.ts");
const {align}=await import("../../client/src/world/editor/guides.ts");
const {divide,removeDivider}=await import("../../client/src/world/editor/construction.ts");
const {previewChange}=await import("../../client/src/world/editor/placementPreview.ts");
hooks.deregister();

function setup(){
  const session=workshop();
  const base=session.edit(session.read(),sample());
  return {session,base,l:base.blueprint.levels[0]};
}

test("wall guides use face and half-size, avoid doors, windows and self",()=>{
  const {session,l}=setup();
  assert.deepEqual(align(l,[1350,2450],[500,500],"").at,[1310,2500]);
  assert.deepEqual(align(l,[1350,2450],[500,500],l.items[0].id).at,[1310,2450]);
  assert.deepEqual(align(l,[4000,4690],[500,500],"").guides[1],undefined);
  assert.deepEqual(align(l,[4000,1310],[500,500],"").guides[1],undefined);
  assert.deepEqual(align(l,[6690,3000],[501,400],"").at,[6689,3000]);
  assert.deepEqual(align(l,[1440,3110],[500,500],"").at,[1440,3110]);
  session.close();
});

test("partition door is one undoable edit and cannot strand residents",()=>{
  const {session,base,l}=setup();
  assert.throws(()=>previewChange(base,divide(l,[5500,1000],[5500,5000],false)),/不可达/);
  assert.throws(()=>removeDivider(l,[1200,1000]),/外墙|内部隔墙/);
  const change=divide(l,[5500,1000],[6000,5000],true);
  previewChange(base,change);
  assert.equal(session.read().revision,base.revision);
  const divided=session.edit(base,change),level=divided.blueprint.levels[0];
  assert.equal(outline(level).rooms.length,2);
  assert.equal(level.openings.length,3);
  const removal=removeDivider(level,[5500,3000]);
  previewChange(divided,removal);
  const restored=session.edit(divided,removal);
  assert.equal(restored.blueprint.levels[0].openings.length,2);
  assert.equal(outline(restored.blueprint.levels[0]).rooms.length,1);
  assert.deepEqual(session.edit(restored,"undo").blueprint,divided.blueprint);
  session.close();
});
