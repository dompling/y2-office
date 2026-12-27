// Exercise the actual handlers and employee lookup. Only the SDK registration
// and Drizzle call surface are stand-ins. This cannot prove Muse authentication.
import {registerHooks} from "node:module";
import {DatabaseSync} from "node:sqlite";
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";

const imports=registerWorldImports();
const modules=new Map([
  ["@hatch/space-sdk",`
    const schema=new Proxy(()=>schema,{get:(_,k)=>k==="parse"?x=>x:schema});
    export const z=schema,defineAction=a=>a;
  `],
  ["drizzle-orm",'export const desc=k=>k,eq=(k,value)=>["=",value],like=(k,value)=>["LIKE",value];'],
  ["./schema",'export const settings={key:"key"};']
]);
const shim=registerHooks({resolve(spec,ctx,next){
  if(!modules.has(spec)||!ctx.parentURL?.endsWith("/worldActions.ts"))return next(spec,ctx);
  return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(modules.get(spec))};
}});
const {worldActions:a}=await import("../../server/src/worldActions.ts");
const {linkedMuseId}=await import("../../server/src/employeeIdentity.ts");
const {grovePlan}=await import("../../client/src/world/editor/studio.ts");
shim.deregister();imports.deregister();

function space(t){
  const sql=new DatabaseSync(":memory:");
  t.after(()=>sql.close());
  sql.exec("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)");
  const db={
    select:()=>({from:()=>({where:([op,value])=>{
      const query={orderBy:()=>query,limit:()=>sql.prepare(
        "SELECT * FROM settings WHERE key "+op+" ? ORDER BY key DESC LIMIT 1"
      ).all(value)};
      return query;
    }})}),
    insert:()=>({values:({key,value})=>({onConflictDoNothing:()=>({
      returning:()=>sql.prepare("INSERT INTO settings VALUES(?,?) ON CONFLICT DO NOTHING RETURNING key").all(key,value)
    })})})
  };
  return viewer=>({viewer,db:()=>db});
}

test("handlers bind reads to peer identity, role and Space, ignoring caller claims",async t=>{
  const ctx=space(t),second=space(t),owner=ctx({isOwner:true}),member="Hana";
  const peer={isOwner:false,source:"peer",role:"use",museId:linkedMuseId(member)};
  const forged={member,museId:peer.museId,isOwner:true,version:1};
  await a.appendPrivateBlueprint.handler(owner,{
    content:JSON.stringify(grovePlan()),base:0,requestId:"0:test-peer",restore:0
  });
  await a.setWorldAccess.handler(owner,{member,base:0,version:1});
  for(const bad of [undefined,{...peer,role:"unknown"},{...peer,museId:linkedMuseId("Ziggy")},
    {...peer,museId:"missing"},{isOwner:false,source:"local",onBehalfOf:peer}]){
    await assert.rejects(a.visitWorld.handler(ctx(bad),forged),/权限/);
  }
  await assert.rejects(a.visitWorld.handler(second(peer),forged),/权限/);
  for(const role of ["use","edit"]){
    const visitor=ctx({...peer,role});
    await assert.rejects(a.readPrivateBlueprint.handler(visitor,forged),/主人/);
    await assert.rejects(a.appendPrivateBlueprint.handler(visitor,forged),/主人/);
    await assert.rejects(a.inspectWorldAccess.handler(visitor,forged),/主人/);
    await assert.rejects(a.setWorldAccess.handler(visitor,forged),/主人/);
    const {drawing}=await a.visitWorld.handler(visitor,{});
    assert.equal(JSON.parse(drawing).levels.length,2);
  }
  assert.deepEqual(await a.inspectWorldAccess.handler(owner,{member}),{epoch:1,version:1});
  await a.setWorldAccess.handler(owner,{member,base:1,version:0});
  await assert.rejects(a.visitWorld.handler(ctx(peer),forged),/权限/);
});

test("Poly actions refuse non-owner before reading credentials or querying provider",async()=>{
  for(const [name,args] of [["searchPolyFurniture",{keyword:"chair",page:0}],["previewPolyFurniture",{id:"Chair"}],["importPolyFurniture",{id:"Chair"}]])
    for(const viewer of [null,{isOwner:false,source:"peer"}])
      await assert.rejects(a[name].handler({viewer},args),/主人|权限/);
});
