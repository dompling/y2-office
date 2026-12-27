import {parseBlueprint,emptyPlot,type Blueprint,type Point,type Slot,type Opening} from "./blueprint";
import type {Asset} from "./assets";
import {compileParcel,type Solid} from "./compile";
import {createNavigation} from "./navigation";
import {route} from "./route";
import type {MapCollider,ExpansionValidationBase} from "./navTypes";

/** v1 reserves ONE authored annex. World coordinates are not caller supplied:
 * the original front slab ends at 6.70m; the verified ground-wall doorway is
 * the only connection. Future maps must declare a new independently tested
 * fence/door contract, not reuse arbitrary x/z offsets. */
export const expansionFence={
  mapId:"y2-office",id:"office-annex-v1",width:11000,depth:8200,
  originX:-5.5,originZ:6.70,floor:0,
  doorway:{x0:-1.10,x1:1.10,y0:0,y1:2.40,z0:6.45,z1:6.78},
  entry:[0,5.55] as Point,
} as const;
export const expansionCatalog=[
  {id:"annex-poker-table",version:1,source:"fixture",size:[2400,760,1200]},
  {id:"annex-mahjong-table",version:1,source:"fixture",size:[1400,760,1400]},
  {id:"annex-chair",version:1,source:"fixture",size:[520,450,520]},
] as const;
const seatSlot:Slot={id:"sit",verb:"sit",local:[0,450,0],approach:[0,0,-850]};
const ids=/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
export type ExpansionSnapshot={revision:number;blueprint:Blueprint};
export type ExpansionEdit=
  |{type:"room_add"}|{type:"room_remove"}
  |{type:"opening_add";opening:Opening}
  |{type:"furniture_place";id:string;asset:string;at:Point;yaw:number}
  |{type:"furniture_move";id:string;at:Point;yaw:number}
  |{type:"furniture_remove";id:string}
  |{type:"station_bind";id:string};
const {width,depth,originX,originZ}=expansionFence;
const vertices={nw:[100,100],ne:[width-100,100],se:[width-100,depth-100],sw:[100,depth-100]} as Record<string,Point>;
const walls=[
  {id:"entry-wall",from:"nw",to:"ne",thickness:120},{id:"east-wall",from:"ne",to:"se",thickness:120},
  {id:"south-wall",from:"se",to:"sw",thickness:120},{id:"west-wall",from:"sw",to:"nw",thickness:120},
];
const entry:Opening={id:"office-entry",wall:"entry-wall",type:"door",offset:width/2-100,width:2200,height:2400,sill:0};
function canonical(v:unknown):unknown {
  return Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])):v;
}
const same=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function emptyExpansion():Blueprint{
  const plan=emptyPlot(expansionFence.id,"Y2 棋牌室 · 草稿",width,depth);
  plan.spawn.at=[width/2,700];plan.levels[0]!.floorFinish="oak";
  plan.assets=clone(expansionCatalog) as unknown as Asset[];
  return parseBlueprint(plan);
}
export function editExpansion(raw:unknown,edit:ExpansionEdit):Blueprint{
  const plan=readExpansionDraft(raw),level=plan.levels[0]!;
  if(edit.type==="room_add"){
    if(level.walls.length)throw Error("v1已存在保留房间");
    level.vertices=clone(vertices);level.walls=clone(walls);level.openings=[clone(entry)];
  }else if(edit.type==="room_remove"){
    level.vertices={};level.walls=[];level.openings=[];level.items=[];
  }else if(edit.type==="opening_add"){
    if(!level.walls.length)throw Error("请先添加保留房间");
    if(edit.opening.type!=="window"||edit.opening.wall==="entry-wall"||edit.opening.sill<900||edit.opening.width>2000)
      throw Error("保留连接口不得另开门；其他墙仅允许有安全下沿的窗");
    level.openings.push(clone(edit.opening));
  }else if(edit.type==="furniture_place"){
    if(!level.walls.length)throw Error("请先添加保留房间");
    if(!ids.test(edit.id)||!plan.assets.some(a=>a.id===edit.asset))throw Error("家具标识或目录不符");
    level.items.push({id:edit.id,asset:edit.asset,version:1,at:clone(edit.at),yaw:edit.yaw,slots:[]});
  }else{
    const item=level.items.find(i=>i.id===edit.id);if(!item)throw Error("家具不存在");
    if(edit.type==="furniture_remove")level.items=level.items.filter(i=>i.id!==edit.id);
    else if(edit.type==="furniture_move"){item.at=clone(edit.at);item.yaw=edit.yaw;}
    else if(edit.type==="station_bind"){
      if(item.asset!=="annex-chair")throw Error("仅已校准的目录座椅允许绑定");
      item.slots=[clone(seatSlot)];
    }else throw Error("未知扩建操作");
  }
  return readExpansionDraft(plan);
}
export function sampleCardroom():Blueprint{
  let plan=editExpansion(emptyExpansion(),{type:"room_add"});
  const place=(id:string,asset:string,at:Point,yaw=0)=>{
    plan=editExpansion(plan,{type:"furniture_place",id,asset,at,yaw});
    if(asset==="annex-chair")plan=editExpansion(plan,{type:"station_bind",id});
  };
  place("poker-table","annex-poker-table",[2750,4200]);
  for(let i=0;i<3;i++){const x=1950+i*800;place("poker-n"+i,"annex-chair",[x,3000],0);place("poker-s"+i,"annex-chair",[x,5400],180);}
  place("mahjong-table","annex-mahjong-table",[8250,4200]);
  place("mahjong-n","annex-chair",[8250,2950],0);place("mahjong-s","annex-chair",[8250,5450],180);
  place("mahjong-w","annex-chair",[7000,4200],90);place("mahjong-e","annex-chair",[9500,4200],270);
  return plan;
}

