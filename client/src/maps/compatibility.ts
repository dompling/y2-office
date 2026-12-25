import type { MapInteractionMeshHit,MapStation,OfficeMapPlugin } from "./types";
import { walkSurfaceHeight } from "../engine/navigationSurface";
import { validateMapArtDirection } from "../engine/mapArtDirection";
import { LOUNGER_REFERENCE_CLIP_LENGTHS,validateLoungerPlan } from "../engine/loungerMotion";
import { rolePlugins } from "../plugins/characters";
const supported=new Set(["building","physics","navigation","two-floor","hotspots"]);
const finite=(...values:number[])=>values.every(Number.isFinite);
const knownLoungerRoles=new Set(rolePlugins.map(role=>role.id));
function validLoungerStation(s:MapStation,map:OfficeMapPlugin):boolean {
  const plan=s.lounger,roles=s.loungerRoleIds;
  if(!plan)return roles===undefined;
  if(s.action!=="stand"||s.coffeePickup!==undefined||s.seatApproach!==undefined||s.seatLift!==undefined||
     s.restPose!==undefined||s.seatForward!==undefined||s.tailLift!==undefined||plan.id!==s.id||
     !Array.isArray(roles)||!roles.length||roles.length>knownLoungerRoles.size||new Set(roles).size!==roles.length||
     roles.some(r=>!knownLoungerRoles.has(r))||!validateLoungerPlan(plan,LOUNGER_REFERENCE_CLIP_LENGTHS))return false;
  const {approach,mounted,exit,mountPath,exitPath}=plan,b=map.bounds;
  if(Math.hypot(approach.x-s.x,approach.z-s.z,approach.y-walkSurfaceHeight(map.walkSupport,map.floorHeight,s.floor,s.x,s.z))>1e-5||
    Math.abs(Math.atan2(Math.sin(approach.heading-s.yaw),Math.cos(approach.heading-s.yaw)))>1e-5)return false;
  if(![approach,mounted,exit,...mountPath.map(k=>k.pose),...exitPath.map(k=>k.pose)].every(p=>p.x>=b.x0&&p.x<=b.x1&&p.z>=b.z0&&p.z<=b.z1))return false;
  return Array.isArray(map.interactions)&&map.interactions.some(i=>i.stationId===s.id&&i.kind==="rest"&&Array.isArray(i.meshHits)&&i.meshHits.length>0);
}
export function mapCompatibility(map:OfficeMapPlugin):string|null{
  if(map.schemaVersion!==1||map.engineVersion!==1) return "Unsupported map schema/engine version";
  if(map.coordinates!=="metre-y-up-forward-z")return "Unsupported map coordinate convention";
  if(!map.id||!map.modelAsset?.id||!map.modelAsset.required||map.modelAsset.kind!=="glb")return "Map building resource required";
  if(!map.requiredCapabilities?.every(c=>supported.has(c)))return "Unsupported required map capability";
  if(!Number.isInteger(map.floors)||map.floors<1||map.floors>2||
     !finite(map.floorHeight)||map.floorHeight<=0) return "Invalid map floors";
  const b=map.bounds;
  if(!b||!finite(b.x0,b.x1,b.z0,b.z1)||b.x0>=b.x1||b.z0>=b.z1)return "Invalid map bounds";
  if(map.walkSupport!==undefined&&(!map.walkArea||map.floors!==1||map.stair||
    !Array.isArray(map.walkSupport)||!map.walkSupport.length||map.walkSupport.length>32||
    map.walkSupport.some(r=>!r||typeof r.sourceName!=="string"||!r.sourceName.trim()||!Array.isArray(r.sourceMeshPrefixes)||!r.sourceMeshPrefixes.length||r.sourceMeshPrefixes.length>8||r.sourceMeshPrefixes.some((n:unknown)=>typeof n!=="string"||!n.trim())||!finite(r.x0,r.x1,r.z0,r.z1,r.y)||
      r.y<=0||r.y>.24||r.x0>=r.x1||r.z0>=r.z1||r.x0<b.x0||r.x1>b.x1||r.z0<b.z0||r.z1>b.z1)))return "Invalid single-floor raised walk support";
  const p=map.spawn;
  if(!p||!finite(p.x,p.z,p.yaw)||p.floor<0||p.floor>=map.floors||
     p.x<b.x0||p.x>b.x1||p.z<b.z0||p.z>b.z1)return "Invalid spawn anchor";
  if(map.floors===2&&(!map.stair||!map.requiredCapabilities.includes("two-floor")))return "Two-floor map requires stair navigation";
  if(!map.stations||!Array.isArray(map.colliders)||!Array.isArray(map.circles)||!Array.isArray(map.zones)||!Array.isArray(map.hotspots)||!Array.isArray(map.nodeGroups)||!Array.isArray(map.sceneObjects))return "Missing map navigation/object manifest";
  for(const c of map.colliders) if(!finite(c.x0,c.x1,c.z0,c.z1,c.floor)||c.x0>c.x1||c.z0>c.z1||c.floor<0||c.floor>=map.floors)return "Invalid collider";
  if(map.taskBoards&&(!Array.isArray(map.taskBoards)||map.taskBoards.length>8||
    new Set(map.taskBoards.map(b=>b.meshName)).size!==map.taskBoards.length||
    map.taskBoards.some(b=>!b.meshName||!b.material||!Number.isInteger(b.floor)||b.floor<0||b.floor>=map.floors)))return "Invalid task board surfaces";
  if(map.officeDisplays&&(!map.officeDisplays.material?.trim()||!Number.isInteger(map.officeDisplays.expectedCount)||map.officeDisplays.expectedCount<1||map.officeDisplays.expectedCount>32))return "Invalid office displays";
  for(const h of map.hotspots) if(!h.id||!finite(h.x,h.y,h.z,h.w,h.h,h.d,h.floor)||h.w<=0||h.h<=0||h.d<=0||h.floor<0||h.floor>=map.floors)return "Invalid interaction anchor";
  if(new Set(map.nodeGroups.map(g=>g.id)).size!==map.nodeGroups.length)return "Duplicate node addresses";
  const treadPick=map.stair?.pickTreads;
  if(treadPick&&(!map.nodeGroups.some(g=>g.id===treadPick.group)||!Array.isArray(treadPick.materialPrefixes)||!treadPick.materialPrefixes.length||treadPick.materialPrefixes.some(p=>typeof p!=="string"||!p.trim())))return "Invalid stair pick source";
  if(map.staticBatchGroupIds&&(!Array.isArray(map.staticBatchGroupIds)||
    new Set(map.staticBatchGroupIds).size!==map.staticBatchGroupIds.length||
    map.staticBatchGroupIds.some(id=>!map.nodeGroups.some(g=>g.id===id&&g.required))))return "Invalid static batch room groups";
  if(map.staticBatchCellMeters!==undefined&&(!map.staticBatchGroupIds?.length||
    !finite(map.staticBatchCellMeters)||map.staticBatchCellMeters<1||map.staticBatchCellMeters>12))return "Invalid static batch spatial cell";
  if(map.wallClearance!==undefined&&(!finite(map.wallClearance)||map.wallClearance<0||map.wallClearance>.9))return "Invalid map wall clearance";
  if(map.stair){
    const s=map.stair;
    if(!finite(s.x0,s.x1,s.zTop,s.zBottom,s.centerX)||s.x1<=s.x0||s.zBottom<=s.zTop||
      s.centerX<=s.x0||s.centerX>=s.x1||(s.treads!==undefined&&(!Number.isInteger(s.treads)||s.treads<2||s.treads>100))||
      (s.railClearance!==undefined&&(!finite(s.railClearance)||s.railClearance<0||s.railClearance>=(s.x1-s.x0)/2))||(s.tailLift!==undefined&&(!finite(s.tailLift)||s.tailLift<0||s.tailLift>1.3)))return "Invalid physical stair profile";
  }
  if(map.cameraOcclusion&&(!finite(map.cameraOcclusion.clearance)||map.cameraOcclusion.clearance<.05||map.cameraOcclusion.clearance>.3||!Array.isArray(map.cameraOcclusion.nodeNameIncludes)||!Array.isArray(map.cameraOcclusion.materialNameIncludes)))return "Invalid camera occlusion profile";
  if(map.cameraOcclusion?.seals){
    if(!Array.isArray(map.cameraOcclusion.seals)||new Set(map.cameraOcclusion.seals.map(s=>s.id)).size!==map.cameraOcclusion.seals.length)return "Invalid interior seam seals";
    for(const s of map.cameraOcclusion.seals)if(!s.id||!s.materialPrefix||!finite(s.x,s.y,s.z,s.width,s.height,s.depth)||s.width<=0||s.height<=0||s.depth<=0||s.width>.5||s.height>.5||s.depth>map.bounds.z1-map.bounds.z0+.5)return "Invalid interior seam seal";
  }
  if(map.cameraOcclusion?.stairCamera){
    const s=map.cameraOcclusion.stairCamera;
    if(!map.stair||!finite(s.inset,s.maxSideYaw)||s.inset<.08||s.inset>=(map.stair.x1-map.stair.x0)/2||s.maxSideYaw<.25||s.maxSideYaw>1.2)return "Invalid stair camera corridor";
  }
  const npcStations=[map.spawn,map.stations.bossSeat,map.stations.bossBoard,...(map.stations.desks??[]),...(map.stations.meet??[]),...(map.stations.sofa??[]),...(map.stations.coffeeStools??[]),map.stations.coffeeBack,map.stations.designSeat,...(map.stations.wander??[])];
  if(npcStations.some(s=>s?.lounger!==undefined||s?.loungerRoleIds!==undefined))return "Lounger must be a player-only station";
  if(npcStations.some(s=>s?.coffeePickup))return "Coffee pickup must be a player-only station";
  if(map.interactionStations&&(!Array.isArray(map.interactionStations)||map.interactionStations.length>64||
    new Set(map.interactionStations.map(s=>s.id)).size!==map.interactionStations.length||
    map.interactionStations.some(s=>!s.id||npcStations.some(n=>n?.id===s.id)||!finite(s.x,s.z,s.yaw,s.floor)||!Number.isInteger(s.floor)||s.floor<0||s.floor>=map.floors||
      s.x<b.x0||s.x>b.x1||s.z<b.z0||s.z>b.z1||!validLoungerStation(s,map)||s.coffeePickup&&(s.action!=="stand"||s.seatApproach!==undefined))))return "Invalid player interaction station";
  if(map.interactions){
    if(!Array.isArray(map.interactions))return "Invalid interaction anchors";
    const stations=[...npcStations,...(map.interactionStations??[])];
    if(new Set(map.interactions.map(i=>i.stationId)).size!==map.interactions.length)return "Duplicate interaction anchors";
    for(const i of map.interactions){
      const s=stations.find(s=>s?.id===i.stationId);
      if(s?.seatApproach&&(!Array.isArray(s.seatApproach)||s.seatApproach.length!==2||!finite(...s.seatApproach)||s.seatApproach[0]<b.x0||s.seatApproach[0]>b.x1||s.seatApproach[1]<b.z0||s.seatApproach[1]>b.z1))return "Invalid seat approach";
      if(s?.seatForward!==undefined&&(!finite(s.seatForward)||s.seatForward<0||s.seatForward>.6)||s?.tailLift!==undefined&&(!finite(s.tailLift)||s.tailLift<0||s.tailLift>1.3))return "Invalid seat pose";
      if(!s||!i.label||(s.action==="stand"&&!s.coffeePickup&&!s.lounger)||s.coffeePickup&&(i.kind!=="coffee"||!i.meshHits?.length)||!["sit","work","coffee","rest"].includes(i.kind)||(i.markerHeight!==undefined&&(!finite(i.markerHeight)||i.markerHeight<.2||i.markerHeight>1.8)))return "Unknown or unusable interaction anchor";
      if(i.meshHits&&(!Array.isArray(i.meshHits)||!i.meshHits.length||i.meshHits.length>16||
        i.meshHits.some((m:MapInteractionMeshHit)=>!m.ancestorPrefix?.trim()||m.material!==undefined&&!m.material.trim()||
          !Array.isArray(m.bounds)||m.bounds.length!==6||!finite(...m.bounds)||m.bounds[0]>=m.bounds[3]||m.bounds[1]>=m.bounds[4]||m.bounds[2]>=m.bounds[5])))return "Invalid physical interaction mesh";
    }
  }
  return validateMapArtDirection(map.artDirection);
}
