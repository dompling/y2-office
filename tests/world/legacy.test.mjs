import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {MAP_PLUGINS:maps,mapDiagnostics,DEFAULT_MAP_ID,saveMapId,loadSavedMapId}=await import("../../client/src/maps/index.ts");
const {legacyStations}=await import("../../client/src/world/runtime/legacyStations.ts");
const {createNavigation}=await import("../../client/src/world/runtime/navigation.ts");
const {WorldManager}=await import("../../client/src/engine/worldManager.ts");
const {PreparedAssets}=await import("../../client/src/engine/preparedAssets.ts");
hooks.deregister();

// Golden bitstreams sampled from the original OfficeScene.free at 00fa6adb,
// including the seat exemption boundary, broad-phase fallback and both floors.
const golden={
  "y2-office":[61322,"d0dd006b1e175c998a2259d8725d1e46731e1486ad8957f3fe1129958837a544"],
  "qingyu-island":[30639,"e79e904f36056c808e7b977d402dce12920d1913978d01a028d76e87b2d643f6"],
  "lumen-station":[30647,"94324c6ba55b7bb24253c73213fbe4091ea3bdbbb84db945d876f12a5056713b"],
  "y2-office-v2":[61382,"b4108c15d0327fc1f5b7b7282a37702b89ab9db4a840955bd5a703bcfa0ec11b"],
};
export function sample(map,free){
  const digest=createHash("sha256");
  const b=map.bounds;let checks=0;
  function probe(...args){digest.update(free(...args)?"1":"0");checks++;}
  for(let f=0;f<map.floors;f++){
    for(let i=0;i<=100;i++)for(let j=0;j<=100;j++)
      for(const radius of [undefined,map.navRadius??.27,.45])
        probe(f,b.x0+i*(b.x1-b.x0)/100,b.z0+j*(b.z1-b.z0)/100,radius);
    for(const c of map.colliders.filter(c=>c.floor===f)){
      const x=(c.x0+c.x1)/2,z=(c.z0+c.z1)/2;
      for(const dx of [0,.94,.95,.96])probe(f,x+dx,z,.2,[[x,z]]);
    }
  }
  return [checks,digest.digest("hex")];
}

test("legacy registry and persisted selection remain compatible",()=>{
  assert.deepEqual(mapDiagnostics,[]);
  assert.deepEqual(maps.map(m=>m.id),Object.keys(golden));
  assert.equal(DEFAULT_MAP_ID,"y2-office");
  const saved=new Map();
  globalThis.window={localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}};
  try{
    for(const map of maps){
      saveMapId(map.id);assert.equal(loadSavedMapId(),map.id);
      saveMapId("absent");assert.equal(loadSavedMapId(),map.id);
    }
  }finally{delete globalThis.window;}
});
for(const map of maps){
  test(map.id+" collision parity",()=>{
    const before=JSON.stringify(map),nav=createNavigation(map,true);
    assert.deepEqual(sample(map,nav.free),golden[map.id]);
    assert.equal(JSON.stringify(map),before);
  });
  test(map.id+" station assignment and player-only anchors",()=>{
    const {npc,player,assign}=legacyStations(map);
    for(const s of map.interactionStations??[]){
      assert.ok(player.includes(s));assert.ok(!npc.includes(s));
    }
    const team=["boss","desk","desk","desk","desk","design","coffee"].map((kind,id)=>({
      kind,id,isBoss:id===0,deskIndex:id-1,status:"meeting"
    }));
    const targets=assign(team,{discussing:true,bossDeveloping:false});
    const s=map.stations;
    assert.equal(targets.get(0),map.id==="y2-office-v2"?s.meet[6]:s.bossBoard);
    for(let i=1;i<=6;i++)assert.equal(targets.get(i),s.meet[(i-1)%s.meet.length]??null);
    if(map.id==="y2-office-v2")assert.equal(new Set(targets.values()).size,7);
    assert.equal(assign(team,{discussing:true,bossDeveloping:true}).get(0),s.bossSeat);
  });
}
test("cancelled world cannot publish, leases released once, active slot survives discard",()=>{
  const world=new WorldManager({id:maps[0].id,key:0});
  let released=0;
  function begin(id){
    const assets=new PreparedAssets();
    assets.add("building",{value:{},release:()=>released++},()=>{});
    return world.begin(key=>({slot:{key,id},release:()=>{assets.close();assets.close();}}));
  }
  const stale=begin(maps[1].id);
  const next=begin(maps[2].id);
  assert.equal(world.commit(stale.slot.key),null);
  assert.equal(world.active.key,0);
  assert.equal(world.commit(next.slot.key),next.slot);
  begin(maps[3].id);world.discard();
  assert.equal(world.active,next.slot);
  assert.equal(released,3);
});