/** One parser for both draft tools and the runtime, no local meshes, URL,
 * code, arbitrary map or dimensions. Invalid incomplete layouts can remain
 * drafts; untrusted asset/cross-fence writes cannot. */
export function readExpansionDraft(raw:unknown):Blueprint{
  const p=parseBlueprint(raw),l=p.levels[0]!;
  if(p.id!==expansionFence.id||!same(p.footprint,{width,depth})||p.levels.length!==1||l.id!=="L0"||l.elevation!==0||l.height!==3000||
    !same(p.spawn,{level:"L0",at:[width/2,700]})||p.stair||!same(p.assets,expansionCatalog)||l.uses||l.wallpaper||l.floorFinish!=="oak"||
    l.items.length>24||l.openings.length>5)throw Error("蓝图超出v1地图围栏、目录或预算");
  if(l.walls.length?!same(l.vertices,vertices)||!same(l.walls,walls)||!l.openings.some(o=>same(o,entry)):
    Object.keys(l.vertices).length||l.openings.length||l.items.length)throw Error("外部接缝/围栏不允许修改");
  for(const o of l.openings){
    if(same(o,entry))continue;
    if(o.type!=="window"||o.wall==="entry-wall"||o.sill<900||o.width>2000)throw Error("保留入口与外墙门窗保护");
  }
  for(const i of l.items){
    if(i.at.some(v=>v%50!==0)||i.tint||i.slots.length>1||
      (i.slots.length>0&&(i.asset!=="annex-chair"||!same(i.slots[0],seatSlot))))throw Error("座点须使用已校准目录/5cm吸附");
  }
  return p;
}
const translate=(s:Solid):Solid=>({...s,x0:s.x0+originX,x1:s.x1+originX,z0:s.z0+originZ,z1:s.z1+originZ});
const atWorld=([x,y,z]:[number,number,number]):[number,number,number]=>[x+originX,y,z+originZ];
export function compileExpansion(snapshot:ExpansionSnapshot){
  if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)throw Error("无效修订");
  const plan=readExpansionDraft(snapshot.blueprint),local=compileParcel({revision:snapshot.revision,blueprint:plan});
  return {revision:snapshot.revision,plan,solids:local.solids.map(translate),
    furniture:local.furniture.map(f=>({...f,at:atWorld(f.at)})),
    slots:local.slots.map(s=>({...s,support:atWorld(s.support),approach:atWorld(s.approach)}))};
}
export type CompiledExpansion=ReturnType<typeof compileExpansion>;
/** Additional solid perimeter/void protection. These are paired with the
 * actual validated fixed doorway cut, NOT blanket permission to walk outside. */
