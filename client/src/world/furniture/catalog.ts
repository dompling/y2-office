import type {Asset} from "../domain/assets";
import type {Blueprint,Item,Level,Point,Vec3} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {segment} from "../editor/topology";
import {kit} from "./kenney";

export const catalog=Object.entries(kit).map(([id,k])=>({
  name:k.name,asset:{id,source:"kenney",version:1,
    size:[k.w,k.h,k.d].map(m=>Math.round(m*1000)) as Vec3} satisfies Asset
}));
export function shelf(w:number,h:number,d:number,rows:number,board:number):Asset{
  return {id:["shelf",w,h,d,rows,board].join("-"),source:"shelf",version:1,size:[w,h,d],rows,board};
}
export function assetName(a:Asset){
  if(a.source==="kenney")return catalog.find(c=>c.asset.id===a.id)?.name??"缺失模型";
  if(a.source==="shelf")return a.rows+" 格书柜";
  if(a.id==="day-bed")return "单人床";
  if(a.id==="bedside-lamp")return "暖光台灯";
  if(a.source==="studio")return a.id==="team-table"?"三人桌":a.id==="forum-table"?"会议桌":"办公椅";
  if(a.source==="local")return a.poly?.title??"本机模型";
  return "测试椅";
}
export function dimensions(asset:Asset,yaw:number):Point{
  const [w,,d]=asset.size;
  return yaw%180?[d,w]:[w,d];
}
export function fits(l:Level,assets:Asset[],item:Item,sizes?:ReadonlyMap<string,Point>){
  const size=(i:Item)=>sizes?.get(i.id)??dimensions(assets.find(a=>a.id===i.asset)!,i.yaw);
  const [w,d]=size(item),[x,z]=item.at;
  for(const other of l.items){
    if(other.id===item.id)continue;
    const [ow,od]=size(other);
    if(Math.abs(x-other.at[0])*2<w+ow&&Math.abs(z-other.at[1])*2<d+od)
      throw Error("家具占地重叠");
  }
  for(const wall of l.walls){
    const {a,b}=segment(l,wall);
    const rx=(w+wall.thickness)/2,rz=(d+wall.thickness)/2;
    if(x>Math.min(a[0],b[0])-rx&&x<Math.max(a[0],b[0])+rx&&
       z>Math.min(a[1],b[1])-rz&&z<Math.max(a[1],b[1])+rz)
      throw Error("请给墙体、门窗留出空间");
  }
}
export function furnish(plan:Blueprint,l:Level,asset:Asset,at:Point,yaw:number,moving?:string):Command[]{
  const commands:Command[]=[],level=l.id;
  const existing=plan.assets.find(a=>a.id===asset.id);
  if(!existing)commands.push({type:"asset",asset,level});
  let n=1;
  while(l.items.some(i=>i.id===level+"-piece-"+n))n++;
  const item:Item={id:moving||level+"-piece-"+n,asset:asset.id,version:1,at,yaw,slots:[]};
  fits(l,existing?plan.assets:[...plan.assets,asset],item);
  if(moving)commands.push({type:"transform",id:moving,at,yaw,level});
  else commands.push({type:"place",item,level});
  return commands;
}
export function pickItem(plan:Blueprint,l:Level,[x,z]:Point){
  return l.items.find(i=>{
    const [w,d]=dimensions(plan.assets.find(a=>a.id===i.asset)!,i.yaw);
    return Math.abs(x-i.at[0])<=w/2&&Math.abs(z-i.at[1])<=d/2;
  });
}
