import test from "node:test";
import assert from "node:assert/strict";
import { MAP_PLUGINS,mapDiagnostics } from "../client/src/maps";
import { mapCompatibility } from "../client/src/maps/compatibility";
import { qingyuIslandMap } from "../client/src/maps/qingyuIsland";
import { rolePlugins } from "../client/src/plugins/characters";
import type { MapStation,OfficeMapPlugin } from "../client/src/maps/types";

const station=qingyuIslandMap.interactionStations!.find(s=>s.lounger)!;
const changedStation=(patch:Partial<MapStation>):OfficeMapPlugin=>({
  ...qingyuIslandMap,interactionStations:qingyuIslandMap.interactionStations!.map(s=>s.id===station.id?{...s,...patch}:s),
});
test("all three actual map plugins register; only four calibrated island loungers are authorized",()=>{
  assert.equal(MAP_PLUGINS.length,3,JSON.stringify(mapDiagnostics));assert.deepEqual(mapDiagnostics,[]);
  const chairs=qingyuIslandMap.interactionStations!.filter(s=>s.lounger);
  assert.deepEqual(chairs.map(s=>s.id),[0,1,2,3].map(n=>"island-lounger-"+n));
  for(const s of chairs)assert.deepEqual([...s.loungerRoleIds!].sort(),rolePlugins.map(r=>r.id).sort());
});
test("lounger contract rejects unknown or duplicate role, stale id, mismatched pose, ordinary seat fields",()=>{
  const plan=station.lounger!;
  for(const patch of [
    {loungerRoleIds:["unknown"]},{loungerRoleIds:["boss","boss"]},{loungerRoleIds:[]},
    {lounger:{...plan,id:"wrong"}},{x:station.x+.01},{yaw:station.yaw+.1},
    {seatApproach:[0,0] as const},{seatLift:0},{coffeePickup:true as const},{restPose:"recline" as const},
    {lounger:undefined},
  ])assert.ok(mapCompatibility(changedStation(patch)),JSON.stringify(patch));
});
test("lounger contract rejects malformed arrays and unsafe bounds without throwing",()=>{
  const plan=station.lounger!;
  for(const invalid of [
    {...plan,mountPath:null},
    {...plan,mountPath:[null,...plan.mountPath.slice(1)]},
    {...plan,mounted:{...plan.mounted,x:NaN}},
    {...plan,approach:{...plan.approach,x:1e6}},
    {...plan,exitPath:[]}
  ])assert.ok(mapCompatibility(changedStation({lounger:invalid as typeof plan})));
});
test("lounger must be a player-only real rest mesh interaction, ordinary standing anchors stay rejected",()=>{
  const interactions=qingyuIslandMap.interactions!;
  assert.ok(mapCompatibility({...qingyuIslandMap,interactions:interactions.filter(i=>i.stationId!==station.id)}));
  assert.ok(mapCompatibility({...qingyuIslandMap,interactions:interactions.map(i=>i.stationId===station.id?{...i,meshHits:undefined}:i)}));
  assert.ok(mapCompatibility({...qingyuIslandMap,interactions:interactions.map(i=>i.stationId===station.id?{...i,kind:"sit"}:i)}));
  assert.match(mapCompatibility({...qingyuIslandMap,stations:{...qingyuIslandMap.stations,wander:[...qingyuIslandMap.stations.wander!,station]}})??"",/player-only/);
  assert.ok(mapCompatibility(changedStation({lounger:undefined,loungerRoleIds:undefined})));
});
