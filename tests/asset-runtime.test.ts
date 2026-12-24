import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { AssetSession, assetCacheStats, clearAssetCache, type AssetStatus } from "../client/src/plugins/assetRuntime.ts";
import { PluginRegistry, glbResource, type AssetPlugin } from "../client/src/plugins/types.ts";
import { mapCompatibility } from "../client/src/maps/compatibility.ts";
import type { OfficeMapPlugin } from "../client/src/maps/types.ts";

Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("https://preview.local/")});
function dataGLB(doc:unknown={asset:{version:"2.0"}}){
  const raw=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-raw.length%4)%4,32);
  const header=Buffer.alloc(20);header.write("glTF");header.writeUInt32LE(2,4);
  header.writeUInt32LE(20+raw.length+pad.length,8);header.writeUInt32LE(raw.length+pad.length,12);header.writeUInt32LE(0x4e4f534a,16);
  return Buffer.concat([header,raw,pad]);
}
const bytes=dataGLB();
const resource=(id:string)=>glbResource(id,"/assets/"+id+".gz",10000,10000);
const parse=async(b:ArrayBuffer)=>new Uint8Array(b).byteLength;
const mock=(fn:(url:string,init?:RequestInit)=>Promise<Response>)=>{globalThis.fetch=(input,init)=>fn(String(input),init)};
const response=(b:Uint8Array)=>new Response(b as BodyInit);
const plugin=(id:string,deps:string[]=[]):AssetPlugin=>({id,version:1,kind:"map",label:id,assets:[],credits:[],capabilities:[],dependencies:deps});
test("registry detects duplicate, missing and cyclic dependencies; unregister protects dependents",()=>{
  const r=new PluginRegistry();r.register(plugin("map",["rig"]));assert.throws(()=>r.validateDependencies(),/Missing/);
  r.register(plugin("rig"));r.validateDependencies();assert.throws(()=>r.register(plugin("rig")),/duplicate/);
  assert.throws(()=>r.unregister("rig"),/required/);r.unregister("map");r.unregister("rig");assert.equal(r.list().length,0);
  r.register(plugin("a",["b"]));r.register(plugin("b",["a"]));assert.throws(()=>r.validateDependencies(),/Cyclic/);
});
test("gzip and gateway-decoded GLB are accepted; key/version cache and lease release",async()=>{
  clearAssetCache();let fetches=0;const states:AssetStatus[]=[];
  mock(async url=>{fetches++;return response(url.includes("plain")?bytes:gzipSync(bytes));});
  const a=new AssetSession(2,s=>states.push(s)),b=new AssetSession(2,s=>states.push(s));
  const shared=resource("rig");const x=await a.acquire(shared,parse);
  assert.equal(x.value,bytes.length);const y=await b.acquire(shared,parse);
  assert.equal(y.value,bytes.length);assert.equal(fetches,1);assert.equal(assetCacheStats().leases,2);
  const z=await a.acquire(resource("plain"),parse);assert.equal(z.value,bytes.length);
  assert.equal(fetches,2);assert.ok(states.some(s=>s.cacheHit===true));
  x.release();assert.equal(assetCacheStats().leases,2);a.close();b.close();
  assert.equal(assetCacheStats().leases,0);assert.equal(assetCacheStats().pinnedBytes,0);
});
test("corrupt, missing, third-party and external GLB data fail explicitly instead of silently ready",async()=>{
  clearAssetCache();const states:AssetStatus[]=[];let fetches=0;
  mock(async url=>{fetches++;if(url.includes("missing"))return new Response("Not found",{status:404});
    if(url.includes("external"))return response(dataGLB({asset:{version:"2.0"},images:[{uri:"https://other.example/image.png"}]}));return response(new TextEncoder().encode("<html>login</html>"));});
  const s=new AssetSession(2,st=>states.push(st));
  await assert.rejects(s.acquire(resource("invalid"),parse),/Expected complete GLB/);
  await assert.rejects(s.acquire(resource("missing"),parse),/404/);
  await assert.rejects(s.acquire(resource("external"),parse),/External GLB/);
  await assert.rejects(s.acquire({...resource("cross"),url:"https://other.example/a.glb"},parse),/current origin/);
  assert.equal(fetches,6);assert.equal(states.filter(x=>x.phase==="failed").length,4);s.close();
});
test("queue priority and asset lease; close cancels queued and in-flight, disposes late parse",async()=>{
  clearAssetCache();const order:string[]=[];let releaseFetch:()=>void=()=>{};
  const gate=new Promise<void>(r=>releaseFetch=r);
  mock(async url=>{order.push(url.match(/\/assets\/(.*)\.gz/)?.[1]??url);await gate;return response(bytes);});
  const s=new AssetSession(1);
  const first=s.acquire(resource("first"),parse);
  const low=s.acquire(resource("low"),parse,{priority:1});
  const high=s.acquire(resource("high"),parse,{priority:50});
  releaseFetch();await Promise.all([first,low,high]);assert.deepEqual(order,["first","high","low"]);s.close();
  clearAssetCache();mock(async()=>response(bytes));
  let startParse:()=>void=()=>{},finishParse:(v:number)=>void=()=>{},disposed=0;
  const started=new Promise<void>(r=>startParse=r);
  const pending=new AssetSession(1);
  const loading=pending.acquire(resource("late"),async()=>{startParse();return await new Promise<number>(r=>finishParse=r);},{dispose:()=>disposed++});
  const queued=pending.acquire(resource("queued"),parse);
  await started;pending.close();await assert.rejects(loading,/closed/);await assert.rejects(queued,/closed/);
  finishParse(1);await new Promise(r=>setTimeout(r,0));assert.equal(disposed,1);assert.equal(assetCacheStats().leases,0);
});
test("compressed and expanded byte budgets reject oversized resource",async()=>{
  clearAssetCache();mock(async()=>response(gzipSync(bytes)));const s=new AssetSession(1);
  await assert.rejects(s.acquire({...resource("budget"),maxDecodedBytes:10},parse),/budget/);s.close();
});
test("map contract rejects unknown version/capability, invalid spawn, or missing building",()=>{
  const valid={id:"fixture-map",schemaVersion:1,engineVersion:1,coordinates:"metre-y-up-forward-z",
    modelAsset:resource("map"),requiredCapabilities:["building","physics","navigation","hotspots"],
    floors:1,floorHeight:3.8,bounds:{x0:-5,x1:5,z0:-5,z1:5},spawn:{floor:0,x:0,z:0,yaw:0},
    stations:{},colliders:[],circles:[],zones:[],hotspots:[],nodeGroups:[],sceneObjects:[]} as unknown as OfficeMapPlugin;
  assert.equal(mapCompatibility(valid),null);
  assert.match(mapCompatibility({...valid,schemaVersion:2 as any})!,/version/);
  assert.match(mapCompatibility({...valid,requiredCapabilities:["unknown" as any]})!,/capability/);
  assert.match(mapCompatibility({...valid,spawn:{...valid.spawn,x:9}})!,/spawn/);
  assert.match(mapCompatibility({...valid,modelAsset:{...valid.modelAsset,required:false}})!,/building/);
});