export function expansionColliders(compiled:CompiledExpansion,base:Readonly<ExpansionValidationBase>):MapCollider[]{
  const {x0,x1,z1}=base.bounds,door=expansionFence.doorway;
  const wall=(floor:number,a:number,b:number,c:number,d:number,label:string,clearance=.0):MapCollider=>({floor,x0:a,x1:b,z0:c,z1:d,label,clearance});
  const end=originZ+depth/1000;
  return [
    wall(0,x0,door.x0,z1-.05,originZ+.05,"annex-seam-left",.46),
    wall(0,door.x1,x1,z1-.05,originZ+.05,"annex-seam-right",.46),
    wall(0,x0,originX,z1,end,"void-west"),
    wall(0,originX+width/1000,x1,z1,end,"void-east"),
    wall(1,x0,x1,z1,end,"upper-void",.46),
    ...compiled.solids.filter(s=>s.bottom<1.8).map(s=>({
      floor:s.floor,x0:s.x0,x1:s.x1,z0:s.z0,z1:s.z1,
      label:"annex:"+s.id,seat:s.kind==="item"&&compiled.furniture.some(i=>i.id===s.id&&i.asset.id==="annex-chair"),
    })),
  ];
}
/** Server validation and client simulation share these exact navigation coordinates. */
export function expandedNavigation<T extends ExpansionValidationBase>(base:T,c:CompiledExpansion):T{
  if(base.id!==expansionFence.mapId||base.floors!==2||base.floorHeight!==3.8)throw Error("地图围栏版本不匹配");
  return {...base,bounds:{...base.bounds,z1:originZ+depth/1000},colliders:[...base.colliders,...expansionColliders(c,base)]};
}
/** The same compiled geometry is used by actual navigation and preview.
 * Validation is not a promise that an unknown authored GLB has an opening:
 * its exact doorway geometry is certified independently at mount time. */
export function validateExpansion(snapshot:ExpansionSnapshot,base:ExpansionValidationBase){
  const c=compileExpansion(snapshot),errors:string[]=[];
  if(!c.plan.levels[0]!.walls.length)errors.push("房间尚未建成");
  const items=c.solids.filter(s=>s.kind==="item"),wallSolids=c.solids.filter(s=>s.kind==="wall"&&s.bottom<1.8);
  const overlap=(a:Solid,b:Solid)=>a.x0<b.x1-.001&&a.x1>b.x0+.001&&a.z0<b.z1-.001&&a.z1>b.z0+.001;
  for(let i=0;i<items.length;i++){
    const a=items[i]!;
    if(items.slice(i+1).some(b=>overlap(a,b))||wallSolids.some(b=>overlap(a,b)))errors.push(a.id+" 与家具或墙体碰撞");
  }
  const map=expandedNavigation(base,c),nav=createNavigation(map),free=(x:number,z:number)=>nav.free(0,x,z,nav.navRadius);
  const paths:{id:string;steps:number}[]=[];
  const walk=(to:Point)=>route([...expansionFence.entry],to,free);
  const aisle=walk([0,originZ+2]);
  if(!aisle)errors.push("办公区入口至棋牌室主通道堵塞");
  for(const s of c.slots){
    const dest:Point=[s.approach[0],s.approach[2]],path=walk(dest);
    // A reserved chair is exempted only for its own approach-to-seat segment.
    const support:Point=[s.support[0],s.support[2]],span=Math.hypot(support[0]-dest[0],support[1]-dest[1]);
    const points=Array.from({length:Math.ceil(span/.04)},(_,i)=>(i+1)/Math.ceil(span/.04));
    if(!path||points.some(t=>!nav.free(0,dest[0]+(support[0]-dest[0])*t,dest[1]+(support[1]-dest[1])*t,nav.bodyRadius,[support]))){
      errors.push(s.item+" 入座路径不可达");
    }else paths.push({id:s.item,steps:path.length});
  }
  if(c.slots.some((a,i)=>c.slots.slice(i+1).some(b=>Math.hypot(a.support[0]-b.support[0],a.support[2]-b.support[2])<.58||Math.hypot(a.approach[0]-b.approach[0],a.approach[2]-b.approach[2])<.45)))errors.push("座椅间距不足");
  if(c.solids.length>64||c.furniture.length>24||c.slots.length>16)errors.push("扩建网格/交互预算超限");
  return {valid:errors.length===0,errors,stats:{rooms:c.plan.levels[0]!.walls.length?1:0,solids:c.solids.length,furniture:c.furniture.length,seats:c.slots.length,reachable:paths.length,paths},compiled:c};
}
