/** A second, bounded room chained to the already approved cardroom. No
 * caller-controlled geometry, map coordinate, file reference or script. */
export const gymFence={id:"office-annex-west-v2",width:20000,cardroomWidth:11000,gymWidth:9000,cardroomDepth:8200,depth:8200,
 originX:-14.5,originZ:6.7,gymX0:-14.5,gymX1:-5.5,entry:[-7.075,8.25] as const,
 portal:{x0:-7.65,x1:-6.50,y0:0,y1:2.4,z0:6.45,z1:6.78}} as const;
export const gymCatalog=[
 {id:"gym-treadmill",version:1,source:"fixture",size:[900,1250,1400]},
 {id:"gym-strength-rack",version:1,source:"fixture",size:[1600,1050,600]},
 {id:"gym-strength-pad",version:1,source:"fixture",size:[1300,35,1400]},
 {id:"gym-yoga",version:1,source:"fixture",size:[1150,35,1900]},
 {id:"gym-lockers",version:1,source:"fixture",size:[1500,2000,550]},
 {id:"gym-bench",version:1,source:"fixture",size:[1350,450,550]},
 {id:"gym-water",version:1,source:"fixture",size:[550,1250,550]},
] as const;
export type GymActivity="run"|"lift"|"yoga"|"drink";
type Vec=[number,number,number];
type Furniture={id:string;at:Vec;yaw:number;asset:{id:string;size:readonly number[]}};
export interface GymStation {
 item:string;activity:GymActivity;zone:string;label:string;
 support:Vec;approach:Vec;yaw:number;lift:number;deckAccess:boolean;
 bounds:readonly [number,number,number,number,number,number];
}
const specs:Record<string,{activity:GymActivity;zone:string;label:string;lift:number;standZ:number;approachZ:number;deckAccess:boolean}>={
 "gym-treadmill":{activity:"run",zone:"gym-cardio",label:"跑步机 · 跑步",lift:.13,standZ:0,approachZ:-1.08,deckAccess:true},
 "gym-strength-pad":{activity:"lift",zone:"gym-strength",label:"力量区 · 哑铃训练",lift:.035,standZ:0,approachZ:0,deckAccess:false},
 "gym-yoga":{activity:"yoga",zone:"gym-yoga",label:"瑜伽垫 · 伸展平衡",lift:.035,standZ:0,approachZ:0,deckAccess:false},
 "gym-water":{activity:"drink",zone:"gym-water",label:"饮水区 · 喝水",lift:0,standZ:.82,approachZ:.82,deckAccess:false},
};
const world=(f:Furniture,x:number,y:number,z:number):Vec=>[f.at[0]+x*Math.cos(f.yaw)+z*Math.sin(f.yaw),f.at[1]+y,f.at[2]-x*Math.sin(f.yaw)+z*Math.cos(f.yaw)];
export function gymStations(furniture:readonly Furniture[]):GymStation[]{
 return furniture.flatMap(f=>{
  const spec=specs[f.asset.id];if(!spec)return [];
  const [w,h,d]=f.asset.size.map(x=>x/1000) as Vec;
  const rx=(Math.abs(Math.cos(f.yaw))*w+Math.abs(Math.sin(f.yaw))*d)/2,rz=(Math.abs(Math.sin(f.yaw))*w+Math.abs(Math.cos(f.yaw))*d)/2;
  return [{item:f.id,activity:spec.activity,zone:spec.zone,label:spec.label,lift:spec.lift,deckAccess:spec.deckAccess,yaw:spec.activity==="drink"?f.yaw+Math.PI:f.yaw,
    support:world(f,0,spec.lift,spec.standZ),approach:world(f,0,0,spec.approachZ),
    bounds:[f.at[0]-rx-.04,f.at[1]-.02,f.at[2]-rz-.04,f.at[0]+rx+.04,f.at[1]+h+.04,f.at[2]+rz+.04] as const}];
 });
}
export const gymPassable=(asset:string)=>asset==="gym-yoga"||asset==="gym-strength-pad";
export const gymSeat=(asset:string)=>asset==="gym-bench"||asset==="gym-treadmill";
/** Exact low equipment support, with a small rear deck approach ramp in
 * presentation space; collision still goes through ordinary body/seat access. */
export function gymSurfaceHeight(furniture:readonly Furniture[],x:number,z:number){
 if(x>gymFence.gymX1||z<gymFence.originZ)return 0;
 let height=0;
 for(const f of furniture){
  if(!gymPassable(f.asset.id)&&f.asset.id!=="gym-treadmill")continue;
  const dx=x-f.at[0],dz=z-f.at[2],lx=dx*Math.cos(f.yaw)-dz*Math.sin(f.yaw),lz=dx*Math.sin(f.yaw)+dz*Math.cos(f.yaw);
  if(f.asset.id==="gym-treadmill"){
   if(Math.abs(lx)<=.40&&lz>=-.86&&lz<=.60){height=Math.max(height,.13*Math.min(1,Math.max(0,(lz+.86)/.23)));}
  }else if(Math.abs(lx)<=f.asset.size[0]!/2000&&Math.abs(lz)<=f.asset.size[2]!/2000)height=Math.max(height,.035);
 }
 return height;
}
