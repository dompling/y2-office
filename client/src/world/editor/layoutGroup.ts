import type {Blueprint,Level,Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {dimensions,fits} from "../furniture/catalog";
import {inside} from "./topology";

export function groupChange(plan:Blueprint,l:Level,ids:string[],offset:Point,copy:boolean,loop?:Point[]){
  if(!ids.length||ids.length>256)throw Error("每次请选择 1 至 256 件家具");
  if(!offset[0]&&!offset[1])throw Error("请重新点选目标位置");
  const selected=new Set(ids);
  const keep=copy?l.items:l.items.filter(i=>!selected.has(i.id));
  if(keep.length+ids.length>512)throw Error("本层最多摆放 512 件家具");
  const used=new Set(plan.levels.flatMap(f=>[...f.items,...f.openings,...f.walls].map(v=>v.id)));
  const items=l.items.filter(i=>selected.has(i.id));
  if(items.length!==ids.length)throw Error("家具已变更，请重新选择");
  let n=1;
  const commands:Command[]=[];
  const assets=new Map(plan.assets.map(a=>[a.id,a]));
  const moved=items.map(item=>{
    const at:Point=[item.at[0]+offset[0],item.at[1]+offset[1]];
    const asset=assets.get(item.asset)!;
    const [w,d]=dimensions(asset,item.yaw);
    if(at[0]<w/2||at[1]<d/2||at[0]+w/2>plan.footprint.width||at[1]+d/2>plan.footprint.depth)
      throw Error("部分家具超出地块，请向内移动");
    if(loop&&!inside(loop,at[0]/1000,at[1]/1000))throw Error("请将整组家具放在室内");
    const level=l.id;
    if(copy){
      while(used.has(level+"-set-"+n))n++;
      const newId=level+"-set-"+n++;
      commands.push({type:"copy",level,id:item.id,newId,at});
      return {...item,id:newId,at};
    }
    commands.push({type:"transform",level,id:item.id,at,yaw:item.yaw});
    return {...item,at};
  });
  // Check the final layout, not intermediate positions in the same move.
  const candidate={...l,items:[...keep,...moved]};
  // Index footprints once per candidate, including rotated copies with fresh IDs.
  const sizes=new Map(candidate.items.map(i=>[i.id,dimensions(assets.get(i.asset)!,i.yaw)]));
  for(const item of moved)fits(candidate,plan.assets,item,sizes);
  return {commands,ids:moved.map(i=>i.id)};
}
