import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
const {proposal}=await import("../../client/src/world/editor/proposal.ts");
hooks.deregister();
test("rule proposal is inert until confirmed and a single undo removes the entire batch",()=>{
  const s=workshop(),base=s.edit(s.read(),sample()),p=proposal(base,"一层靠窗放两盆盆栽");
  assert.deepEqual(s.read(),base);
  assert.equal(p.positions.length,2);
  assert.ok(p.positions.every(([x,z])=>Math.hypot(x-4000,z-1000)<=1500));
  const after=s.edit(p,p.commands);assert.equal(after.blueprint.levels[0].items.length,3);
  assert.throws(()=>s.edit(p,p.commands),/更新/);
  assert.deepEqual(s.edit(after,"undo").blueprint,base.blueprint);
});
test("missing floors and out-of-scope instructions cannot modify a plan",()=>{
  const s=workshop(),base=s.edit(s.read(),sample());
  for(const q of ["二层放沙发","拆掉所有墙","发消息","放七把单椅","放一盆盆栽并保存"])assert.throws(()=>proposal(base,q));
  assert.deepEqual(s.read(),base);
});
