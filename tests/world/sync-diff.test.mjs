import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {draftDifferences}=await import("../../client/src/world/editor/compare.ts");
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
hooks.deregister();

function pair(){
  const session=workshop();
  const local=session.edit(session.read(),sample()).blueprint;
  session.close();
  return {local,remote:structuredClone(local)};
}
test("conflict report counts a moved and repainted chair once and preserves both drafts",()=>{
  const {local,remote}=pair();
  const floor=remote.levels[0];
  floor.wallpaper={color:"#335577",pattern:"panel"};
  floor.floorFinish="slate";
  Object.assign(floor.items[0],{at:[3000,2000],yaw:90,tint:"#123456"});
  const before=structuredClone([local,remote]);
  const {summary,lines}=draftDifferences(local,remote);
  assert.deepEqual(summary,{localOnly:0,remoteOnly:0,changed:1,structure:true});
  assert.deepEqual(lines.slice(0,2),["1 层地板不同","1 层墙纸不同"]);
  assert.match(lines[2],/位置、朝向、颜色/);
  assert.deepEqual([local,remote],before);
});
test("key order, wall array order and hex casing do not create phantom edits",()=>{
  const {local,remote}=pair();
  const floor=remote.levels[0];
  floor.vertices=Object.fromEntries(Object.entries(floor.vertices).reverse());
  floor.walls.reverse();
  floor.items[0].tint="#AbCDeF";
  local.levels[0].items[0].tint="#abcdef";
  assert.deepEqual(draftDifferences(local,remote).lines,[]);
});
test("distinct pieces and the same identifier upstairs are scoped by floor",()=>{
  const {local,remote}=pair();
  const upper=structuredClone(remote.levels[0]);
  upper.id="L1";upper.elevation=3000;
  remote.levels.push(upper);
  remote.levels[0].items[0].id="new-chair";
  const {summary,lines}=draftDifferences(local,remote);
  assert.deepEqual(summary,{localOnly:1,remoteOnly:2,changed:0,structure:true});
  assert(lines.some(s=>s.startsWith("2 层")&&s.endsWith("仅云端有")));
});
