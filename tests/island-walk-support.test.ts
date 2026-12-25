import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {PropertyBinding} from "three";
import {qingyuIslandMap} from "../client/src/maps/qingyuIsland";
import {mapCompatibility} from "../client/src/maps/compatibility";
import {nextWalkSurface,raisedWalkingHeight,walkSurfaceHeight} from "../client/src/engine/navigationSurface";
import type {MapWalkSupport} from "../client/src/maps/types";
const map=qingyuIslandMap,support=map.walkSupport!,height=map.floorHeight;
const H=(x:number,z:number)=>walkSurfaceHeight(support,height,0,x,z);
const r=(n:number)=>Math.round(n*1e6)/1e6;

test("real island GLB darkwood base and cedar/earth plank rectangles prove declared support, only measured narrow seams bridge",()=>{
  const bytes=gunzipSync(fs.readFileSync(new URL(map.modelAsset.url,import.meta.url)));
  assert.equal(bytes.subarray(0,4).toString(),"glTF");
  const l=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+l).toString()),bin=bytes.subarray(l+28);
  const parents=new Map<number,number>();
  doc.nodes.forEach((n:any,i:number)=>{for(const c of n.children??[])parents.set(c,i);});
  function pos(id:number):number[][]{
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView];assert.equal(a.componentType,5126);assert.equal(a.type,"VEC3");
    const stride=v.byteStride??12,off=(v.byteOffset??0)+(a.byteOffset??0);
    return Array.from({length:a.count},(_,i)=>[0,1,2].map(k=>bin.readFloatLE(off+i*stride+k*4)));
  }
  function inds(id:number):number[]{
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],size=a.componentType===5123?2:a.componentType===5125?4:1;
    assert.ok([5121,5123,5125].includes(a.componentType));
    const stride=v.byteStride??size,off=(v.byteOffset??0)+(a.byteOffset??0);
    return Array.from({length:a.count},(_,i)=>size===1?bin.readUInt8(off+i*stride):size===2?bin.readUInt16LE(off+i*stride):bin.readUInt32LE(off+i*stride));
  }
  const base:Omit<MapWalkSupport,"sourceMeshPrefixes">[]=[],planks:typeof base=[];
  let baseTriangles=0,topTriangles=0;
  for(let id=0;id<doc.nodes.length;id++){
    const n=doc.nodes[id],source=parents.get(id);if(n.mesh===undefined||source===undefined)continue;
    const name=PropertyBinding.sanitizeNodeName(n.name??""),sourceName=PropertyBinding.sanitizeNodeName(doc.nodes[source].name??"");
    if(!support.some(q=>q.sourceName===sourceName))continue;
    const lower=name==="Surface__darkwood",upper=name==="Surface__cedar"||name==="Surface__earth";
    if(!lower&&!upper)continue;
    for(let p:number|undefined=id;p!==undefined;p=parents.get(p)){
      const node=doc.nodes[p];assert.ok(!["matrix","translation","rotation","scale"].some(k=>node[k]!==undefined));
    }
    const y=lower?.118:.1915;
    assert.ok(support.some(q=>q.y===y&&q.sourceName===sourceName&&q.sourceMeshPrefixes.includes(name)));
    for(const primitive of doc.meshes[n.mesh].primitives){
      const vertices=pos(primitive.attributes.POSITION),indices=inds(primitive.indices),triangles:number[][][]=[];
      for(let i=0;i<indices.length;i+=3){
        const a=vertices[indices[i]!]!,b=vertices[indices[i+1]!]!,c=vertices[indices[i+2]!]!;
        const up=(b[2]!-a[2]!)*(c[0]!-a[0]!)-(b[0]!-a[0]!)*(c[2]!-a[2]!);
        if(up>1e-8&&[a,b,c].every(v=>Math.abs(v[1]!+(map.modelYOffset??0)-y)<1e-5))triangles.push([a,b,c]);
      }
      assert.equal(triangles.length%2,0);
      if(lower)baseTriangles+=triangles.length;else topTriangles+=triangles.length;
      for(let i=0;i<triangles.length;i+=2){
        const pair=triangles.slice(i,i+2),points=pair.flat();
        const xs=points.map(v=>v[0]!),zs=points.map(v=>v[2]!),x0=r(Math.min(...xs)),x1=r(Math.max(...xs)),z0=r(Math.min(...zs)),z1=r(Math.max(...zs));
        const corners=new Set(points.map(v=>r(v[0]!)+","+r(v[2]!)));
        assert.equal(corners.size,4);for(const x of [x0,x1])for(const z of [z0,z1])assert.ok(corners.has(x+","+z));
        const area=pair.reduce((sum,t)=>{const [a,b,c]=t as [number[],number[],number[]];return sum+((b[2]!-a[2]!)*(c[0]!-a[0]!)-(b[0]!-a[0]!)*(c[2]!-a[2]!))/2;},0);
        assert.ok(Math.abs(area-(x1-x0)*(z1-z0))<1e-4);
        (lower?base:planks).push({sourceName,x0,x1,z0,z1,y});
      }
    }
  }
  assert.equal(baseTriangles,14);assert.equal(topTriangles,200);assert.equal(planks.length,100);
  const groups=new Map<string,typeof planks>();
  for(const p of planks){const key=[p.sourceName,p.x0,p.x1].join(":");const a=groups.get(key)??[];a.push(p);groups.set(key,a);}
  const merged:typeof planks=[];
  for(const a of groups.values()){
    a.sort((a,b)=>a.z0-b.z0);let row:typeof planks[number]|undefined;
    for(const p of a){
      if(!row||p.z0-row.z1>.0141){if(row)merged.push(row);row={...p};}
      else{assert.ok(p.z0-row.z1<=.0131);row.z1=Math.max(row.z1,p.z1);}
    }if(row)merged.push(row);
  }
  assert.equal(merged.length,7);
  const signature=(a:Omit<MapWalkSupport,"sourceMeshPrefixes">[])=>a.map(q=>[q.sourceName,q.x0,q.x1,q.z0,q.z1,q.y].join(":")).sort();
  assert.deepEqual(signature([...base,...merged]),signature([...support]));
});

