import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
const {changeAccess,visit}=await import("../../server/src/world/sharing.ts");
hooks.deregister();

const owner={isOwner:true};
function storage(){
  const plan=grovePlan();plan.name="秘密";
  let grant={epoch:0,version:0};
  return {
    current:async()=>grant,
    append:async g=>{
      if(g.epoch!==grant.epoch+1)return false;
      grant=g;return true;
    },
    read:async version=>{assert.equal(version,2);return JSON.stringify(plan);}
  };
}
test("default private, owner grants only a pinned projection to one account",async()=>{
  const a=storage(),b=storage();
  await assert.rejects(visit(a),/权限/);
  await assert.rejects(changeAccess(a,{isOwner:false},0,2),/主人/);
  await changeAccess(a,owner,0,2);
  const text=await visit(a),view=JSON.parse(text);
  assert.doesNotMatch(text,/秘密|name|"id"|asset|slot|profile|book|note|localKey/);
  assert.equal(view.levels.length,2);
  assert.ok(view.levels[0].walls.length&&view.levels[0].items.length);
  await assert.rejects(visit(b),/权限/);
});
test("concurrent grant has one winner, stale updates cannot resurrect revoked access",async()=>{
  const db=storage();
  const results=await Promise.allSettled([changeAccess(db,owner,0,2),changeAccess(db,owner,0,2)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  await changeAccess(db,owner,1,0);
  await assert.rejects(changeAccess(db,owner,1,2),/变化/);
  await assert.rejects(visit(db),/权限/);
});
test("revoke while reading prevents delivery",async()=>{
  const db=storage();await changeAccess(db,owner,0,2);
  await assert.rejects(visit({...db,read:async v=>{
    await changeAccess(db,owner,1,0);return db.read(v);
  }}),/变化/);
});
