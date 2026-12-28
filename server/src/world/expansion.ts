import {parseBlueprint,emptyPlot,type Blueprint,type Point,type Slot,type Opening} from "./blueprint";
import type {Asset} from "./assets";
import {compileParcel,type Solid} from "./compile";
import {createNavigation} from "./navigation";
import {route} from "./route";
import type {MapCollider,ExpansionValidationBase} from "./navTypes";
import {gymCatalog,gymFence,gymStations,gymPassable,gymSeat} from "./gymExpansion";
import {tableLayout} from "../games/tableLayout";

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
const shift=([x,z]:Point):Point=>[x+gymFence.gymWidth,z];
const gymVertices={...Object.fromEntries(Object.entries(vertices).map(([id,at])=>[id,shift(at)])),gymnw:[100,100],gymsw:[100,depth-100]} as Record<string,Point>;
const gymWalls=[...walls,
 {id:"gym-entry-wall",from:"gymnw",to:"nw",thickness:120},{id:"gym-west-wall",from:"gymsw",to:"gymnw",thickness:120},
 {id:"gym-south-wall",from:"sw",to:"gymsw",thickness:120}];
const gymDoor:Opening={id:"gym-entry",wall:"gym-entry-wall",type:"door",offset:7325,width:1150,height:2400,sill:0};
export const allExpansionCatalog=[...expansionCatalog,...gymCatalog] as const;
export const isGymExpansion=(p:Pick<Blueprint,"id">)=>p.id===gymFence.id;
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
  const plan=readExpansionDraft(raw),level=plan.levels[0]!,gym=isGymExpansion(plan);
  if(edit.type==="room_add"){
    if(gym)throw Error("双房固定连接，不能重建已生效棋牌室");
    if(level.walls.length)throw Error("v1已存在保留房间");
    level.vertices=clone(vertices);level.walls=clone(walls);level.openings=[clone(entry)];
  }else if(edit.type==="room_remove"){
    if(gym)throw Error("双房保留棋牌室；移除健身房请回滚已批准版本");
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
      if(item.asset==="annex-chair"||item.asset==="gym-bench")item.slots=[clone(seatSlot)];
      else if(gym&&gymCatalog.some(a=>a.id===item.asset)&&gymStations([{id:item.id,at:[item.at[0]/1000,0,item.at[1]/1000],yaw:item.yaw*Math.PI/180,asset:plan.assets.find(a=>a.id===item.asset)!}]).length){
        // Exercise stations are deterministically bound by approved asset
        // calibration, without overloading portable v1's sit-only Slot.
      }else throw Error("该目录没有已校准座椅或运动锚点");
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

/** Start from the ACTUAL active cardroom, preserving every existing item,
 * orientation, identifier and opening. Only the fixed gym seam is added. */
export function sampleGym(prior:unknown):Blueprint{
  const p=readExpansionDraft(prior);
  if(isGymExpansion(p))return p; // edit the existing gym without duplicating rooms
  if(!p.levels[0]!.walls.length)throw Error("必须先有已生效的棋牌室");
  p.id=gymFence.id;p.name="Y2 棋牌室和健身房 · 草稿";p.footprint.width=gymFence.width;p.spawn.at=shift(p.spawn.at);
  p.assets=clone(allExpansionCatalog) as unknown as Asset[];
  const l=p.levels[0]!;l.vertices=clone(gymVertices);l.walls=clone(gymWalls);l.items.forEach(i=>i.at=shift(i.at));l.openings.push(clone(gymDoor));
  const place=(id:string,asset:string,at:Point,yaw=0,seat=false)=>l.items.push({id,asset,version:1,at,yaw,slots:seat?[clone(seatSlot)]:[]});
  place("gym-treadmill-a","gym-treadmill",[4750,2850]);place("gym-treadmill-b","gym-treadmill",[3100,2850]);
  place("gym-strength-rack","gym-strength-rack",[1000,4300],90);
  place("gym-strength-pad","gym-strength-pad",[2100,5300],270);
  place("gym-yoga-a","gym-yoga",[6850,6550]);place("gym-yoga-b","gym-yoga",[5000,6550]);
  place("gym-lockers","gym-lockers",[8350,2950],270);
  place("gym-bench","gym-bench",[7100,3750],0,true);
  place("gym-water","gym-water",[800,1200]);
  return readExpansionDraft(p);
}

/** One parser for both draft tools and the runtime, no local meshes, URL,
 * code, arbitrary map or dimensions. Invalid incomplete layouts can remain
 * drafts; untrusted asset/cross-fence writes cannot. */
export function readExpansionDraft(raw:unknown):Blueprint{
  const p=parseBlueprint(raw),l=p.levels[0]!,gym=isGymExpansion(p),limitWidth=gym?gymFence.width:width,catalog=gym?allExpansionCatalog:expansionCatalog;
  if((p.id!==expansionFence.id&&!gym)||!same(p.footprint,{width:limitWidth,depth})||p.levels.length!==1||l.id!=="L0"||l.elevation!==0||l.height!==3000||
    !same(p.spawn,{level:"L0",at:[width/2+(gym?gymFence.gymWidth:0),700]})||p.stair||!same(p.assets,catalog)||l.uses||l.wallpaper||l.floorFinish!=="oak"||
    l.items.length>(gym?32:24)||l.openings.length>(gym?9:5))throw Error("蓝图超出地图固定围栏、目录或预算");
  if(l.walls.length?!same(l.vertices,gym?gymVertices:vertices)||!same(l.walls,gym?gymWalls:walls)||!l.openings.some(o=>same(o,entry))||
      (gym&&!l.openings.some(o=>same(o,gymDoor))):
    gym||Object.keys(l.vertices).length||l.openings.length||l.items.length)throw Error("外部接缝/共享门/围栏不允许修改");
  for(const o of l.openings){
    if(same(o,entry)||(gym&&same(o,gymDoor)))continue;
    if(o.type!=="window"||o.wall==="entry-wall"||o.sill<900||o.width>2000)throw Error("保留入口与外墙门窗保护");
  }
  for(const i of l.items){
    const a=p.assets.find(x=>x.id===i.asset)!;
    const rx=(i.yaw%180?a.size[2]!:a.size[0]!)/2;
    const exercise=i.asset.startsWith("gym-");
    if(i.at.some(v=>v%50!==0)||i.tint||i.slots.length>1||
      (i.slots.length>0&&(!["annex-chair","gym-bench"].includes(i.asset)||!same(i.slots[0],seatSlot))))throw Error("座点须使用已校准目录/5cm吸附");
    if(gym&&(exercise?i.at[0]+rx>gymFence.gymWidth-100:i.at[0]-rx<gymFence.gymWidth+100))
      throw Error("设备与原棋牌室必须在各自固定围栏内");
  }
  return p;
}
export function compileExpansion(snapshot:ExpansionSnapshot){
  if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)throw Error("无效修订");
  const plan=readExpansionDraft(snapshot.blueprint),local=compileParcel({revision:snapshot.revision,blueprint:plan}),hasGym=isGymExpansion(plan);
  const ox=hasGym?gymFence.originX:originX;
  const wx=(x:number)=>hasGym&&x>=gymFence.gymWidth/1000?Math.round((x-gymFence.gymWidth/1000)*1000)/1000+originX:x+ox;
  const atWorld=([x,y,z]:[number,number,number]):[number,number,number]=>[wx(x),y,z+originZ];
  const furniture=local.furniture.map(f=>({...f,at:atWorld(f.at)}));
  return {revision:snapshot.revision,plan,hasGym,startX:ox,endX:ox+plan.footprint.width/1000,endZ:originZ+plan.footprint.depth/1000,
    solids:local.solids.map(s=>({...s,x0:wx(s.x0),x1:wx(s.x1),z0:s.z0+originZ,z1:s.z1+originZ})),
    furniture,gymStations:gymStations(furniture),
    slots:local.slots.map(s=>({...s,support:atWorld(s.support),approach:atWorld(s.approach)}))};
}
export type CompiledExpansion=ReturnType<typeof compileExpansion>;
/** Additional solid perimeter/void protection. These are paired with the
 * actual validated fixed doorway cut, NOT blanket permission to walk outside. */
