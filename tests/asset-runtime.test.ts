import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { AssetSession, assetCacheStats, clearAssetCache, sameOriginUrl, compiledAssetUrls, registerCompiledDelivery, type AssetStatus } from "../client/src/plugins/assetRuntime.ts";
import { compiledAsset, PluginRegistry, glbResource, textureResource, type AssetPlugin } from "../client/src/plugins/types.ts";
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
test("verified transport can overlap first-frame gate without parsing early",async()=>{
  clearAssetCache();let reached=()=>{},open=()=>{},fetched=0,parsed=0;
  const held=new Promise<void>(r=>open=r),waiting=new Promise<void>(r=>reached=r);
  const sha256=createHash("sha256").update(bytes).digest("hex");
  mock(async()=>{fetched++;return response(bytes);});
  const s=new AssetSession(2);const pending=s.acquire({...resource("gated"),sha256},async b=>{parsed++;return parse(b);},
    {attempts:1,beforeParse:()=>{reached();return held;}});
  await waiting;assert.equal(fetched,1);assert.equal(parsed,0);open();
  const value=await pending;assert.equal(parsed,1);assert.equal(value.value,bytes.byteLength);s.close();
  // Integrity failure must never reach the gate or the parser.
  const bad=new AssetSession(1);let called=false;
  await assert.rejects(bad.acquire({...resource("gated-bad"),sha256:"0".repeat(64)},parse,{attempts:1,beforeParse:async()=>{called=true;}}),/hash mismatch/);
  assert.equal(called,false);bad.close();clearAssetCache();
});
test("closing while gated cancels parser and never creates a lease",async()=>{
  clearAssetCache();let reached=()=>{},open=()=>{},parsed=0;
  const gate=new Promise<void>(r=>open=r),waiting=new Promise<void>(r=>reached=r);
  mock(async()=>response(bytes));const s=new AssetSession(1);
  const pending=s.acquire(resource("cancel-gate"),async b=>{parsed++;return parse(b);},
    {beforeParse:()=>{reached();return gate;}});
  await waiting;s.close();await assert.rejects(pending,/closed/);open();await new Promise(r=>setTimeout(r,0));
  assert.equal(parsed,0);assert.equal(assetCacheStats().leases,0);clearAssetCache();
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
  assert.match(mapCompatibility({...valid,staticBatchCellMeters:8})!,/spatial cell/);
});

