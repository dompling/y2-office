import {validShelf,type Asset} from "./assets";
// Portable v1 data only. Millimetres in local X/Z; Three.js owns no document state.
export type Point = [number, number];
export type Vec3 = [number, number, number];
export interface Wall { id:string; from:string; to:string; thickness:number }
export interface Opening {
  id:string; wall:string; type:"door"|"window";
  offset:number; width:number; height:number; sill:number;
}
export interface Slot { id:string; verb:"sit"; local:Vec3; approach:Vec3 }
export type Wallpaper={color:string;pattern:"plain"|"stripe"|"panel"};
function paint(v:unknown,path:string){
  need(typeof v==="string"&&/^#[0-9a-fA-F]{6}$/.test(v),path,"需要六位十六进制色值");
}
export interface Item { tint?:string; id:string; asset:string; version:number; at:Point; yaw:number; slots:Slot[] }
export const uses=["客厅","卧室","厨房","办公室","卫浴","餐厅","咖啡区","会议室","书房"] as const;
export interface Level {
  wallpaper?:Wallpaper;
  uses?:{at:Point;use:typeof uses[number]}[];
  id:string; elevation:number; height:number; vertices:Record<string,Point>;
  walls:Wall[]; openings:Opening[]; floorFinish:string; items:Item[];
}
export interface Stair {at:Point;axis:"x"|"z"}
export interface Blueprint {
  stair?:Stair;
  schemaVersion:1; kind:"buildingBlueprint"; id:string; name:string; units:"mm";
  footprint:{width:number;depth:number};
  assets:Asset[];
  levels:Level[]; spawn:{level:string;at:Point};
}

export class PlanError extends Error {
  readonly path:string;
  constructor(path:string,reason:string){
    super(path+" · "+reason);
    this.name="PlanError";
    this.path=path;
  }
}
function need(ok:unknown,path:string,reason:string):asserts ok {
  if(!ok)throw new PlanError(path,reason);
}
function fields(value:unknown,path:string,keys:string){
  need(value && typeof value==="object" && !Array.isArray(value),path,"需要对象");
  const allowed=keys.split(" ");
  for(const k of Object.keys(value))need(allowed.includes(k),path+"."+k,"未知字段");
  for(const k of allowed)need(Object.hasOwn(value,k),path+"."+k,"缺少字段");
}
function id(v:unknown,path:string):asserts v is string {
  need(typeof v==="string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v) &&
    v!=="constructor" && v!=="prototype",path,"无效标识");
}
function integer(v:number,path:string,min=1,max=100000){
  need(Number.isSafeInteger(v)&&v>=min&&v<=max,path,"整数超出范围");
}
function vector(v:number[],path:string,n:number,min:number){
  need(Array.isArray(v)&&v.length===n,path,"坐标维度错误");
  for(let i=0;i<n;i++)integer(v[i]!,path+"["+i+"]",min);
}
function index<T extends {id:string}>(rows:T[],path:string,limit:number){
  need(Array.isArray(rows)&&rows.length<=limit,path,"列表无效或过长");
  const byId=new Map<string,T>();
  for(const row of rows){
    id(row?.id,path);
    need(!byId.has(row.id),path+"."+row.id,"重复标识");
    byId.set(row.id,row);
  }
  return byId;
}

// Accept JSON values only. Return an owned copy, never an alias to a patch.
export function parseBlueprint(value:unknown):Blueprint {
  let data:Blueprint;
  try {
    const text=JSON.stringify(value);
    need(text&&text.length<=1_000_000,"root","蓝图为空或过大");
    data=JSON.parse(text);
  } catch(e) {
    if(e instanceof PlanError)throw e;
    throw new PlanError("root","需要可序列化的蓝图");
  }
  const hasStair=Object.hasOwn(data,"stair");
  fields(data,"root","schemaVersion kind id name units footprint assets levels spawn"+(hasStair?" stair":""));
  need(data.schemaVersion===1,"schemaVersion","不支持此版本，请保留原件");
  need(data.kind==="buildingBlueprint"&&data.units==="mm","root","类型或单位无效");
  id(data.id,"id");
  need(typeof data.name==="string"&&data.name.trim()&&data.name.length<=100,"name","名称无效");
  fields(data.footprint,"footprint","width depth");
  const {width,depth}=data.footprint;
  integer(width,"width",1000);integer(depth,"depth",1000);
  function point(v:Point,path:string){
    vector(v,path,2,0);
    need(v[0]<=width&&v[1]<=depth,path,"超出地块");
  }
  const assets=index(data.assets,"assets",256);
  for(const a of assets.values()){
    fields(a,a.id,"id version source size"+(a.source==="shelf"?" rows board":a.source==="local"?" mesh"+(Object.hasOwn(a,"poly")?" poly":""):""));
    integer(a.version,a.id);vector(a.size,a.id,3,1);
    need(a.source==="fixture"||a.source==="studio"||a.source==="kenney"||a.source==="shelf"||a.source==="local",a.id,"未知素材来源");
    if(a.source==="shelf")need(validShelf(a),a.id,"书架尺寸或层板净空不足");
    if(a.source==="local"&&Object.hasOwn(a,"poly")){
      const p=a.poly!;
      fields(p,a.id+".poly","id title author licence url");
      const label=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/u.test(v);
      need(typeof p.id==="string"&&/^[A-Za-z0-9_-]{1,48}$/.test(p.id)&&a.id==="local-poly-"+p.id&&
        p.licence==="CC0 1.0"&&p.url==="https://poly.pizza/m/"+p.id&&label(p.title,120)&&label(p.author,80),a.id,"Poly Pizza 来源或许可无效");
    }
    if(a.source==="local")need(typeof a.mesh==="string"&&a.mesh.length>0&&a.mesh.length<=160000&&
      a.mesh.length%16===0&&/^[A-Za-z0-9+/]+$/.test(a.mesh),a.id,"本机模型格式无效");
  }
  const levels=index(data.levels,"levels",16);
  if(hasStair){
    const stair=data.stair!;
    fields(stair,"stair","at axis");
    point(stair.at,"stair.at");
    need(stair.axis==="x"||stair.axis==="z","stair","方向无效");
    need(stair.at.every(v=>v%100===0),"stair","请按 10 厘米吸附");
    need(levels.size===2&&levels.get("L0")?.elevation===0&&levels.get("L0")?.height===3000&&
      levels.get("L1")?.elevation===3000,"stair","楼梯需要连续的两层");
  }
  fields(data.spawn,"spawn","level at");
  need(levels.has(data.spawn.level),"spawn.level","楼层不存在");
  point(data.spawn.at,"spawn.at");
  const allIds=new Set<string>();
  const spans:[number,number][]=[];
  for(const l of levels.values()){
    const hasUses=Object.hasOwn(l,"uses");
    fields(l,l.id,"id elevation height vertices walls openings floorFinish items"+(hasUses?" uses":"")+(Object.hasOwn(l,"wallpaper")?" wallpaper":""));
    if(Object.hasOwn(l,"wallpaper")){
      const paper=l.wallpaper!;
      fields(paper,l.id,"color pattern");paint(paper.color,l.id);
      need(["plain","stripe","panel"].includes(paper.pattern),l.id,"未知墙面纹样");
    }
    if(hasUses){
      need(Array.isArray(l.uses)&&l.uses.length<=256,l.id,"用途数量无效");
      for(const entry of l.uses){
        fields(entry,l.id,"at use");point(entry.at,l.id);
        need(uses.includes(entry.use),l.id,"房间用途无效");
      }
    }
    integer(l.elevation,l.id,0);integer(l.height,l.id,1,20000);id(l.floorFinish,l.id);
    const top=l.elevation+l.height;
    need(!spans.some(([a,b])=>l.elevation<b&&top>a),l.id,"楼层高度重叠");
    spans.push([l.elevation,top]);
    need(l.vertices && typeof l.vertices==="object"&&!Array.isArray(l.vertices)&&Object.keys(l.vertices).length<=2048,l.id,"顶点表无效");
    for(const [k,v] of Object.entries(l.vertices)){id(k,l.id);point(v,l.id+"."+k);}
    const walls=index(l.walls,l.id+".walls",1024);
    const openings=index(l.openings,l.id+".openings",512);
    const items=index(l.items,l.id+".items",512);
    for(const key of [...walls.keys(),...openings.keys(),...items.keys()]){
      need(!allIds.has(key),l.id+"."+key,"实例标识重复");allIds.add(key);
    }
    const segments=new Set<string>();
    for(const w of walls.values()){
      fields(w,w.id,"id from to thickness");
      id(w.from,w.id);id(w.to,w.id);integer(w.thickness,w.id,1,2000);
      need(Object.hasOwn(l.vertices,w.from)&&Object.hasOwn(l.vertices,w.to),w.id,"墙端点不存在");
      const a=l.vertices[w.from]!,b=l.vertices[w.to]!;
      need((a[0]===b[0])!==(a[1]===b[1]),w.id,"首版仅支持非零正交墙");
      const key=[a.join(","),b.join(",")].sort().join("/");
      need(!segments.has(key),w.id,"重复墙段");segments.add(key);
    }
    const cuts=new Map<string,[number,number][]>();
    for(const o of openings.values()){
      fields(o,o.id,"id wall type offset width height sill");
      const wall=walls.get(o.wall);
      need(wall,o.id,"开口必须引用同层墙体");
      const a=l.vertices[wall.from]!,b=l.vertices[wall.to]!;
      const length=Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
      integer(o.width,o.id);integer(o.offset,o.id);integer(o.height,o.id);integer(o.sill,o.id,0);
      need((o.type==="door"&&o.sill===0)||o.type==="window",o.id,"门窗类型或下沿错误");
      const left=o.offset-o.width/2,right=o.offset+o.width/2;
      need(left>=0&&right<=length&&o.height+o.sill<=l.height,o.id,"开口超出墙面");
      const ranges=cuts.get(o.wall)??[];
      need(!ranges.some(([lo,hi])=>left<hi&&right>lo),o.id,"开口重叠");
      ranges.push([left,right]);cuts.set(o.wall,ranges);
    }
    for(const item of items.values()){
      fields(item,item.id,"id asset version at yaw slots"+(Object.hasOwn(item,"tint")?" tint":""));
      if(Object.hasOwn(item,"tint"))paint(item.tint,item.id);
      const asset=assets.get(item.asset);
      need(asset&&asset.version===item.version,item.id,"素材或版本不存在");
      point(item.at,item.id);integer(item.yaw,item.id,0,359);
      need(item.yaw%90===0,item.id,"首版只允许整直角旋转");
      const [x,z]=item.at,[w,h,d]=asset.size;
      const rx=(item.yaw%180?d:w)/2,rz=(item.yaw%180?w:d)/2;
      need(x>=rx&&x+rx<=width&&z>=rz&&z+rz<=depth&&h<=l.height,item.id,"家具超出地块或楼层");
      for(const slot of index(item.slots,item.id+".slots",32).values()){
        fields(slot,slot.id,"id verb local approach");
        need(slot.verb==="sit",slot.id,"未知动作");
        vector(slot.local,slot.id,3,-100000);vector(slot.approach,slot.id,3,-100000);
        need(slot.approach[1]===0&&slot.local[1]>=0&&slot.local[1]<=h,slot.id,"支撑点或入口高度无效");
      }
    }
  }
  return data;
}
export function emptyPlot(id:string,name:string,width=16000,depth=14000):Blueprint {
  return parseBlueprint({schemaVersion:1,kind:"buildingBlueprint",id,name,units:"mm",
    footprint:{width,depth},assets:[],levels:[{id:"L0",elevation:0,height:3000,
      vertices:{},walls:[],openings:[],floorFinish:"grass",items:[]}],
    spawn:{level:"L0",at:[Math.floor(width/2),Math.floor(depth/2)]}});
}