test("raised island surface does not lift the sand, water or unsupported groups, and four lounger approaches remain original",()=>{
  assert.equal(H(map.spawn.x,map.spawn.z),.1915);
  assert.equal(H(-.2,-3),.1915);
  assert.equal(H(-.6,-1.8),0);
  assert.equal(H(-2.4,3.9),.118); // real exposed apron, not a fictional upper plank
  assert.equal(H(0,9.6),0);
  assert.equal(H(-.2,-3.085),.1915); // 13mm seam between real planks
  for(const st of map.interactionStations??[]){
    assert.equal(H(st.x,st.z),0);
    assert.equal(st.lounger?.approach.y,0);
  }
  assert.equal(walkSurfaceHeight(undefined,3.8,1,0,0),3.8);
});

test("same-floor physical substeps cross both real deck levels and never bypass collision/invalid saved height",()=>{
  const route=[{x:-.6,z:-1.8},{x:-.2,z:-3},{x:-.6,z:-1.8}];
  let root={...route[0]!,y:0},max=0,sawTop=false;
  for(const end of route.slice(1)){
    const start={...root},steps=Math.ceil(Math.hypot(end.x-start.x,end.z-start.z)/.05);
    for(let i=1;i<=steps;i++){
      const x=start.x+(end.x-start.x)*i/steps,z=start.z+(end.z-start.z)*i/steps;
      const y=nextWalkSurface(undefined,height,1,root,x,z,()=>true,support);
      assert.notEqual(y,null);max=Math.max(max,Math.abs(y!-root.y));sawTop||=y===.1915;
      assert.equal(y,H(x,z));root={x,y:y!,z};
    }
  }
  assert.equal(root.y,0);assert.ok(sawTop&&max<=.19150001);
  assert.equal(nextWalkSurface(undefined,height,1,{x:-.2,y:.1915,z:-3},0,-3,()=>true,support),.1915);
  assert.equal(nextWalkSurface(undefined,height,1,{x:-.2,y:0,z:-3},0,-3,()=>true,support),null);
  assert.equal(nextWalkSurface(undefined,height,1,{x:-.2,y:.1915,z:-3},-.3,-3,()=>false,support),null);
  assert.equal(nextWalkSurface(undefined,height,1,{x:0,y:0,z:9.6},0,9.7,()=>false,support),null);
});

test("short visual support lift is directional, never underneath the real step or near an unrelated parallel path",()=>{
  const patch=[{x0:0,x1:1,z0:0,z1:1,y:.1915,sourceName:"fixture",sourceMeshPrefixes:["plank"]}];
  let previous=0,maxJump=0;
  for(let i=0;i<=68;i++){
    const x=-.48+i*.01,y=raisedWalkingHeight(patch,x,.5,.02,0);
    assert.ok(y>=walkSurfaceHeight(patch,1,0,x,.5)-1e-7);
    assert.ok(y>=previous-1e-7&&y<=.1915);
    maxJump=Math.max(maxJump,y-previous);previous=y;
  }
  assert.ok(maxJump<.023);assert.equal(raisedWalkingHeight(patch,-.05,.5,0,.02),0);
  assert.equal(raisedWalkingHeight(patch,.5,.5,.02,0),.1915);
  // Real browser departing heel at z=-2.567, root z=-2.489 (edge
  // -2.562) was 7.5cm buried when the old linear lift settled early.
  assert.equal(raisedWalkingHeight(support,-.3746558186,-2.4893625334,-.05,.15),.1915);
  assert.equal(raisedWalkingHeight(patch,-.41,.5,.02,0),0);
});

test("map compatibility rejects broad, nonfinite or incompatible raised support declarations",()=>{
  assert.equal(mapCompatibility(map),null);
  assert.equal(mapCompatibility({...map,walkArea:undefined}),"Invalid single-floor raised walk support");
  assert.equal(mapCompatibility({...map,walkSupport:[{...support[0]!,y:1}]}),"Invalid single-floor raised walk support");
  assert.equal(mapCompatibility({...map,walkSupport:[{...support[0]!,x0:NaN}]}),"Invalid single-floor raised walk support");
  assert.equal(mapCompatibility({...map,walkSupport:[{...support[0]!,sourceMeshPrefixes:[]}]}),"Invalid single-floor raised walk support");
});
