import type {OfficeMapPlugin,MapStation} from "../../maps/types";
import {expansionFence,expandedNavigation,type CompiledExpansion} from "../../../../server/src/world/expansion";
const {originZ}=expansionFence;
import {gymFence} from "../../../../server/src/world/gymExpansion";
export function expansionStations(c:CompiledExpansion):MapStation[]{
  return c.slots.map(s=>({id:"annex-seat-"+s.item,floor:0,x:s.support[0],z:s.support[2],yaw:s.yaw,
    action:"rest",zone:s.item.startsWith("gym-")?"gym-lockers":"cardroom",restPose:"sit",seatLift:.25,seatForward:0,seatApproach:[s.approach[0],s.approach[2]]}));
}
export function expandedMap(base:OfficeMapPlugin,c:CompiledExpansion):OfficeMapPlugin{
  const seats=expansionStations(c);
  const exercise:MapStation[]=c.gymStations.map(s=>({id:"annex-gym-"+s.item,floor:0,x:s.support[0],z:s.support[2],yaw:s.yaw,
    action:"stand",zone:s.zone,gymActivity:s.activity,
    ...(s.deckAccess?{seatApproach:[s.approach[0],s.approach[2]] as const}:{}),
  }));
  const stations=[...seats,...exercise];
  return {...base,...expandedNavigation(base,c),stations:{...base.stations,wander:[...base.stations.wander,...stations]},
    interactions:[...(base.interactions??[]),...seats.map(s=>({stationId:s.id,label:s.zone==="cardroom"?"棋牌室 · 入座":"更衣区 · 长凳",kind:"sit" as const,
      meshHits:[{ancestorPrefix:"annex-furniture-"+s.id.slice("annex-seat-".length),bounds:[s.x-.35,0,s.z-.35,s.x+.35,1.05,s.z+.35] as const}]})),
      ...c.gymStations.map(s=>({stationId:"annex-gym-"+s.item,label:s.label,kind:"rest" as const,markerHeight:s.lift+.12,
        meshHits:[{ancestorPrefix:"annex-furniture-"+s.item,bounds:s.bounds}]}))],
    zones:[...base.zones,{id:"cardroom",name:"棋牌室",floor:0,point:[0,originZ+1.4],look:[0,originZ+4.2],ring:true},...(c.hasGym?[{id:"gym-entry",name:"健身房",floor:0,point:[gymFence.entry[0],gymFence.entry[1]] as [number,number],look:[-10.0,10.8] as [number,number],ring:true}]:[])]};
}
