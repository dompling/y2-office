import type {Blueprint,Level,Point,Stair} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {inside,outline,segment} from "./topology";
import {validateRoom,type Preview} from "./room";

function exterior(l:Level,points:Point[],wall:string,offset:number){
  const line=segment(l,l.walls.find(w=>w.id===wall)!);
  const [x,z]=line.at(offset);
  const dx=line.a[0]===line.b[0] ? .1 : 0,dz=dx?0:.1;
  return !inside(points,x/1000+dx,z/1000+dz)||!inside(points,x/1000-dx,z/1000-dz);
}

export function copyStorey(l:Level):Command[]{
  const {points}=outline(l);
  const floor=structuredClone(l);
  floor.id="L1";floor.elevation=3000;floor.items=[];
  floor.openings=floor.openings.filter(o=>o.type!=="door"||!exterior(l,points,o.wall,o.offset));
  const ids=new Map(floor.walls.map((w,i)=>[w.id,"upper-wall-"+i]));
  for(const w of floor.walls)w.id=ids.get(w.id)!;
  floor.openings.forEach((o,i)=>{o.id="upper-cut-"+i;o.wall=ids.get(o.wall)!;});
  return [{type:"upper",level:"L0",floor}];
}

// Straight 18-riser flight. Geometry, access checks and camera travel share
// one local coordinate system, in metres from the middle of the stair.
export function flightFor({axis,at}:Stair){
  const [x,z]=at.map(n=>n/1000) as Point;
  const point=(d:number,w=0):Point=>axis==="x"?[x+d,z+w]:[x+w,z-d];
  const blocks=(px:number,pz:number,r=.2)=>
    Math.abs(px-x)<(axis==="x"?1.8:.5)+r&&Math.abs(pz-z)<(axis==="x" ? .5 : 1.8)+r;
  return {axis,point,low:point(-2.2),high:point(2.2),blocks};
}
export type Flight=ReturnType<typeof flightFor>;

export function prepareBuilding(plan:Blueprint,preview:Preview):Preview{
  const [ground,upper]=plan.levels;
  if(!ground||ground.id!=="L0"||ground.elevation!==0||ground.height!==3000||
      plan.levels.length>2||plan.spawn.level!=="L0")throw Error("仅支持首层起步的两层住宅");
  if(!upper)return {...preview,outlines:[validateRoom(ground,preview).points]};
  if(!plan.stair)throw Error("请先放置连接两层的楼梯");
  const flight=flightFor(plan.stair);
  const outlines=plan.levels.map(l=>outline(l).points);
  const top=outlines[1]!;
  if(upper.openings.some(o=>o.type==="door"&&exterior(upper,top,o.wall,o.offset)))
    throw Error("二层外墙不能直接开门");
  // Editor walls snap to 0.5 m, so one sample per cell covers the footprint.
  for(let x=.25;x<plan.footprint.width/1000;x+=.5)
    for(let z=.25;z<plan.footprint.depth/1000;z+=.5)
      if(inside(top,x,z)&&!inside(outlines[0]!,x,z))throw Error("二层楼板超出一层支撑范围");
  const [x0,za]=flight.point(-2.5,-.55),[x1,zb]=flight.point(2.5,.55);
  const z0=Math.min(za,zb),z1=Math.max(za,zb);
  for(const [floor,l] of plan.levels.entries()){
    if(!inside(outlines[floor]!,...flight.low)||!inside(outlines[floor]!,...flight.high))
      throw Error("请在两层室内留出楼梯和落脚空间");
    for(const w of l.walls){
      const {a,b}=segment(l,w),half=w.thickness/2000;
      if(Math.max(a[0],b[0])/1000+half>x0&&Math.min(a[0],b[0])/1000-half<x1&&
          Math.max(a[1],b[1])/1000+half>z0&&Math.min(a[1],b[1])/1000-half<z1)
        throw Error("楼梯或平台与墙面冲突");
    }
  }
  if(preview.parcel.solids.some(b=>b.kind==="item"&&b.x1>x0&&b.x0<x1&&b.z1>z0&&b.z0<z1))
    throw Error("请移开楼梯或平台上的家具");
  const nav=preview.navigation;
  const navigation={...nav,free(floor:number,x:number,z:number,r=nav.bodyRadius,ignore:Point[]=[]){
    return !flight.blocks(x,z,r)&&(floor===0||inside(top,x,z))&&nav.free(floor,x,z,r,ignore);
  }};
  const result={...preview,navigation,flight,outlines};
  validateRoom(ground,result);
  validateRoom(upper,result,1);
  return result;
}
