import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
const {saveWorld,readWorld,requireWorldOwner,prefix}=await import("../../server/src/world/revisions.ts");
const {catalog}=await import("../../client/src/world/furniture/catalog.ts");
const {dimensions}=await import("../../server/src/world/dimensions.ts");
hooks.deregister();

function setup(t){
  const sql=new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  sql.exec("INSERT INTO settings VALUES('initialized','1')");
  t.after(()=>sql.close());
  const decode=r=>r&&JSON.parse(r.value);
  const repo={
    async latest(){return decode(sql.prepare("SELECT value FROM settings WHERE key LIKE ? ORDER BY key DESC LIMIT 1").get(prefix+"%"));},
    async get(k){return decode(sql.prepare("SELECT value FROM settings WHERE key=?").get(k));},
    async insert(k,v){return sql.prepare("INSERT INTO settings VALUES (?,?) ON CONFLICT DO NOTHING").run(k,JSON.stringify(v)).changes===1;},
  };
  const s=workshop(),raw=s.edit(s.read(),sample()).blueprint;
  const request={base:0,restore:0,requestId:"0:writer-01",content:JSON.stringify(raw)};
  return {repo,request,raw};
}
test("only a trusted owner can open the private repository",()=>{
  for(const viewer of [null,undefined,{}, {isOwner:false},{isOwner:"true"}])assert.throws(()=>requireWorldOwner(viewer));
  requireWorldOwner({isOwner:true});
});
test("two devices compete for a revision, preserving the loser and replaying only identical writes",async t=>{
  const {repo,request,raw}=setup(t);
  assert.equal((await readWorld(repo,0)).version,0);
  const pair=await Promise.all([saveWorld(repo,request),saveWorld(repo,{...request,requestId:"0:writer-02"})]);
  assert.deepEqual(pair.map(r=>r.status),["saved","conflict"]);
  assert.equal((await saveWorld(repo,request)).status,"replayed");
  await assert.rejects(saveWorld(repo,{...request,content:JSON.stringify({...raw,name:"different"})}),/不能更改/);
  assert.equal((await readWorld(repo,0)).version,1);
});
test("restore appends, old rows and original request receipts survive later writes",async t=>{
  const {repo,request,raw}=setup(t);
  await saveWorld(repo,request);
  const changed=JSON.stringify({...raw,name:"新家"});
  await saveWorld(repo,{...request,base:1,requestId:"1:writer-03",content:changed});
  await saveWorld(repo,{base:2,requestId:"2:writer-04",restore:1,content:""});
  assert.equal((await readWorld(repo,2)).content,changed);
  assert.equal((await readWorld(repo,0)).content,request.content);
  assert.equal((await readWorld(repo,0)).version,3);
  assert.equal((await saveWorld(repo,request)).version,1);
});
test("invalid plans, custom local meshes and modified fixture slots cannot enter cloud drafts",async t=>{
  const {repo,request,raw}=setup(t);
  for(const change of [
    p=>p.schemaVersion=2,p=>p.levels[0].items[0].slots[0].approach=[100,0,200],
    p=>p.assets.push({id:"local-1",version:1,source:"local",size:[100,100,100],mesh:"A".repeat(16)}),
    p=>p.assets.push({id:"pottedplant",version:1,source:"kenney",size:[1,1,1]})]){
    const p=structuredClone(raw);change(p);await assert.rejects(saveWorld(repo,{...request,content:JSON.stringify(p)}));
  }
  assert.equal((await readWorld(repo,0)).version,0);
  for(const {asset} of catalog)assert.equal(dimensions[asset.id],asset.size.join());
});
