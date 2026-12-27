import type {OfficeMapPlugin,MapStation} from "../../maps/types";
import {expansionFence,expandedNavigation,type CompiledExpansion} from "../../../../server/src/world/expansion";
const {originZ}=expansionFence;
export function expansionStations(c:CompiledExpansion):MapStation[]{
  return c.slots.map(s=>({id:"annex-seat-"+s.item,floor:0,x:s.support[0],z:s.support[2],yaw:s.yaw,
    action:"rest",zone:"cardroom",restPose:"sit",seatLift:.25,seatForward:0,seatApproach:[s.approach[0],s.approach[2]]}));
}
export function expandedMap(base:OfficeMapPlugin,c:CompiledExpansion):OfficeMapPlugin{
  const stations=expansionStations(c);
  return {...base,...expandedNavigation(base,c),stations:{...base.stations,wander:[...base.stations.wander,...stations]},
    interactions:[...(base.interactions??[]),...stations.map(s=>({stationId:s.id,label:"棋牌室 · 入座",kind:"sit" as const,
      meshHits:[{ancestorPrefix:"annex-furniture-"+s.id.slice("annex-seat-".length),bounds:[s.x-.35,0,s.z-.35,s.x+.35,1.05,s.z+.35] as const}]}))],
    zones:[...base.zones,{id:"cardroom",name:"棋牌室",floor:0,point:[0,originZ+1.4],look:[0,originZ+4.2],ring:true}]};
}
