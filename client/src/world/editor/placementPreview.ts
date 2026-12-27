import {createDraft,type Command} from "../domain/draft";
import type {Blueprint,Point} from "../domain/blueprint";
import {prepareBuilding} from "./storeys";
import {prepareParcel} from "../runtime/parcel";
import {furnish,dimensions} from "../furniture/catalog";
import {inside,outline} from "./topology";

type Base={blueprint:Blueprint;revision:number};
export function inspect(base:Base){
  return prepareBuilding(base.blueprint,prepareParcel(true,base)!);
}
export function previewChange(base:Base,commands:Command[]){
  const draft=createDraft(base.blueprint).commit(0,commands);
  return {preview:inspect({...draft,revision:base.revision+1}),commands};
}
export function movePiece(base:Base,floor:number,id:string,at:Point,turn=false){
  const plan=base.blueprint,l=plan.levels[floor]!,item=l.items.find(i=>i.id===id);
  if(!item)throw Error("请先选择家具");
  const asset=plan.assets.find(a=>a.id===item.asset)!;
  const yaw=(item.yaw+(turn?90:0))%360;
  const [w,d]=dimensions(asset,yaw),loop=outline(l).points;
  for(const i of [-1,1])for(const j of [-1,1])
    if(!inside(loop,(at[0]+i*w/2)/1000,(at[1]+j*d/2)/1000))throw Error("家具必须留在室内");
  return previewChange(base,furnish(plan,l,asset,at,yaw,id));
}
