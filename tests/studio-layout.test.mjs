// Node 24 CPU checks. Only the bundler's model URL is substituted.
import {registerHooks} from "node:module";
import {test} from "node:test";
import assert from "node:assert/strict";
const hooks=registerHooks({resolve(spec,ctx,next){
  if(spec.endsWith("y2-office.glb.gz")) return {shortCircuit:true,url:"data:text/javascript,export default 'office.glb.gz'"};
  return next(spec.startsWith(".")&&!spec.endsWith(".ts")?spec+".ts":spec,ctx);
}});
const {studioMap:map}=await import("../client/src/maps/studio.ts");
const {y2OfficeMap:base}=await import("../client/src/maps/y2Office.ts");
const {studioDecor}=await import("../client/src/engine/studioDecor.ts");
const {PluginRegistry}=await import("../client/src/plugins/types.ts");
const {validateMapArtDirection}=await import("../client/src/engine/mapArtDirection.ts");
hooks.deregister();
test("both office resources register without aliasing state",()=>{
  const registry=new PluginRegistry();
  for(const m of [base,map]) registry.register({id:m.id,kind:"map",version:1,label:m.name,
    assets:[m.modelAsset],dependencies:[],capabilities:["building"],credits:[]});
  assert.equal(map.modelAsset.url,base.modelAsset.url);
  assert.equal(map.circles.length,base.circles.length+1);
  assert.equal(validateMapArtDirection(map.artDirection),null);
  assert.notDeepEqual(map.artDirection.materials,base.artDirection.materials);
});
test("tree clears all floor-one destinations, chair approaches and navigation margins",()=>{
  const tree=map.circles.at(-1);
  function clear(x,z,extra=0){
    assert.ok(Math.hypot(x-tree.x,z-tree.z)>tree.r+map.navRadius+extra,[x,z].join(","));
  }
  for(const st of [map.spawn,...Object.values(map.stations).flat(),...map.interactionStations]){
    if(st.floor!==0)continue;
    clear(st.x,st.z);
    if(st.seatApproach)clear(...st.seatApproach);
  }
  for(const zone of map.zones)if(!zone.floor)clear(...zone.point);
  for(const c of map.colliders)if(!c.floor)clear(Math.max(c.x0,Math.min(tree.x,c.x1)),Math.max(c.z0,Math.min(tree.z,c.z1)),map.navRadius);
});
test("two finite opaque floor meshes within vertical bounds",()=>{
  const meshes=studioDecor(map.floorHeight);
  assert.equal(meshes.length,2);
  for(const [i,m] of meshes.entries()){
    assert.equal(m.userData.mapFloor,i);
    assert.equal(m.position.y,i*map.floorHeight);
    assert.equal(m.material.transparent,false);
    const g=m.geometry;
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.y>0&&g.boundingBox.max.y<map.floorHeight);
    assert.ok(g.attributes.position.count/3<4000);
    g.dispose();m.material.dispose();
  }
});

test("lobby reaches both aisles and all ground zone anchors on a 10 cm grid",()=>{
  // Conservative 2D clearance probe, independent of the runtime pathfinder.
  const {x0,x1,z0,z1}=map.bounds, pad=map.navRadius+.05;
  const rects=map.colliders.filter(c=>c.floor===0);
  const circles=map.circles.filter(c=>c.floor===0);
  const key=(x,z)=>x*1000+z;
  const queue=[[Math.round(map.spawn.x*10),Math.round(map.spawn.z*10)]],seen=new Set();
  for(const [i,j] of queue){
    const x=i/10,z=j/10,k=key(i,j);
    if(seen.has(k)||x<x0+pad||x>x1-pad||z<z0+pad||z>z1-pad)continue;
    if(rects.some(c=>x>=c.x0-pad&&x<=c.x1+pad&&z>=c.z0-pad&&z<=c.z1+pad))continue;
    if(circles.some(c=>Math.hypot(x-c.x,z-c.z)<=c.r+pad))continue;
    seen.add(k);
    queue.push([i+1,j],[i-1,j],[i,j+1],[i,j-1]);
  }
  const points=map.zones.filter(z=>!z.floor).map(z=>z.point);
  for(const [x,z] of [...points,[-.8,-.6],[2,-.6]]){
    assert.ok(seen.has(key(Math.round(x*10),Math.round(z*10))),[x,z].join(","));
  }
});
