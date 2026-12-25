import type { LoungerKey,LoungerPlan } from "../engine/loungerMotion";
import type { MapInteraction,MapStation } from "./types";

/** Measured against the shipped Sunny lounge mesh47 (scale .94,
 * modelYOffset -.17) and the actual normalized Mint skin in OfficeScene.
 * No normal navigation collider exemption is needed: the physical actor
 * remains at the ground-side approach while the special visual motion runs.
 * The fifth chair and the hammock have no proven overhead/mount clearance.
 */
const calibratedRoles=["boss","duolaa","hana","ziggy","hengheng","gemini","dabao"] as const;
type Calibration={
  center:readonly [number,number];degrees:number;
  side:readonly [number,number];arc:number;
  bounds:readonly [number,number,number,number,number,number];
};
const calibrated:readonly Calibration[]=[
  {center:[2.77,.71],degrees:155,side:[.13,1.75],arc:.41,bounds:[2.029,-.006,-.268,3.35,1.018,1.690]},
  {center:[4.10,.67],degrees:155,side:[.13,1.75],arc:.41,bounds:[3.359,-.006,-.308,4.840,1.018,1.650]},
  {center:[4.40,2.57],degrees:208,side:[1.05,.15],arc:.28,bounds:[3.628,-.006,1.594,5.174,1.018,3.548]},
  {center:[5.73,2.53],degrees:208,side:[-1,.35],arc:.42,bounds:[4.958,-.006,1.554,6.504,1.018,3.508]},
];
function planFor(c:Calibration,i:number):LoungerPlan{
  const heading=c.degrees*Math.PI/180,cos=Math.cos(heading),sin=Math.sin(heading);
  const key=(i:number):LoungerKey=>{
    const t=i/20,v=Math.max(0,Math.min(1,(t-.1)/.9)),p=v*v*(3-2*v);
    const x=c.side[0]+(.13-c.side[0])*p,z=c.side[1]+(.15-c.side[1])*p;
    return {t,pose:{x:c.center[0]+cos*x+sin*z,y:i===0||i===20?0:c.arc*Math.sin(Math.PI*t),z:c.center[1]-sin*x+cos*z,heading},seatedWeight:Math.min(1,t*1.55)};
  };
  const mountPath=Array.from({length:21},(_,i)=>key(i));
  return {id:"island-lounger-"+i,approach:mountPath[0]!.pose,mounted:mountPath[20]!.pose,exit:mountPath[0]!.pose,
    mountSeconds:1.15,dismountSeconds:1.15,seatHoldSeconds:.25,standSample:0,seatSample:0,mountPath,
    exitPath:[...mountPath].reverse().map(k=>({...k,t:1-k.t}))};
}
const plans=calibrated.map(planFor);
export const islandLoungerStations:readonly MapStation[]=plans.map(lounger=>({
  id:lounger.id,floor:0,x:lounger.approach.x,z:lounger.approach.z,yaw:lounger.approach.heading,
  action:"stand",zone:"beach",lounger,loungerRoleIds:calibratedRoles,
}));
export const islandLoungerInteractions:readonly MapInteraction[]=calibrated.map((c,i)=>({
  stationId:plans[i]!.id,label:"躺椅休息",kind:"rest",markerHeight:.69,
  meshHits:[{ancestorPrefix:"Mint_CC0__cushioned_patio_lounger"+(i?"_"+i:""),bounds:c.bounds}],
}));
