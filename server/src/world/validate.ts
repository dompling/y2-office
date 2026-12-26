import {parseBlueprint} from "./blueprint";
import {dimensions,studioSizes} from "./dimensions";

// A private draft can have disconnected walls and unfinished rooms. No caller
// may turn a stored draft into a live parcel without the full gameplay checks.
export function privateDraft(raw:unknown,cloud=false){
  const plan=parseBlueprint(raw);
  const large=plan.footprint.width===16000&&plan.footprint.depth===14000;
  if(plan.id!=="site"||!large&&(plan.footprint.width!==8000||plan.footprint.depth!==7000)||
     plan.spawn.level!=="L0"||plan.spawn.at.join()!==(large?"8000,13000":"4000,6000")||
     !plan.levels.length||plan.levels.length>2||
     plan.levels.some((l,i)=>l.id!=="L"+i||l.elevation!==3000*i||l.height!==3000||
       Object.values(l.vertices).some(p=>p.some(n=>n%500!==0))||
       l.walls.some(w=>w.thickness!==120))||
     !plan.assets.length||plan.assets[0]!.id!=="demo-chair"||
     plan.assets[0]!.source!=="fixture"||plan.assets[0]!.size.join()!=="500,850,500")
    throw Error("此蓝图不适用于当前小院");
  for(const a of plan.assets){
    if(a.version!==1||a.source==="fixture"&&a.id!=="demo-chair"||
       a.source==="studio"&&(!Object.hasOwn(studioSizes,a.id)||studioSizes[a.id]!.join()!==a.size.join())||
       a.source==="kenney"&&(!Object.hasOwn(dimensions,a.id)||dimensions[a.id]!==a.size.join())||
       a.source==="shelf"&&a.id!==["shelf",...a.size,a.rows,a.board].join("-")||
       a.source==="local"&&(!a.id.startsWith("local-")||a.size.some(n=>n<10||n>3000)))
      throw Error("未知素材或尺寸已改变");
    if(cloud&&a.source==="local")throw Error("含本机模型的草稿仅可保存到本机");
  }
  for(const l of plan.levels){
    for(const w of l.walls){
      if([w.from,w.to].some(k=>k!=="v"+l.vertices[k]!.join("-")))throw Error("墙角引用不兼容");
    }
    for(const item of l.items){
      const s=item.slots[0];
      if(item.asset==="demo-chair"?item.slots.length!==1||!s||s.id!=="sit"||
         s.local.join()!=="0,450,0"||s.approach.join()!=="0,0,800":item.slots.length!==0)
        throw Error("交互点不匹配");
    }
  }
  return plan;
}
