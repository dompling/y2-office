import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as THREE from "three";
import { MAP_PLUGINS, mapDiagnostics } from "../client/src/maps";
import { pluginRegistry } from "../client/src/plugins";
import { mintTemplate, rolePlugins } from "../client/src/plugins/characters";
import { MapPackIndex } from "../client/src/plugins/mapPack";
import { AssetSession, assetCacheStats, clearAssetCache } from "../client/src/plugins/assetRuntime";
import { mountSceneObject } from "../client/src/plugins/sceneObjectsRuntime";
import type { AssetResource } from "../client/src/plugins/types";
Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.local/"),configurable:true});
Object.defineProperty(globalThis,"self",{value:globalThis,configurable:true});
function readResource(resource:AssetResource):Buffer {
  return fs.readFileSync(new URL(resource.url,import.meta.url));
}
function doc(resource:AssetResource){
  const buf=zlib.gunzipSync(readResource(resource));
  assert.equal(buf.subarray(0,4).toString(),"glTF");
  assert.equal(buf.readUInt32LE(8),buf.length);
  return JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)).toString());
}
test("three actual model bundles expose all required node addresses using Three name sanitation",()=>{
  assert.equal(MAP_PLUGINS.length,3,JSON.stringify(mapDiagnostics));assert.deepEqual(mapDiagnostics,[]);
  for(const map of MAP_PLUGINS){
    const d=doc(map.modelAsset),nodes=d.nodes.map((n:any)=>{const o=new THREE.Object3D();
      o.name=THREE.PropertyBinding.sanitizeNodeName(n.name??"");return o;});
    d.nodes.forEach((n:any,i:number)=>{for(const c of n.children??[])nodes[i]!.add(nodes[c]!);});
    const root=new THREE.Group();
    for(const n of d.scenes[d.scene??0].nodes)root.add(nodes[n]!);
    const index=new MapPackIndex(map.id,root,map.nodeGroups),summary=index.summary();
    assert.equal(summary.addresses,d.nodes.length+1);
    assert.ok(summary.groups.every(g=>g.count>0));
    assert.ok(!index.setOptionalGroupVisible(map.nodeGroups[0]!.id,false));
    assert.throws(()=>new MapPackIndex(map.id,root,[{id:"missing",label:"absent",pathPrefix:"zzzz-unknown",required:true}]),/missing required/);
    console.log("BUNDLE",map.id,"addresses",summary.addresses,"groups",summary.groups.map(g=>g.id+":"+g.count).join(","));
  }
});
test("shared template and all seven runtime role files contain expected assets",()=>{
  const template=doc(mintTemplate);
  assert.equal(template.skins[0].joints.length,26);assert.equal(template.animations.length,30);
  assert.equal(rolePlugins.length,7);pluginRegistry.validateDependencies();
  for(const role of rolePlugins){
    const diffuse=readResource(role.diffuse);assert.equal(diffuse.subarray(0,3).toString("hex"),"ffd8ff");
    const hd=readResource(role.diffuseHD);assert.equal(hd.subarray(0,3).toString("hex"),"ffd8ff");
    assert.equal(role.diffuseHD.required,false);assert.ok(hd.length<role.diffuseHD.maxTransferBytes);
    const dimensions=(jpeg:Buffer)=>{let off=2;while(off+9<jpeg.length&&jpeg[off]===255){const marker=jpeg[off+1],n=jpeg.readUInt16BE(off+2);if(marker===192||marker===194)return [jpeg.readUInt16BE(off+7),jpeg.readUInt16BE(off+5)];off+=2+n;}throw Error("JPEG size marker absent");};
    assert.deepEqual(dimensions(diffuse),[512,512]);assert.deepEqual(dimensions(hd),[1024,1024]);
    assert.ok(diffuse.length<=role.diffuse.maxTransferBytes);
    if(role.accessory){
      const prop=doc(role.accessory);
      for(const i of prop.scenes[0].nodes)assert.ok(["Head","Chest"].includes(prop.nodes[i].extras.attached_to));
      assert.ok(!prop.images?.length);
    }
  }
});
test("real standalone accessory GLB can be mounted and unloaded as an independent data model object",async()=>{
  clearAssetCache();const role=rolePlugins.find(r=>r.id==="hana")!;
  const actual=role.accessory!;
  const bytes=readResource(actual);
  globalThis.fetch=async()=>new Response(bytes as BodyInit);
  const session=new AssetSession(1);
  const scene=new THREE.Scene(),targets:THREE.Object3D[]=[];
  const box=new THREE.BoxGeometry(),cylinder=new THREE.CylinderGeometry();
  const mounted=await mountSceneObject({kind:"model",id:"fixture",asset:actual,floor:0,x:1,y:2,z:3,hotspot:"tasks"},
    {scene,floorHeight:3.8,targets,art:()=>{throw Error("not used")},assets:session,box,cylinder});
  assert.equal(scene.children.length,1);assert.deepEqual(mounted.root.position.toArray(),[1,2,3]);assert.ok(targets.length>=1);
  assert.equal(assetCacheStats().leases,1);mounted.unmount();mounted.unmount();assert.equal(scene.children.length,0);
  assert.equal(targets.length,0);assert.equal(assetCacheStats().leases,0);session.close();box.dispose();cylinder.dispose();
});
test("new tech map's original collider geometry has conservative connected standing anchors",()=>{
  const map=MAP_PLUGINS.find(m=>m.id==="lumen-station")!,r=.36,step=.24;
  const free=(x:number,z:number)=>Math.hypot(x,z)<=map.walkArea!.radius-r&&
    !map.colliders.some(c=>x>=c.x0-r&&x<=c.x1+r&&z>=c.z0-r&&z<=c.z1+r)&&
    !map.circles.some(c=>Math.hypot(x-c.x,z-c.z)<c.r+r);
  const q=(i:number,j:number)=>i+","+j;
  const grid=new Set<string>();
  for(let i=-50;i<=50;i++)for(let j=-50;j<=50;j++)if(free(i*step,j*step))grid.add(q(i,j));
  const a=map.spawn,first=q(Math.round(a.x/step),Math.round(a.z/step)),seen=new Set([first]),queue=[first];
  while(queue.length){const [i,j]=queue.shift()!.split(",").map(Number) as [number,number];
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]] as const){const k=q(i+di,j+dj);if(grid.has(k)&&!seen.has(k)){seen.add(k);queue.push(k);}}}
  const s=map.stations,all=[map.spawn,s.bossSeat,s.bossBoard,...s.desks,...s.meet,...s.sofa,...s.coffeeStools,s.coffeeBack,s.designSeat,...s.wander];
  assert.equal(all.length,34);
  for(const p of all){assert.ok(free(p.x,p.z),p.id);assert.ok([...seen].some(k=>{const [i,j]=k.split(",").map(Number) as [number,number];return Math.hypot(i*step-p.x,j*step-p.z)<.4}),p.id);}
  console.log("TECH",all.length,"safe anchors",seen.size,"connected grid nodes");
});