test("same-origin URLs follow browser base and canonical origin/port/encoding, never ambiguous authorities",()=>{
 const page="https://preview.local:443/muse/space/route",base="https://PREVIEW.local/muse/build/";
 assert.equal(sameOriginUrl("assets/hero%20model.glb?rev=2#ignored",page,base).href,"https://preview.local/muse/build/assets/hero%20model.glb?rev=2");
 assert.equal(sameOriginUrl("/assets/x.glb",page,base).href,"https://preview.local/assets/x.glb");
 assert.equal(sameOriginUrl("https://PREVIEW.local:443/assets/%E6%B5%8B%E8%AF%95.glb",page,base).origin,"https://preview.local");
 assert.equal(sameOriginUrl("../x.glb",page,base).pathname,"/muse/x.glb");
 assert.equal(sameOriginUrl("http://preview.local:80/x","http://preview.local/page").origin,"http://preview.local");
 const invalid=["https://x.preview.local/a","https://preview.local.example/a","http://preview.local/a","https://preview.local:444/a",
  "//preview.local/a","//other.local/a","https://name@preview.local/a","https://a:b@preview.local/a",
  "https:preview.local/a","https:///preview.local/a","https://preview.local\\@other.local/a",
  "javascript:void(0)","data:application/octet-stream;base64,AA==","blob:https://preview.local/x","file:///tmp/a",
  " https://preview.local/x","/a\nb","/a%2fb","/a%5cb","/a%00b","/a%ZZ"];
 for(const raw of invalid)assert.throws(()=>sameOriginUrl(raw,page,base),/current origin/,raw);
 assert.throws(()=>sameOriginUrl("./assets/x",page,"https://other.local/root/"),/current origin/);
 // Compiled bundle assets may resolve against the shell's asset base
 // origin (phone shell: page and base differ, or the page document is
 // not HTTP at all); absolute data-driven URLs stay page-origin only.
 const shell={allowBaseOrigin:true};
 assert.equal(sameOriginUrl("./assets/x.glb.gz",page,"https://other.local/root/",shell).href,"https://other.local/root/assets/x.glb.gz");
 assert.equal(sameOriginUrl("./assets/x.glb.gz","about:srcdoc","https://gateway.local/spaces/v2/abc/",shell).href,"https://gateway.local/spaces/v2/abc/assets/x.glb.gz");
 assert.throws(()=>sameOriginUrl("https://other.local/assets/x.glb.gz",page,"https://other.local/root/",shell),/current origin/);
 assert.throws(()=>sameOriginUrl("//other.local/assets/x",page,"https://other.local/root/",shell),/current origin/);
 assert.throws(()=>sameOriginUrl("./assets/x","about:srcdoc","about:srcdoc",shell),/current origin/);
});
test("same relative resource changes cache identity with base; invalid warm cache never bypasses URL policy",async()=>{
 clearAssetCache();
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 let base="https://preview.local/muse/a/";
 Object.defineProperty(globalThis,"document",{configurable:true,value:{get baseURI(){return base;}}});
 const urls:string[]=[];const data=(n:number)=>dataGLB({asset:{version:"2.0"},extras:{revision:n}});
 const read=async(b:ArrayBuffer)=>{const v=new DataView(b);return JSON.parse(new TextDecoder().decode(new Uint8Array(b,20,v.getUint32(12,true)))).extras.revision};
 mock(async (url,init)=>{
  assert.equal(init?.mode,"same-origin");assert.equal(init?.credentials,"same-origin");assert.equal(init?.redirect,"error");
  urls.push(url);return response(data(url.includes("/muse/a/")?1:2));
 });
 const r={...resource("same-relative"),url:"./library/model.glb"},session=new AssetSession(1);
 try{
  const a=await session.acquire(r,read);assert.equal(a.value,1);
  const canon=await session.acquire({...r,url:"https://PREVIEW.local:443/muse/a/library/model.glb#display"},read);
  assert.equal(canon.value,1);assert.equal(urls.length,1);
  base="https://preview.local/muse/b/";
  const b=await session.acquire(r,read);assert.equal(b.value,2);assert.equal(urls.length,2);
  assert.deepEqual(urls,["https://preview.local/muse/a/library/model.glb","https://preview.local/muse/b/library/model.glb"]);
  // Arbitrary relative data-pack URLs never acquire compiled CORS privileges.
  base="https://other.local/muse/b/";
  await assert.rejects(session.acquire(r,read),/current origin/);
  await assert.rejects(session.load({...r,url:"//preview.local/x"},read),/current origin/);
  await assert.rejects(session.load({...r,url:"https://other.local/x.glb"},read),/current origin/);
  assert.equal(urls.length,2);
  a.release();canon.release();b.release();assert.equal(assetCacheStats().leases,0);
 }finally{session.close();if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;clearAssetCache();}
});
test("queued and retried resource keeps its resolved request URL and rejects redirect responses",async()=>{
 clearAssetCache();let base="https://preview.local/muse/a/";
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{get baseURI(){return base;}}});
 const urls:string[]=[];let release=()=>{};
 const wait=new Promise<void>(r=>release=r);
 const s=new AssetSession(1);
 try{
   mock(async(url,init)=>{assert.equal(init?.redirect,"error");urls.push(url);if(url.includes("hold"))await wait;return response(bytes);});
   const hold=s.acquire(resource("hold"),parse);
   const queued=s.acquire({...resource("queued-origin"),url:"./queued.glb"},parse);
   base="https://preview.local/muse/b/";release();
   await Promise.all([hold,queued]);assert.ok(urls.includes("https://preview.local/muse/a/queued.glb"));
   mock(async()=>{const r=response(bytes);Object.defineProperty(r,"redirected",{value:true});return r;});
   await assert.rejects(s.acquire({...resource("redirect"),url:"./redir.glb"},parse,{attempts:1}),/redirects/);
 }finally{s.close();if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;clearAssetCache();}
});
test("compiled bundle asset loads relative in a srcdoc shell and falls back to page origin",async()=>{
 clearAssetCache();
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 const oldLocation=Object.getOwnPropertyDescriptor(globalThis,"location");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://gateway.local/spaces/v2/abc/"}});
 Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("about:srcdoc")});
 const seen:string[]=[];
 const s=new AssetSession(1);
 try{
  // Relative fetch is exactly how the browser loaded the bundle.
  mock(async(url,init)=>{seen.push(url);assert.equal(init?.mode,"cors");assert.equal(init?.redirect,"follow");return response(bytes);});
  const a=await s.acquire({...resource("compiled-a"),url:"./assets/compiled-a.glb.gz"},parse);
  assert.equal(a.value,bytes.length);assert.deepEqual(seen,["https://gateway.local/spaces/v2/abc/assets/compiled-a.glb.gz"]);a.release();
  // Relative address dead (404): page-origin address is tried next.
  Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("https://preview.local/spaces/v2/abc/")});
  seen.length=0;
  mock(async url=>{seen.push(url);return url.startsWith("https://gateway.local/")?new Response("no",{status:404}):response(bytes);});
  const b=await s.acquire({...resource("compiled-b"),url:"./assets/compiled-b.glb.gz"},parse);
  assert.equal(b.value,bytes.length);
  assert.deepEqual(seen,["https://gateway.local/spaces/v2/abc/assets/compiled-b.glb.gz","https://preview.local/spaces/v2/abc/assets/compiled-b.glb.gz"]);
  b.release();
  // A redirected compiled asset (signed gateway URL) is accepted;
  // bytes are still validated.
  mock(async()=>{const r=response(bytes);Object.defineProperty(r,"redirected",{value:true});return r;});
  const c=await s.acquire({...resource("compiled-c"),url:"./assets/compiled-c.glb.gz"},parse);
  assert.equal(c.value,bytes.length);c.release();
 }finally{s.close();
  if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;
  if(oldLocation)Object.defineProperty(globalThis,"location",oldLocation);
  clearAssetCache();}
});


