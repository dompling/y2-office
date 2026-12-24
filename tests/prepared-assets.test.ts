import test from "node:test";
import assert from "node:assert/strict";
import { AssetSession,assetCacheStats,clearAssetCache } from "../client/src/plugins/assetRuntime";
import { PreparedAssets } from "../client/src/engine/preparedAssets";
import { glbResource } from "../client/src/plugins/types";
const json=Buffer.from('{"asset":{"version":"2.0"}}'),pad=Buffer.alloc((4-json.length%4)%4,32),head=Buffer.alloc(20);
head.write("glTF");head.writeUInt32LE(2,4);head.writeUInt32LE(20+json.length+pad.length,8);head.writeUInt32LE(json.length+pad.length,12);head.writeUInt32LE(0x4e4f534a,16);
const bytes=Buffer.concat([head,json,pad]);
test("prepared parsed object moves once with its canonical byte pin, cancellation frees only unclaimed assets",async()=>{
 Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("https://fixture.local/preview/")});
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");let base="https://fixture.local/path-a/";
 Object.defineProperty(globalThis,"document",{configurable:true,value:{get baseURI(){return base;}}});
 clearAssetCache();let fetches=0,parses=0,disposed=0;
 globalThis.fetch=async()=>{fetches++;return new Response(bytes as BodyInit);};
 const src=new AssetSession(1),dst=new AssetSession(1),holder=new PreparedAssets<{identity:number}>();
 const resource=glbResource("model","./world.glb",10000,10000);
 const dispose=()=>{disposed++;};
 try{
  const building=await src.acquire(resource,async()=>({identity:++parses}));holder.add("building",building,dispose);
  const unclaimed=await src.acquire({...resource,id:"prop"},async()=>({identity:++parses}));holder.add("object:prop",unclaimed,dispose);
  assert.equal(holder.pending,2);assert.equal(assetCacheStats().leases,2);
  base="https://fixture.local/path-b/";
  const taken=holder.take("building",dst)!;assert.equal(taken.value,building.value);assert.equal(holder.take("building",dst),undefined);
  assert.equal(assetCacheStats().leases,2);assert.equal(holder.pending,1);
  holder.close();holder.close();src.close();assert.equal(disposed,1);assert.equal(assetCacheStats().leases,1);
  assert.ok(assetCacheStats().pinnedBytes>0);
  // Transfer never re-resolves against the changed base. The original
  // absolute resource still uses its validated byte cache entry.
  const cached=await dst.acquire({...resource,url:"https://fixture.local/path-a/world.glb"},async()=>({identity:++parses}));
  assert.equal(fetches,2);cached.release();taken.release();dst.close();
  assert.equal(assetCacheStats().leases,0);assert.equal(disposed,1);
 }finally{holder.close();src.close();dst.close();clearAssetCache();if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;}
});
test("prepared holder preserves ownership after failed claim and disposes late additions exactly once",async()=>{
 Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("https://fixture.local/")});
 clearAssetCache();globalThis.fetch=async()=>new Response(bytes as BodyInit);
 const src=new AssetSession(1),closed=new AssetSession(1),holder=new PreparedAssets<number>();closed.close();
 let disposed=0;const drop=()=>{disposed++;},resource=glbResource("x","/world.glb",10000,10000);
 try{
  const x=await src.acquire(resource,async()=>1);holder.add("building",x,drop);
  assert.throws(()=>holder.take("building",closed),/closed/);
  assert.equal(holder.pending,1);assert.equal(assetCacheStats().leases,1);
  holder.close();assert.equal(disposed,1);assert.equal(assetCacheStats().leases,0);
  const late=await src.acquire(resource,async()=>2);assert.throws(()=>holder.add("late",late,drop),/closed/);
  assert.equal(disposed,2);assert.equal(assetCacheStats().leases,0);
 }finally{holder.close();src.close();closed.close();clearAssetCache();}
});
