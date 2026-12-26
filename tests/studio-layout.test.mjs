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
const {furnishStudio}=await import("../client/src/engine/studioFurniture.ts");
const {applyMapFurniture}=await import("../client/src/engine/mapArtDirection.ts");
hooks.deregister();
test("both office resources register without aliasing state",()=>{
  const registry=new PluginRegistry();
  for(const m of [base,map]) registry.register({id:m.id,kind:"map",version:1,label:m.name,
    assets:[m.modelAsset],dependencies:[],capabilities:["building"],credits:[]});
  assert.equal(map.modelAsset.url,base.modelAsset.url);
  assert.equal(map.circles.length,base.circles.length+3);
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

test("each new seat has a clear approach and a collision-free final transition",()=>{
  const seats=[...map.stations.desks,...map.stations.meet,...map.stations.sofa.slice(2),...map.stations.coffeeStools.slice(2)];
  assert.equal(seats.length,18);
  for(const s of seats){
    assert.equal(map.interactions.filter(a=>a.stationId===s.id).length,1);
    const [ax,az]=s.seatApproach;
    for(let i=0;i<=20;i++){
      const x=ax+(s.x-ax)*i/20,z=az+(s.z-az)*i/20;
      for(const c of map.colliders.filter(c=>c.floor===s.floor)){
        const r=Math.max(i?map.bodyRadius:map.navRadius,c.clearance??0);
        if(i&&c.seat&&s.x>c.x0-.12&&s.x<c.x1+.12&&s.z>c.z0-.12&&s.z<c.z1+.12&&Math.hypot(x-s.x,z-s.z)<.95)continue;
        assert.ok(x<=c.x0-r||x>=c.x1+r||z<=c.z0-r||z>=c.z1+r,s.id+" blocked by "+c.label+" at "+i);
      }
      for(const c of map.circles.filter(c=>c.floor===s.floor))
        assert.ok(Math.hypot(x-c.x,z-c.z)>c.r+map.bodyRadius,s.id+" vs "+c.label);
    }
  }
});

test("production GLB geometry: relocate six workstations and seat eight around the original table",async()=>{
  const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
  const {gunzipSync}=await import("node:zlib");
  const {readFileSync}=await import("node:fs");
  const b=gunzipSync(readFileSync(new URL("../client/src/assets/y2-office.glb.gz",import.meta.url)));
  const end=20+b.readUInt32LE(12), d=JSON.parse(b.subarray(20,end));
  // Keep exact transforms, materials' names and vertex buffers. No browser image decoding.
  d.materials=d.materials.map(({name})=>({name}));
  const json=Buffer.alloc(end-20,32);
  const stripped=Buffer.from(JSON.stringify(d));
  assert.ok(stripped.length<=json.length);
  stripped.copy(json);
  json.copy(b,20);
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),"");
  applyMapFurniture(scene,map.artDirection);
  furnishStudio(scene);
  const {Vector3,Raycaster}=await import("three");
  scene.add(...studioDecor(map.floorHeight));
  scene.updateMatrixWorld(true);
  for(const s of [...map.stations.desks,...map.stations.meet,...map.stations.sofa.slice(2),...map.stations.coffeeStools.slice(2)]){
    const rule=map.interactions.find(a=>a.stationId===s.id).meshHits[0];
    const ray=new Raycaster(new Vector3(s.x,s.floor*map.floorHeight+1.24,s.z),new Vector3(0,-1,0));
    const hit=ray.intersectObject(scene,true)[0];
    const names=[];
    for(let o=hit?.object;o;o=o.parent)names.push(o.name);
    assert.ok(names.some(n=>n===rule.ancestorPrefix||n.startsWith(rule.ancestorPrefix+"_")),s.id+" hit "+names.join("/"));
    assert.ok(hit.point.y-s.floor*map.floorHeight>.4&&hit.point.y-s.floor*map.floorHeight<.65,s.id+" seat height "+hit.point.y);
  }
  const work=scene.getObjectByName("011__shared_bench_&_studio_workstations");
  for(const [i,s] of map.stations.desks.entries()){
    const screen=map.hotspots.find(h=>h.id==="desk:"+i);
    for(const [prefix,pt] of [["Source__Office_Chair_12",s],["Oak_desk_screen_",screen],["Source__Desk_10",screen]])
      assert.equal(work.children.filter(o=>o.name.startsWith(prefix)&&Math.hypot(o.position.x-pt.x,o.position.z-pt.z)<.001).length,1);
  }
  const room=scene.getObjectByName("021__round_review_room");
  assert.equal(room.children.filter(o=>o.name.startsWith("StudioForum_")).length,8);
  for(const [i,s] of map.stations.meet.entries()){
    const seat=room.getObjectByName("StudioForum_"+i);
    assert.equal(seat.position.x,s.x);
    assert.equal(seat.position.z,s.z);
    assert.ok(seat.children.some(o=>o.material?.name==="MR_Fabric_Grey"));
    assert.ok(Math.hypot(s.x+1.49*Math.sin(s.yaw)+4.93,s.z+1.49*Math.cos(s.yaw)+3.24)<.001);
  }
});

test("all 18 approach points connect to the lobby or upper landing on a 5cm grid",()=>{
  for(const floor of [0,1]){
    const rects=map.colliders.filter(c=>c.floor===floor), discs=map.circles.filter(c=>c.floor===floor);
    const start=floor?map.stations.wander.find(s=>s.id==="stair-top"):map.spawn;
    const key=(x,z)=>x*1000+z, pad=map.navRadius;
    const queue=[[Math.round(start.x*20),Math.round(start.z*20)]],seen=new Set();
    for(const [i,j] of queue){
      const x=i/20,z=j/20,k=key(i,j);
      if(seen.has(k)||Math.abs(x)>7.30||Math.abs(z)>6.04)continue;
      if(x>5.7&&z>-3.06&&z<4.55)continue;
      if(rects.some(c=>{
        const r=Math.max(pad,c.clearance??0);
        return x>c.x0-r&&x<c.x1+r&&z>c.z0-r&&z<c.z1+r;
      }))continue;
      if(discs.some(c=>Math.hypot(x-c.x,z-c.z)<c.r+pad))continue;
      seen.add(k);
      queue.push([i+1,j],[i-1,j],[i,j+1],[i,j-1]);
    }
    const missing=[];
    for(const s of [...map.stations.desks,...map.stations.meet,...map.stations.sofa.slice(2),...map.stations.coffeeStools.slice(2)]){
      if(s.floor!==floor)continue;
      const [x,z]=s.seatApproach;
      if(!seen.has(key(Math.round(x*20),Math.round(z*20))))missing.push(s.id);
    }
    assert.deepEqual(missing,[]);
  }
});