test("compiled provenance cannot be granted by a matching data-only filename; cache and queue freeze candidate bases",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 let base="https://gateway.local/build-a/";
 Object.defineProperty(globalThis,"document",{configurable:true,value:{get baseURI(){return base;}}});
 clearAssetCache();const seen:string[]=[];
 const s=new AssetSession(1);
 const r=glbResource("compiled-immutable","./assets/rig.glb.gz",10000,10000);
 // JSON strips trusted in-process symbol even when all public fields match.
 const data=JSON.parse(JSON.stringify(r));assert.equal(data[compiledAsset],undefined);
 try{
  mock(async(url,init)=>{seen.push(url);assert.equal(init?.mode,"cors");return response(bytes);});
  await assert.rejects(s.acquire(data,parse),/current origin/);
  await assert.rejects(s.acquire({...data,url:"./library/model.glb"},parse),/current origin/);
  assert.equal(seen.length,0);
  const first=await s.acquire(r,parse);first.release();
  base="https://gateway.local/build-b/";
  const second=await s.acquire(r,parse);second.release();
  assert.deepEqual(seen,["https://gateway.local/build-a/assets/rig.glb.gz","https://gateway.local/build-b/assets/rig.glb.gz"]);
  let release=()=>{};const hold=new Promise<void>(r=>release=r);
  mock(async(url)=>{seen.push(url);if(url.includes("holding"))await hold;return response(bytes);});
  const holding=s.acquire(glbResource("holding","./assets/holding.glb.gz",10000,10000),parse);
  const queued=s.acquire(glbResource("queued-compiled","./assets/queued.glb.gz",10000,10000),parse);
  base="https://gateway.local/build-c/";release();
  const results=await Promise.all([holding,queued]);results.forEach(r=>r.release());
  assert.ok(seen.includes("https://gateway.local/build-b/assets/queued.glb.gz"));
  assert.ok(!seen.includes("https://gateway.local/build-c/assets/queued.glb.gz"));
 }finally{s.close();if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;clearAssetCache();}
});

