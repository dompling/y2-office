// Coordinates in metres. Keep the lobby sightline to the left of the tree.
export const grove = { floor: 0, x: .62, z: -.66, r: .83, label: "森间 · 环形花池" };
export const studioId = "y2-office-v2";

import type {MapStation,MapCollider,MapInteraction} from "./types";
export const shiftRow=(z:number)=>z>-2.35 ? {x:.66,z:.17} : {x:0,z:-.23};
export const forum={x:-4.93,z:-3.24};
export const chairs:MapStation[]=Array.from({length:8},(_,i)=>{
  const angle=i*Math.PI/4, dx=Math.sin(angle),dz=Math.cos(angle);
  return {id:"meet-"+i,floor:1,x:forum.x+1.49*dx,z:forum.z+1.49*dz,
    yaw:Math.atan2(-dx,-dz),action:"meet",zone:"meeting",
    seatApproach:[forum.x+(i%2?2.34:2.23)*dx+(i===4 ? .13 : 0),forum.z+(i%2?2.52:2.23)*dz]};
});
export const banquette:MapStation[]=[2.55,3.51].map((z,i)=>({
  id:"sofa-"+(i+2),floor:0,x:-6.47,z,yaw:Math.PI/2,action:"rest",zone:"lounge",
  restPose:"sit",seatLift:.34,seatForward:0,seatApproach:[-5.81,z],
}));
export const cafeSeats:MapStation[]=[3.12,4.72].map((x,i)=>({
  id:"coffee-stool-"+(i+2),floor:0,x,z:2.23,yaw:i?-Math.PI/2:Math.PI/2,
  action:"sip",zone:"coffee",seatLift:.30,seatApproach:[x,1.48],
}));
export function footprint(s:MapStation,rx:number,rz:number):MapCollider{
  return {floor:s.floor,x0:s.x-rx,x1:s.x+rx,z0:s.z-rz,z1:s.z+rz,seat:true,label:s.id};
}
export function chairAnchor(s:MapStation,ancestorPrefix:string,kind:MapInteraction["kind"]):MapInteraction{
  const h=s.floor*3.8, r=kind==="rest" ? .45 : .42;
  return {stationId:s.id,kind,label:kind==="sit"?"坐下开会":kind==="work"?"坐下办公":"坐下休息",
    meshHits:[{ancestorPrefix,bounds:[s.x-r,h,s.z-r,s.x+r,h+1.3,s.z+r]}]};
}