export function expansionColliders(compiled:CompiledExpansion,base:Readonly<ExpansionValidationBase>):MapCollider[]{
  const {x0,x1,z1}=base.bounds,door=expansionFence.doorway;
  const wall=(floor:number,a:number,b:number,c:number,d:number,label:string,clearance=.0):MapCollider=>({floor,x0:a,x1:b,z0:c,z1:d,label,clearance});
  const end=compiled.endZ;
  const left=compiled.hasGym?gymFence.portal:door;
  return [
    wall(0,x0,left.x0,z1-.05,originZ+.05,"annex-seam-left",.46),
    ...(compiled.hasGym?[wall(0,left.x1,door.x0,z1-.05,originZ+.05,"annex-seam-middle",.46),
      // L-shaped footprint: only authored office and the two real annex
      // slabs support actors. The garden to the west of the original
      // building and the entire annex upstairs remain solid voids.
      wall(0,compiled.startX,x0,base.bounds.z0,originZ,"void-west-office",.46),
      wall(1,compiled.startX,x0,base.bounds.z0,end,"upper-void-west",.46),
    ]:[wall(0,x0,originX,z1,end,"void-west")]),
    wall(0,door.x1,x1,z1-.05,originZ+.05,"annex-seam-right",.46),
    wall(0,originX+width/1000,x1,z1,end,"void-east"),
    wall(1,x0,x1,z1,end,"upper-void",.46),
    ...compiled.solids.filter(s=>s.bottom<1.8&&!(s.kind==="item"&&compiled.furniture.some(i=>i.id===s.id&&gymPassable(i.asset.id)))).map(s=>({
      floor:s.floor,x0:s.x0,x1:s.x1,z0:s.z0,z1:s.z1,
      label:"annex:"+s.id,seat:s.kind==="item"&&compiled.furniture.some(i=>i.id===s.id&&(i.asset.id==="annex-chair"||gymSeat(i.asset.id))),
    })),
  ];
}
/** Server validation and client simulation share these exact navigation coordinates. */
export function expandedNavigation<T extends ExpansionValidationBase>(base:T,c:CompiledExpansion):T{
  if(base.id!==expansionFence.mapId||base.floors!==2||base.floorHeight!==3.8)throw Error("地图围栏版本不匹配");
  return {...base,bounds:{...base.bounds,x0:Math.min(base.bounds.x0,c.startX),z1:c.endZ},colliders:[...base.colliders,...expansionColliders(c,base)]};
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
  if(c.hasGym){
    if(!walk([gymFence.entry[0],gymFence.entry[1]]))errors.push("办公区至独立西翼健身房通道堵塞");
    try{tableLayout(c,"poker","poker-n0");tableLayout(c,"mahjong","mahjong-w");}
    catch(e){errors.push("保留棋牌室失败："+(e instanceof Error?e.message:String(e)));}
  }
  for(const s of c.slots){
    const dest:Point=[s.approach[0],s.approach[2]],path=walk(dest);
    // A reserved chair is exempted only for its own approach-to-seat segment.
    const support:Point=[s.support[0],s.support[2]],span=Math.hypot(support[0]-dest[0],support[1]-dest[1]);
    const points=Array.from({length:Math.ceil(span/.04)},(_,i)=>(i+1)/Math.ceil(span/.04));
    if(!path||points.some(t=>!nav.free(0,dest[0]+(support[0]-dest[0])*t,dest[1]+(support[1]-dest[1])*t,nav.bodyRadius,[support]))){
      errors.push(s.item+" 入座路径不可达");
    }else paths.push({id:s.item,steps:path.length});
  }
  for(const s of c.gymStations){
    const dest:Point=[s.approach[0],s.approach[2]],path=walk(dest),support:Point=[s.support[0],s.support[2]];
    const span=Math.hypot(support[0]-dest[0],support[1]-dest[1]),n=Math.max(1,Math.ceil(span/.04));
    const ignore:Point[]=s.deckAccess?[support]:[];
    if(!path||Array.from({length:n},(_,i)=>(i+1)/n).some(t=>!nav.free(0,dest[0]+(support[0]-dest[0])*t,dest[1]+(support[1]-dest[1])*t,nav.bodyRadius,ignore)))errors.push(s.item+" 运动站点不可达");
    else paths.push({id:s.item,steps:path.length});
  }
  const actualAnchors=[...c.slots,...c.gymStations];
  if(actualAnchors.some((a,i)=>actualAnchors.slice(i+1).some(b=>Math.hypot(a.support[0]-b.support[0],a.support[2]-b.support[2])<.58)))errors.push("运动与座位间距不足");
  if(c.slots.some((a,i)=>c.slots.slice(i+1).some(b=>Math.hypot(a.support[0]-b.support[0],a.support[2]-b.support[2])<.58||Math.hypot(a.approach[0]-b.approach[0],a.approach[2]-b.approach[2])<.45)))errors.push("座椅间距不足");
  if(c.solids.length>(c.hasGym?80:64)||c.furniture.length>(c.hasGym?32:24)||c.slots.length+c.gymStations.length>(c.hasGym?24:16))errors.push("扩建网格/交互预算超限");
  return {valid:errors.length===0,errors,stats:{rooms:c.plan.levels[0]!.walls.length?(c.hasGym?2:1):0,solids:c.solids.length,furniture:c.furniture.length,seats:c.slots.length,activityStations:c.gymStations.length,reachable:paths.length,paths},compiled:c};
}