test("compiled fallback rejects a stale but structurally valid GLB and reaches correct decoded SHA before parsing",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://gateway.local/build/"}});
 clearAssetCache();const seen:string[]=[];const s=new AssetSession(1);
 const good=dataGLB({asset:{version:"2.0"},extras:{revision:2}});
 const bad=dataGLB({asset:{version:"2.0"},extras:{revision:1}});
 const r={...glbResource("compiled-pinned","./assets/rig.glb.gz",10000,10000),
   sha256:createHash("sha256").update(good).digest("hex")};
 let parsed=0;
 try{
  mock(async(url)=>{seen.push(url);return response(url.startsWith("https://gateway.local")?bad:good);});
  const lease=await s.acquire(r,async b=>{parsed++;assert.deepEqual(Buffer.from(b),good);return b.byteLength;},{attempts:1});
  lease.release();assert.equal(parsed,1);
  assert.deepEqual(seen,["https://gateway.local/build/assets/rig.glb.gz","https://preview.local/assets/rig.glb.gz"]);
 }finally{s.close();if(old)Object.defineProperty(globalThis,"document",old);else delete (globalThis as {document?:unknown}).document;clearAssetCache();}
});


test("compiled address planning uses actual deploy mount, entry directory and blob origin without query leakage",()=>{
 const urls=compiledAssetUrls("./assets/rig-x.glb.gz",{
   pageHref:"about:srcdoc",baseHref:"about:srcdoc",moduleHref:"blob:https://office.example/opaque-id",
   effectiveOrigin:"https://office.example",entryHref:"https://static.example/spaces/v2/abc/assets/app-1.js?private=secret",
   assetBaseHref:"https://gateway.example/site/abc/assets/?ticket=private",secureContext:true});
 assert.deepEqual(urls,[
  "https://gateway.example/site/abc/assets/rig-x.glb.gz",
  "https://static.example/spaces/v2/abc/assets/rig-x.glb.gz",
  "https://office.example/assets/rig-x.glb.gz",
  "https://static.example/assets/rig-x.glb.gz",
  "https://gateway.example/assets/rig-x.glb.gz"]);
 assert.ok(urls.every(x=>!x.includes("private")&&!x.includes("secret")));
 assert.deepEqual(compiledAssetUrls("assets/rig-x.glb.gz",{pageHref:"https://office.example/space/abc",baseHref:"https://office.example/space/abc"}),[
  "https://office.example/space/assets/rig-x.glb.gz","https://office.example/space/abc/assets/rig-x.glb.gz","https://office.example/assets/rig-x.glb.gz"]);
 assert.deepEqual(compiledAssetUrls("./assets/rig-x.glb.gz",{pageHref:"about:srcdoc",moduleHref:"https://office.example/space/abc/app.js"}),[
  "https://office.example/space/abc/assets/rig-x.glb.gz","https://office.example/assets/rig-x.glb.gz"]);
 assert.deepEqual(compiledAssetUrls("./assets/rig-x.glb.gz",{pageHref:"blob:https://office.example/blob-id"}),["https://office.example/assets/rig-x.glb.gz"]);
 assert.deepEqual(compiledAssetUrls("./assets/rig-x.glb.gz",{pageHref:"about:srcdoc",effectiveOrigin:"https://office.example"}),["https://office.example/assets/rig-x.glb.gz"]);
});
test("compiled candidates reject loopback, mixed content, bogus authorities and opaque contexts",()=>{
 for(const s of ["http://localhost:80/","http://dev.localhost/","http://127.1/","http://127.0.0.2/","http://0.0.0.0/","http://[::1]/","http://[::ffff:127.0.0.1]/","file:///tmp/artifact/","about:srcdoc","blob:null/xyz","https://user:secret@unknown.example/","https://unknown.example/a%2fb/"]){
  assert.deepEqual(compiledAssetUrls("./assets/x",{pageHref:s,baseHref:s,moduleHref:s,effectiveOrigin:s,entryHref:s,assetBaseHref:s}),[],s);
 }
 assert.deepEqual(compiledAssetUrls("./assets/x",{pageHref:"https://office.example/mount/",baseHref:"http://cdn.example/mount/",entryHref:"http://cdn.example/assets/app.js"}),[
  "https://office.example/mount/assets/x","https://office.example/assets/x"]);
 for(const raw of ["https://evil.example/assets/x","//evil.example/assets/x","./assets/../x","./assets/x?auth=secret","/assets/x","file:///assets/x","./assets/%2e%2e","./assets/x/y"]){
  assert.deepEqual(compiledAssetUrls(raw,{baseHref:"https://office.example/"}),[],raw);
 }
 assert.deepEqual(compiledAssetUrls("./assets/x",{pageHref:"http://192.168.50.12:8080/preview/",baseHref:"http://192.168.50.12:8080/preview/"}),[
  "http://192.168.50.12:8080/preview/assets/x","http://192.168.50.12:8080/assets/x"]);
});
test("opaque browser runtime uses only observed app entry or explicit host assets base and leaves data packs locked",async()=>{
 const keys=["document","location","origin","isSecureContext"] as const;
 const old=keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
 clearAssetCache();const s=new AssetSession(1),seen:string[]=[];
 const set=(key:typeof keys[number],value:unknown)=>Object.defineProperty(globalThis,key,{configurable:true,value});
 const asset=glbResource("opaque-entry","./assets/x.glb.gz",10000,10000);
 const entry={type:"module",src:"https://office.example/actual/assets/index-xyz.js?session=private",hasAttribute:(key:string)=>key==="data-y2-entry"};
 const data=JSON.parse(JSON.stringify(asset));
 try{
  set("location",new URL("about:srcdoc"));set("origin","null");set("isSecureContext",true);
  set("document",{baseURI:"about:srcdoc",querySelectorAll:()=>[entry],querySelector:()=>null,referrer:"https://outside.example/session?secret=y"});
  mock(async(url,init)=>{seen.push(url);assert.equal(init?.mode,"cors");assert.equal(init?.credentials,"same-origin");return new Response(bytes,{headers:{"content-type":"model/gltf-binary"}});});
  await assert.rejects(s.acquire(data,parse,{attempts:1}),/current origin/);
  const first=await s.acquire(asset,parse,{attempts:1});first.release();
  assert.deepEqual(seen,["https://office.example/actual/assets/x.glb.gz"]);
  // Host base comes from an explicit trusted HTML meta tag; ordinary
  // referrer and a JSON resource cannot confer the same authority.
  set("document",{baseURI:"about:srcdoc",querySelectorAll:()=>[],querySelector:(selector:string)=>selector.includes("y2-compiled-assets-base")?{content:"https://gateway.example/real/mount/assets/"}:null});
  const second=await s.acquire(asset,parse,{attempts:1});second.release();
  assert.deepEqual(seen,["https://office.example/actual/assets/x.glb.gz","https://gateway.example/real/mount/assets/x.glb.gz"]);
  assert.equal(assetCacheStats().leases,0);
  set("document",{baseURI:"about:srcdoc",querySelectorAll:()=>[],querySelector:()=>null,referrer:"https://outside.example/?secret=y"});
  await assert.rejects(s.acquire(asset,parse,{attempts:1}),(e:Error)=>/no usable HTTP\(S\) address/.test(e.message)&&e.message.includes("page=about:")&&!e.message.includes("outside")&&!e.message.includes("secret"));
  assert.equal(seen.length,2);
 }finally{s.close();for(const [key,descriptor] of old){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}clearAssetCache();}
});
test("compiled fetch requires full HTTP200, rejects wrong MIME/unsafe final URLs and preserves binary magic checks",async()=>{
 const s=new AssetSession(1);let parsed=0;const read=async(b:ArrayBuffer)=>{parsed++;return b.byteLength;};
 const make=(id:string)=>glbResource(id,"./assets/"+id+".glb.gz",10000,10000);
 try{
  mock(async()=>new Response(bytes,{status:206,headers:{"content-type":"model/gltf-binary"}}));
  await assert.rejects(s.acquire(make("partial"),read,{attempts:1}),/HTTP 206/);
  mock(async()=>new Response(bytes,{headers:{"content-type":"text/html; charset=utf-8"}}));
  await assert.rejects(s.acquire(make("wrong-mime"),read,{attempts:1}),/unexpected resource MIME text\/html/);
  mock(async()=>{const r=new Response(bytes,{headers:{"content-type":"application/octet-stream"}});Object.defineProperty(r,"url",{value:"http://127.0.0.1/assets/x.glb.gz"});return r;});
  await assert.rejects(s.acquire(make("bad-final"),read,{attempts:1}),/response has no usable HTTP/);
  mock(async()=>new Response(new TextEncoder().encode("<html>not a GLB</html>"),{headers:{"content-type":"application/octet-stream"}}));
  await assert.rejects(s.acquire(make("fake-binary"),read,{attempts:1}),/Expected complete GLB/);
  assert.equal(parsed,0);
  mock(async()=>new Response(gzipSync(bytes),{headers:{"content-type":"application/gzip"}}));
  const ok=await s.acquire(make("valid-gzip"),read,{attempts:1});assert.equal(ok.value,bytes.length);ok.release();
  const jpeg=new Uint8Array([0xff,0xd8,0xff,0xd9]);
  mock(async()=>new Response(jpeg,{headers:{"content-type":"image/jpeg"}}));
  const tex=await s.acquire(textureResource("valid-jpeg","./assets/photo.jpg"),read,{attempts:1});assert.equal(tex.value,4);tex.release();
  assert.equal(parsed,2);
 }finally{s.close();clearAssetCache();}
});


