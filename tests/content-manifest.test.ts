import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {PluginRegistry} from "../client/src/plugins/types";
import {registerContentPacksJson,type ContentPackPolicy} from "../client/src/plugins/contentManifest";
import {pluginRegistry} from "../client/src/plugins";
import {rolePlugins} from "../client/src/plugins/characters";
import {MAP_PLUGINS,mapDiagnostics} from "../client/src/maps";
import {AssetSession,assetCacheStats,clearAssetCache} from "../client/src/plugins/assetRuntime";
import {mountSceneObject} from "../client/src/plugins/sceneObjectsRuntime";
import sample from "../examples/content-packs/hana-emblem.pack.json";

Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.local/"),configurable:true});
Object.defineProperty(globalThis,"self",{value:globalThis,configurable:true});
const policy:ContentPackPolicy={pageHref:"https://fixture.local/muse/view",baseHref:"https://fixture.local/muse/build/",
 assetUrls:new Map([["hana-accessory","./assets/hana-accessory.glb.gz"]])};
function registry(){const r=new PluginRegistry();for(const p of pluginRegistry.list())r.register(p);r.validateDependencies();return r;}
const fresh=()=>JSON.parse(JSON.stringify(sample)) as typeof sample;
const pack=(r:PluginRegistry,v:unknown=sample,p=policy)=>registerContentPacksJson(JSON.stringify(v),r,p);
const original=rolePlugins.find(r=>r.id==="hana")!.accessory!;
const compressed=fs.readFileSync(new URL(original.url,import.meta.url)),decoded=gunzipSync(compressed);
const response=(b:Buffer)=>new Response(b as BodyInit);
test("compiled v1 maps remain compatible and v2 data-only sample mounts actual authorized model with immutable hash and lease",async()=>{
 const r=registry(),before=r.list().length;
 assert.equal(MAP_PLUGINS.length,3);assert.deepEqual(mapDiagnostics,[]);
 assert.equal(createHash("sha256").update(decoded).digest("hex"),sample.assets[0]!.sha256);
 const [p]=pack(r);assert.ok(p?.model);
 assert.equal(p.plugin.contentContract?.schemaVersion,2);assert.equal(r.get(p.plugin.id),p.plugin);
 assert.equal(p.model.asset.url,"https://fixture.local/muse/build/assets/hana-accessory.glb.gz");
 assert.equal(Object.isFrozen(p.plugin),true);assert.equal(Object.isFrozen(p.model.asset),true);
 assert.throws(()=>{p.model!.asset.sha256="0".repeat(64);},TypeError);
 clearAssetCache();let fetched=0;globalThis.fetch=async()=>{fetched++;return response(compressed);};
 const scene=new THREE.Scene(),session=new AssetSession(1),box=new THREE.BoxGeometry(),cylinder=new THREE.CylinderGeometry(),targets:THREE.Object3D[]=[];
 try{
  const mounted=await mountSceneObject(p.model,{scene,floorHeight:3.8,targets,art:()=>{throw Error("unused")},assets:session,box,cylinder});
  assert.equal(fetched,1);assert.equal(scene.children.length,1);assert.ok(targets.length>0);assert.equal(assetCacheStats().leases,1);
  assert.ok(targets.every(t=>t.userData.ownerId==="tasks"));
  mounted.unmount();mounted.unmount();
  assert.equal(scene.children.length,0);assert.equal(targets.length,0);assert.equal(assetCacheStats().leases,0);
  r.unregister(p.plugin.id);assert.equal(r.list().length,before);
 }finally{session.close();box.dispose();cylinder.dispose();clearAssetCache();}
});
test("invalid schema, engine, capability, version, dependency, URL, digest, model and code fields reject before publishing",()=>{
 const r=registry(),n=r.list().length;
 const cases:[string,(v:any)=>void,RegExp][]=[
  ["schema",v=>{v.schemaVersion=3},/schema version/],
  ["engine",v=>{v.engine={min:2,max:3}},/engine version/],
  ["capability",v=>v.requiredCapabilities.push("remote.code"),/capability/],
  ["version",v=>{v.version=0},/plugin version/],
  ["missing dep",v=>{v.dependencies[0].id="missing"},/Missing plugin dependency/],
  ["dep revision",v=>{v.dependencies[0].minVersion=2;v.dependencies[0].maxVersion=3},/Incompatible plugin dependency version/],
  ["external",v=>{delete v.assets[0].assetKey;v.assets[0].url="https://external.local/a"},/current origin/],
  ["ambiguous",v=>{v.assets[0].url="/a"},/exactly one/],
  ["asset binding",v=>{v.assets[0].assetKey="missing"},/Missing builder asset binding/],
  ["digest",v=>{v.assets[0].sha256="xyz"},/SHA-256/],
  ["budget",v=>{v.assets[0].maxTransferBytes=26*1024*1024},/transfer budget/],
  ["aggregate budget",v=>{v.assets[0].maxTransferBytes=16*1024*1024;v.assets.push({...v.assets[0],id:"example/other-model"})},/Combined content pack byte budget/],
  ["map contract",v=>{v.kind="map";delete v.model;v.requiredCapabilities=["asset.glb","map.building"]},/Map content metadata requires/],
  ["model ref",v=>{v.model.asset="outside"},/required local GLB/],
  ["hotspot",v=>{v.model.hotspot="javascript:alert(1)"},/Unsupported model hotspot/],
  ["code",v=>{v.script="alert(1)"},/Unknown content pack field/],
  ["credit",v=>{v.credits=[]},/provenance/],
 ];
 for(const [name,mutate,match] of cases){const v=fresh();mutate(v);assert.throws(()=>pack(r,v),match,name);assert.equal(r.list().length,n,name);assert.equal(r.get(sample.id),undefined);}
 const a=fresh(),b=fresh();a.id="example/a";b.id="example/b";a.assets[0]!.id="example/a/model";a.model.asset=a.assets[0]!.id;b.assets[0]!.id="example/b/model";b.model.asset=b.assets[0]!.id;
 a.dependencies=[{id:b.id,minVersion:1,maxVersion:1}];b.dependencies=[{id:a.id,minVersion:1,maxVersion:1}];
 assert.throws(()=>pack(r,[a,b]),/Cyclic/);assert.equal(r.list().length,n);assert.equal(r.get(a.id),undefined);
 // Batch duplicate resource and dependency bounds are transactional as well.
 a.dependencies=[];b.dependencies=[];b.assets[0]!.id=a.assets[0]!.id;b.model.asset=b.assets[0]!.id;
 assert.throws(()=>pack(r,[a,b]),/duplicate resource/i);assert.equal(r.list().length,n);
 assert.equal(pack(r).length,1);assert.throws(()=>pack(r),/duplicate plugin/i);assert.equal(r.list().length,n+1);
 console.log("CONTENT NEGATIVES",cases.length+3,"registry remained atomic");
});
test("verified decoded hash accepts actual gzip/plain and never invokes parser on wrong pins or stale mutated cache",async()=>{
 clearAssetCache();
 const [p]=pack(registry());assert.ok(p?.model);
 const asset=p.model.asset;let fetched=0,parsed=0,plain=false;
 globalThis.fetch=async()=>{fetched++;return response(plain?decoded:compressed);};
 const s=new AssetSession(1);const parse=async(b:ArrayBuffer)=>{parsed++;return b.byteLength};
 try{
  const first=await s.acquire(asset,parse,{attempts:1});assert.equal(first.value,decoded.length);
  const same=await s.acquire(asset,parse,{attempts:1});assert.equal(same.value,decoded.length);assert.equal(fetched,1);assert.equal(parsed,2);
  plain=true;const other=await s.acquire({...asset,id:"example/plain"},parse,{attempts:1});assert.equal(other.value,decoded.length);assert.equal(fetched,2);
  await assert.rejects(s.acquire({...asset,sha256:"0".repeat(64)},parse,{attempts:1}),/SHA-256 content hash mismatch/);
  assert.equal(fetched,3);assert.equal(parsed,3);
  await assert.rejects(s.acquire({...asset,sha256:"invalid"},parse,{attempts:1}),/SHA-256 pin/);assert.equal(fetched,3);
  first.release();same.release();other.release();assert.equal(assetCacheStats().leases,0);
  const mutating={...asset,id:"example/mutating"};
  await s.load(mutating,async b=>{new Uint8Array(b)[21]^=1;return 1;},{attempts:1});
  await assert.rejects(s.load(mutating,parse,{attempts:1}),/SHA-256 content hash mismatch/);
  assert.equal(parsed,3);assert.equal(fetched,4);
  assert.equal(assetCacheStats().leases,0);
  console.log("CONTENT DIGEST",asset.sha256,"decoded bytes",decoded.length,"fetches",fetched,"verified parses",parsed);
 }finally{s.close();clearAssetCache();}
});
