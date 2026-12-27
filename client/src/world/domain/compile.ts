import {kitSeats} from "../runtime/seats";
import {parseBlueprint,type Point,type Vec3} from "./blueprint";

export interface Solid {
  id:string; floor:number;
  x0:number; x1:number; z0:number; z1:number; bottom:number; top:number;
  kind:"wall"|"item";
}
function localToWorld(at:Point,yaw:number,elevation:number,[x,y,z]:Vec3):Vec3{
  const [dx,dz]=([[x,z],[z,-x],[-x,-z],[-z,x]] as const)[yaw/90]!;
  return [(at[0]+dx)/1000,(elevation+y)/1000,(at[1]+dz)/1000];
}

// Derive disposable metre-space boxes and anchors from one owned revision.
// The caller must not publish an asynchronous result after its revision expires.
export function compileParcel(snapshot:{revision:number;blueprint:unknown}) {
  const plan=parseBlueprint(snapshot.blueprint);
  const levels=plan.levels.slice().sort((a,b)=>a.elevation-b.elevation);
  const solids:Solid[]=[];
  const slots:{floor:number;item:string;id:string;verb:string;support:Vec3;approach:Vec3;yaw:number}[]=[];
  const furniture:{tint?:string;floor:number;id:string;at:Vec3;yaw:number;asset:typeof plan.assets[number]}[]=[];
  const assets=new Map(plan.assets.map(a=>[a.id,a]));
  levels.forEach((level,floor)=>{
    const y=level.elevation;
    for(const wall of level.walls){
      const a=level.vertices[wall.from]!,b=level.vertices[wall.to]!;
      const dx=Math.sign(b[0]-a[0]),dz=Math.sign(b[1]-a[1]);
      const length=Math.abs(b[0]-a[0])+Math.abs(b[1]-a[1]);
      const half=wall.thickness/2;
      function segment(start:number,end:number,bottom:number,top:number){
        if(end<=start||top<=bottom)return;
        const x=a[0]+start*dx,z=a[1]+start*dz,xx=a[0]+end*dx,zz=a[1]+end*dz;
        const rx=Math.abs(dz)*half,rz=Math.abs(dx)*half;
        solids.push({id:wall.id,kind:"wall",floor,
          x0:(Math.min(x,xx)-rx)/1000,x1:(Math.max(x,xx)+rx)/1000,
          z0:(Math.min(z,zz)-rz)/1000,z1:(Math.max(z,zz)+rz)/1000,
          bottom:(y+bottom)/1000,top:(y+top)/1000});
      }
      let cursor=0;
      for(const o of level.openings.filter(o=>o.wall===wall.id).sort((u,v)=>u.offset-v.offset)){
        const left=o.offset-o.width/2,right=o.offset+o.width/2;
        segment(cursor,left,0,level.height);
        segment(left,right,0,o.sill);
        segment(left,right,o.sill+o.height,level.height);
        cursor=right;
      }
      segment(cursor,length,0,level.height);
    }
    for(const item of level.items){
      furniture.push({id:item.id,...(item.tint?{tint:item.tint}:{}),asset:assets.get(item.asset)!,floor,
        at:localToWorld(item.at,item.yaw,y,[0,0,0]),yaw:item.yaw*Math.PI/180});
      const [x,z]=item.at,[w,h,d]=assets.get(item.asset)!.size;
      const rx=(item.yaw%180?d:w)/2,rz=(item.yaw%180?w:d)/2;
      solids.push({id:item.id,floor,kind:"item",x0:(x-rx)/1000,x1:(x+rx)/1000,
        z0:(z-rz)/1000,z1:(z+rz)/1000,bottom:y/1000,top:(y+h)/1000});
      const asset=assets.get(item.asset)!;
      const interactions=asset.source==="fixture"?item.slots:asset.source==="kenney"||asset.source==="studio"?kitSeats(item.asset):[];
      for(const s of interactions)slots.push({floor,item:item.id,id:s.id,verb:s.verb,
        support:localToWorld(item.at,item.yaw,y,s.local),
        approach:localToWorld(item.at,item.yaw,y,s.approach),
        yaw:item.yaw*Math.PI/180});
    }
  });
  const floor=levels.findIndex(l=>l.id===plan.spawn.level);
  return {revision:snapshot.revision,solids,slots,furniture,
    levels:levels.map(l=>({id:l.id,y:l.elevation/1000,finish:l.floorFinish,...(l.wallpaper?{wallpaper:l.wallpaper}:{})})),
    bounds:{x0:0,z0:0,x1:plan.footprint.width/1000,z1:plan.footprint.depth/1000},
    spawn:{floor,at:localToWorld(plan.spawn.at,0,levels[floor]!.elevation,[0,0,0])}};
}