test("actual HTTP attempts preserve order, unique source provenance and parser fallback",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 const seen:string[]=[],states:AssetStatus[]=[];
 const entry={type:"module",src:"https://entry.local/world/assets/index-1.js",hasAttribute:(k:string)=>k==="data-y2-entry"};
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://base.local/deploy/",querySelectorAll:()=>[entry],querySelector:()=>({content:"https://host.local/assets/"})}});
 const session=new AssetSession(1,st=>states.push(st));
 try{
  mock(async url=>{seen.push(url);
   if(seen.length===1)throw new TypeError("Failed to fetch");
   if(seen.length===2)return new Response("missing",{status:404});
   if(seen.length===3)return new Response("<html>login</html>",{headers:{"content-type":"text/html"}});
   if(seen.length===4)return response(dataGLB({asset:{version:"2.0"},extras:{badParser:true}}));
   return response(bytes);
  });
  const lease=await session.acquire(glbResource("all-address-order","./assets/ordered.glb.gz",10000,10000),async data=>{
   if(Buffer.from(data).includes("badParser"))throw new Error("Invalid model parser content");
   return data.byteLength;
  },{attempts:1});
  lease.release();
  const results=states.find(x=>x.phase==="ready")?.addressAttempts;
  assert.equal(results?.length,5);
  assert.deepEqual(results?.map(a=>a.outcome),["failure","failure","failure","failure","success"]);
  assert.match(results?.[0]?.reason??"",/Failed to fetch/);
  assert.match(results?.[1]?.reason??"",/404/);
  assert.match(results?.[2]?.reason??"",/unexpected resource MIME/);
  assert.match(results?.[3]?.reason??"",/Invalid model parser content/);
  assert.deepEqual(results?.map(a=>a.address),seen);
  assert.equal(new Set(seen).size,5);
 }finally{session.close();clearAssetCache();if(old)Object.defineProperty(globalThis,"document",old);else Reflect.deleteProperty(globalThis,"document");}
});

