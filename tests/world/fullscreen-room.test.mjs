import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,outline}=await import("../../client/src/world/editor/room.ts");
const {buildRoom}=await import("../../client/src/world/editor/roomBuilder.ts");
const {prepareBuilding}=await import("../../client/src/world/editor/storeys.ts");
hooks.deregister();

test("3D room drag commits one revision, shared wall and usable automatic door",()=>{
  const s=workshop(),read=()=>s.read(),l=()=>read().blueprint.levels[0];
  const add=(a,b)=>s.edit(read(),buildRoom(read().blueprint,l(),a,b));
  add([1000,1000],[4000,4000]);
  assert.equal(read().revision,1);assert.equal(l().openings.length,1);
  const firstIds=l().walls.map(w=>w.id);
  add([4000,1000],[7000,4000]);
  assert.equal(read().revision,2);assert.equal(outline(l()).rooms.length,2);assert.equal(outline(l()).area,18);
  assert.equal(l().walls.length,7);assert.equal(l().openings.length,2);
  assert.ok(firstIds.every(id=>l().walls.some(w=>w.id===id)));
  const building=prepareBuilding(read().blueprint,s.prepare().preview);
  assert.ok(building.navigation.free(0,4,2.5));
  s.edit(read(),"undo");assert.equal(outline(l()).rooms.length,1);
  s.edit(read(),"redo");assert.equal(outline(l()).rooms.length,2);
  assert.throws(()=>buildRoom(read().blueprint,l(),[2000,2000],[5000,5000]),/重叠/);
  assert.throws(()=>buildRoom(read().blueprint,l(),[-500,500],[1000,2000]),/超出/);
  s.close();
});
