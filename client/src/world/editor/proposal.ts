import type {Blueprint,Point} from "../domain/blueprint";
import {createDraft,type Command} from "../domain/draft";
import {catalog,furnish} from "../furniture/catalog";
import {prepareParcel} from "../runtime/parcel";
import {prepareBuilding} from "./storeys";
import {inside,outline,segment} from "./topology";

type Base={worldId:string;plotId:string;revision:number;blueprint:Blueprint};
const choices=[
  ["盆栽","pottedplant"],["茶几","tablecoffee"],["落地灯","lamproundfloor"],
  ["书架","bookcaseopenlow"],["沙发","loungesofa"],["单椅","loungechair"]
] as const;
export const examples=["一层靠窗放两盆盆栽","一层放一张茶几","二层靠窗放两把单椅"];
export function proposal(base:Base,text:string){
  const match=/^(一层|二层)?(靠窗)?(?:摆放|放置|放|加)([一二两三123]?)(?:个|盆|张|把|座|盏)?(盆栽|茶几|落地灯|书架|沙发|单椅)$/.exec(text.trim());
  if(!match)throw Error("请按示例输入，每次支持 1 到 3 件同类家具");
  const floor=match[1]==="二层"?1:0,near=!!match[2];
  const count=Number(match[3])||(["二","两"].includes(match[3]!)?2:match[3]==="三"?3:1);
  const l=base.blueprint.levels[floor];
  if(!l)throw Error("请先创建二层");
  const entry=catalog.find(c=>c.asset.id===choices.find(c=>c[0]===match[4])![1])!;
  const {points}=outline(l);
  const windows=l.openings.filter(o=>o.type==="window").map(o=>segment(l,l.walls.find(w=>w.id===o.wall)!).at(o.offset));
  if(near&&!windows.length)throw Error("目标楼层没有窗户");
  const options:Point[]=[];
  for(let z=500;z<base.blueprint.footprint.depth;z+=500)
    for(let x=500;x<base.blueprint.footprint.width;x+=500)if(inside(points,x/1000,z/1000))options.push([x,z]);
  const score=([x,z]:Point)=>near?Math.min(...windows.map(([a,b])=>Math.hypot(a-x,b-z))):
    Math.hypot(x-base.blueprint.footprint.width/2,z-base.blueprint.footprint.depth/2);
  options.sort((a,b)=>score(a)-score(b));
  const commands:Command[]=[],positions:Point[]=[];
  let plan=base.blueprint,checks=0;
  for(const at of options){
    if(near&&score(at)>1500||checks>=14)break;
    try{
      const batch=furnish(plan,plan.levels[floor]!,entry.asset,at,0);
      const candidate=createDraft(plan).commit(0,batch);
      checks++;
      prepareBuilding(candidate.blueprint,prepareParcel(true,candidate)!);
      commands.push(...batch);positions.push(at);plan=candidate.blueprint;
      if(positions.length===count)break;
    }catch{/* A candidate must pass placement, access, seat and stair checks. */}
  }
  if(positions.length!==count)throw Error("未找到整组可用位置，请减少数量或留出通道");
  return {worldId:base.worldId,plotId:base.plotId,revision:base.revision,floor,positions,
    name:entry.name,commands,points};
}