test("one canonical HTTP address failure uses only exact registered compiled lazy module plus decoded SHA",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 const states:AssetStatus[]=[],seen:string[]=[];let modules=0,parses=0;
 const raw="./assets/one-address-fallback.glb.gz";
 const payload={base64:gzipSync(bytes).toString("base64"),sha256:createHash("sha256").update(bytes).digest("hex")};
 registerCompiledDelivery(raw,async()=>{modules++;return payload;});
 const entry={type:"module",src:"https://preview.local/assets/main.js",hasAttribute:()=>true};
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://preview.local/",querySelectorAll:()=>[entry],querySelector:()=>({content:"https://preview.local/assets/"})}});
 const session=new AssetSession(1,st=>states.push(st));
 try{
  mock(async (url,init)=>{seen.push(url);assert.equal(init?.credentials,"same-origin");throw new TypeError("Failed to fetch");});
  const r=glbResource("one-address-module",raw,10000,10000);
  const acquired=await session.acquire(r,async data=>{parses++;assert.deepEqual(Buffer.from(data),bytes);return data.byteLength;},{attempts:1});acquired.release();
  const attempts=states.find(x=>x.phase==="ready")?.addressAttempts;
  assert.equal(seen.length,1);assert.equal(modules,1);assert.equal(parses,1);
  assert.deepEqual(attempts?.map(a=>[a.transport,a.outcome]),[["http","failure"],["bundle-module","success"]]);
  assert.equal(attempts?.[0]?.address,"https://preview.local/assets/one-address-fallback.glb.gz");
  assert.ok((attempts?.[0]?.sources.length??0)>=4);
  assert.equal(attempts?.[0]?.reason,"Failed to fetch");
  assert.equal(attempts?.[1]?.address,"bundle-module:one-address-fallback.glb.gz");
  // JSON serialization strips the provenance Symbol. It must never use
  // the registered module even when the emitted URL matches exactly.
  await assert.rejects(session.acquire(JSON.parse(JSON.stringify(r)),parse,{attempts:1}),/Failed to fetch/);
  assert.equal(modules,1);assert.equal(seen.length,2);
 }finally{session.close();clearAssetCache();if(old)Object.defineProperty(globalThis,"document",old);else Reflect.deleteProperty(globalThis,"document");}
});

test("all-failed diagnostics list every real attempt and redact query secrets",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document"),states:AssetStatus[]=[];
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://gateway.local/mount/"}});
 const raw="./assets/all-failed-fallback.glb.gz";let modules=0,requests=0;
 registerCompiledDelivery(raw,async()=>{modules++;throw new Error("Module failed https://auth.local/assets/file.js?token=private-secret");});
 const session=new AssetSession(1,s=>states.push(s));
 try{
  mock(async(url)=>{requests++;if(url.startsWith("https://gateway.local/mount"))throw new TypeError("Failed to fetch");return new Response("missing",{status:404});});
  await assert.rejects(session.acquire(glbResource("all-failed-module",raw,10000,10000),parse,{attempts:1}),(e:Error)=>
    /tried 3 asset addresses/.test(e.message)&&/Failed to fetch/.test(e.message)&&/HTTP 404/.test(e.message)&&
    /bundle-module:all-failed-fallback/.test(e.message)&&!e.message.includes("private-secret")&&e.message.includes("?[redacted]"));
  const failed=states.find(a=>a.phase==="failed");
  assert.equal(requests,3);assert.equal(modules,1);assert.equal(failed?.addressAttempts?.length,4);
  assert.ok(failed?.addressAttempts?.every(a=>a.outcome==="failure"));
  assert.ok(!JSON.stringify(failed).includes("private-secret"));
 }finally{session.close();clearAssetCache();if(old)Object.defineProperty(globalThis,"document",old);else Reflect.deleteProperty(globalThis,"document");}
});

test("registered compiled module in genuinely opaque context rejects wrong hash and performs no HTTP request",async()=>{
 const keys=["document","location","origin","isSecureContext"] as const;
 const old=keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
 const set=(key:typeof keys[number],value:unknown)=>Object.defineProperty(globalThis,key,{configurable:true,value});
 const raw="./assets/opaque-wrong-pin.glb.gz";let requests=0,parsed=0;
 registerCompiledDelivery(raw,async()=>({base64:gzipSync(bytes).toString("base64"),sha256:"0".repeat(64)}));
 const session=new AssetSession(1);
 try{
  set("location",new URL("about:srcdoc"));set("origin","null");set("isSecureContext",true);
  set("document",{baseURI:"about:blank",querySelectorAll:()=>[],querySelector:()=>null});
  mock(async()=>{requests++;return response(bytes);});
  await assert.rejects(session.acquire(glbResource("opaque-module-pin",raw,10000,10000),async()=>{parsed++;return 1;},{attempts:1}),e=>e instanceof Error&&/SHA-256 content hash mismatch/.test(e.message)&&/tried 0 asset addresses/.test(e.message));
  assert.equal(requests,0);assert.equal(parsed,0);
 }finally{session.close();clearAssetCache();for(const [key,descriptor] of old){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}
});


test("build registered opaque or nonstandard imports work without extending origin trust",async()=>{
 const keys=["document","location","origin","isSecureContext"] as const;
 const old=keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
 const set=(key:typeof keys[number],value:unknown)=>Object.defineProperty(globalThis,key,{configurable:true,value});
 const payload={base64:gzipSync(bytes).toString("base64"),sha256:createHash("sha256").update(bytes).digest("hex")};
 const signed="https://preview.local/delivery/one?token=private-secret",unknown="https://outside.example/delivery/other?secret=private-value";
 registerCompiledDelivery(signed,async()=>payload,"role-source.glb.gz");
 registerCompiledDelivery(unknown,async()=>payload,"other-source.glb.gz");
 const seen:string[]=[],states:AssetStatus[]=[];const session=new AssetSession(1,s=>states.push(s));
 try{
  set("location",new URL("https://preview.local/"));set("origin","https://preview.local");set("isSecureContext",true);
  set("document",{baseURI:"https://preview.local/",querySelectorAll:()=>[],querySelector:()=>null});
  mock(async url=>{seen.push(url);throw new TypeError("Failed to fetch");});
  const a=await session.acquire(glbResource("signed-emitted",signed,10000,10000),parse,{attempts:1});a.release();
  const b=await session.acquire(glbResource("unobserved-emitted",unknown,10000,10000),parse,{attempts:1});b.release();
  assert.deepEqual(seen,[signed]);
  const ready=states.filter(s=>s.phase==="ready");
  assert.equal(ready[0]?.addressAttempts?.[0]?.address,"https://preview.local/delivery/one?[redacted]");
  assert.equal(ready[0]?.addressAttempts?.[1]?.address,"bundle-module:role-source.glb.gz");
  assert.deepEqual(ready[1]?.addressAttempts?.map(a=>a.transport),["bundle-module"]);
  assert.ok(!JSON.stringify(ready).includes("private-secret")&&!JSON.stringify(ready).includes("private-value"));
 }finally{session.close();clearAssetCache();for(const [key,descriptor] of old){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}}
});

test("generated compiled delivery pin rejects wrong HTTP bytes before parse, then verifies exact module bytes",async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,"document");
 const raw="./assets/generated-pin-http.glb.gz";
 const expected=createHash("sha256").update(bytes).digest("hex"),wrong=dataGLB({asset:{version:"2.0"},extras:{wrong:true}});
 const payload={base64:gzipSync(bytes).toString("base64"),sha256:expected};
 let modules=0,parses=0,requests=0;
 registerCompiledDelivery(raw,async()=>{modules++;return payload;},"generated-pin-http.glb.gz",expected);
 Object.defineProperty(globalThis,"document",{configurable:true,value:{baseURI:"https://preview.local/",querySelectorAll:()=>[],querySelector:()=>null}});
 const session=new AssetSession(1);
 try{
  mock(async()=>{requests++;return response(wrong);});
  const r=glbResource("generated-pin-http",raw,10000,10000);
  const result=await session.acquire(r,async data=>{parses++;assert.deepEqual(Buffer.from(data),bytes);return data.byteLength;},{attempts:1});
  result.release();assert.equal(requests,1);assert.equal(parses,1);assert.equal(modules,1);
  await assert.rejects(session.acquire({...r,sha256:"0".repeat(64)},parse,{attempts:1}),/integrity pin mismatch/);
  assert.equal(requests,1);
 }finally{session.close();clearAssetCache();if(old)Object.defineProperty(globalThis,"document",old);else Reflect.deleteProperty(globalThis,"document");}
});
