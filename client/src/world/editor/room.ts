import {graph,inside,outline,segment} from "./topology";
import {emptyPlot,type Level,type Point,type uses} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {createWorldSession} from "../runtime/session";
import type {prepareParcel} from "../runtime/parcel";

export {outline,segment};
export type Preview=NonNullable<ReturnType<typeof prepareParcel>>;
export type Tool="adjust"|"use"|"wall"|"door"|"window"|"chair"|"erase";
const level="L0";
export function workshop(){
  const session=createWorldSession("workshop",{enabled:true});
  const plot=emptyPlot("site","小院",8000,7000);
  plot.spawn.at=[4000,6000];
  plot.assets.push({id:"demo-chair",source:"fixture",version:1,size:[500,850,500]});
  plot.levels[0]!.floorFinish="oak";
  session.add("site",plot);
  session.select("site");
  return session;
}

const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function draw(l:Level,tool:Exclude<Tool,"adjust"|"use">,p:Point,start?:Point,yaw=0):Command[]{
  const id=tool+"-"+p.join("-");
  if(tool==="wall"){
    if(!start||distance(p,start)===0)throw Error("请选择另一个端点");
    if(start[0]!==p[0]&&start[1]!==p[1])throw Error("请沿横向或纵向画墙");
    const from="v"+start.join("-"),to="v"+p.join("-");
    const next=structuredClone(l);
    next.vertices[from]=start;next.vertices[to]=p;
    next.walls.push({id:unique(l,"wall"),from,to,thickness:120});
    return structure(next);
  }
  if(tool==="chair"){
    if(l.items.some(i=>distance(i.at,p)<500))throw Error("椅子位置重叠");
    return [{type:"place",level,item:{id,asset:"demo-chair",version:1,at:p,yaw,
      slots:[{id:"sit",verb:"sit",local:[0,450,0],approach:[0,0,800]}]}}];
  }
  const remove=(key:string):Command=>({type:"remove",level,id:key});
  if(tool==="erase"){
    const item=l.items.find(i=>distance(i.at,p)<350);
    if(item)return [remove(item.id)];
  }
  const hit=l.walls.map(w=>{
    const s=segment(l,w),offset=Math.max(0,Math.min(s.length,s.project(p)));
    return {w,offset,d:distance(p,s.at(offset))};
  }).sort((a,b)=>a.d-b.d)[0];
  if(!hit||hit.d>260)throw Error("请点击墙面");
  const {w,offset}=hit;
  if(tool==="erase"){
    const cuts=l.openings.filter(o=>o.wall===w.id);
    const opening=cuts.find(o=>Math.abs(offset-o.offset)<=o.width/2);
    return opening?[remove(opening.id)]:[...cuts.map(o=>remove(o.id)),remove(w.id)];
  }
  const door=tool==="door";
  const next=structuredClone(l);
  next.openings.push({id:unique(l,tool),wall:w.id,type:tool,offset,
    width:door?1000:1800,height:door?2200:1300,sill:door?0:900});
  return structure(next);
}

export function sample():Command[]{
  const session=workshop(),commands:Command[]=[];
  function add(tool:Exclude<Tool,"adjust"|"use">,p:Point,start?:Point){
    const base=session.read(),batch=draw(base.blueprint.levels[0]!,tool,p,start);
    session.edit(base,batch);
    commands.push(...batch);
  }
  const corners:Point[]=[[1000,1000],[7000,1000],[7000,5000],[1000,5000]];
  corners.forEach((a,i)=>add("wall",corners[(i+1)%4]!,a));
  add("door",[4000,5000]);add("window",[4000,1000]);add("chair",[4000,2500]);
  session.close();
  return commands;
}

export function validateRoom(l:Level,{parcel,navigation}:Preview){
  const room=outline(l);
  if(!l.openings.some(o=>o.type==="door"))throw Error("房间缺少入口，请在墙上加门");
  const [sx,,sz]=parcel.spawn.at;
  const free=(x:number,z:number)=>navigation.free(0,x,z);
  if(!free(sx,sz)||inside(room.points,sx,sz))throw Error("请在起点外侧留出庭院");
  for(const s of parcel.slots){
    const [x,,z]=s.support,[ax,,az]=s.approach;
    if(!inside(room.points,x,z)||!inside(room.points,ax,az)||!free(ax,az))
      throw Error("请给室内椅子前方留出起身空间");
    for(const w of l.walls){
      const line=segment(l,w);
      const near=line.at(Math.max(0,Math.min(line.length,line.project([x*1000,z*1000]))));
      if(Math.abs(near[0]-x*1000)<310&&Math.abs(near[1]-z*1000)<310)
        throw Error("椅子占用墙体或门窗");
    }
    for(let k=0;k<=20;k++){
      const px=x+(ax-x)*k/20,pz=z+(az-z)*k/20;
      if(parcel.solids.some(b=>b.id!==s.item&&b.bottom<1.8&&px>b.x0-.2&&px<b.x1+.2&&pz>b.z0-.2&&pz<b.z1+.2))
        throw Error("椅子前方有障碍");
    }
  }
  // 10 cm lattice, including exact approach points for the 50 cm editor grid.
  const queue:Point[]=[[Math.round(sx*10),Math.round(sz*10)]];
  const seen=new Set([queue[0]!.join()]);
  const pending=new Set(room.rooms);
  for(const [x,z] of queue){
    for(const r of pending)if(inside(r.points,x/10,z/10))pending.delete(r);
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]] as const){
      const p:Point=[x+dx,z+dz];
      if(!seen.has(p.join())&&free(p[0]/10,p[1]/10)){seen.add(p.join());queue.push(p);}
    }
  }
  if(pending.size){
    const r=[...pending][0]!;
    throw Error("从起点无法进屋 · "+(r.use||"房间 "+(room.rooms.indexOf(r)+1))+" 不可达，请检查门口净空");
  }
  for(const {approach:[x,,z]} of parcel.slots)
    if(!seen.has([Math.round(x*10),Math.round(z*10)].join()))throw Error("椅子不可达");
  return room;
}

export function walker({parcel,navigation}:Preview){
  let [x,,z]=parcel.spawn.at,y=1.58,yaw=0;
  let seat:typeof parcel.slots[number]|undefined;
  function nearby(){
    return parcel.slots.find(({approach:[a,,b]})=>Math.hypot(x-a,z-b)<.35&&
      [1,2,3,4].every(i=>navigation.free(0,x+(a-x)*i/4,z+(b-z)*i/4)));
  }
  return {
    pose:()=>({x,y,z,yaw,seated:!!seat,canSit:!!nearby()}),
    move(forward:number,turn:number){
      yaw+=turn;
      if(seat)return;
      const count=Math.ceil(Math.abs(forward)/.04);
      for(let i=0;i<count;i++){
        const nx=x-Math.sin(yaw)*forward/count,nz=z-Math.cos(yaw)*forward/count;
        if(navigation.free(0,nx,z))x=nx;
        if(navigation.free(0,x,nz))z=nz;
      }
    },
    interact(){
      if(seat){
        [x,,z]=seat.approach;y=1.58;seat=undefined;
      }else{
        seat=nearby();
        if(seat){[x,y,z]=seat.support;y+=.75;yaw=seat.yaw+Math.PI;}
      }
    }
  };
}

function unique(l:Level,prefix:string){
  const ids=new Set([...l.walls,...l.openings,...l.items].map(o=>o.id));
  let i=1;
  while(ids.has(prefix+i))i++;
  return prefix+i;
}
function structure(l:Level):Command[]{
  graph(l);
  const {vertices,walls,openings}=l;
  return [{type:"structure",level,structure:{vertices,walls,openings}}];
}
export function assignUse(l:Level,p:Point,use:typeof uses[number]):Command[]{
  const has=(points:Point[],[x,z]:Point)=>inside(points,x/1000,z/1000);
  const room=outline(l).rooms.find(r=>has(r.points,p));
  if(!room)throw Error("请点击房间内部");
  const entries=(l.uses??[]).filter(u=>!has(room.points,u.at));
  entries.push({at:room.anchor,use});
  return [{type:"uses",level,entries}];
}
export function selectPart(l:Level,p:Point){
  for(const w of l.walls){
    const s=segment(l,w),d=s.project(p);
    if(d<0||d>s.length||distance(p,s.at(d))>240)continue;
    const cut=l.openings.find(o=>o.wall===w.id&&Math.abs(o.offset-d)<=o.width/2);
    return cut?.id??w.id;
  }
  throw Error("请点选墙或门窗");
}
export function adjust(l:Level,id:string,change:{to?:Point;length?:number;height?:number}):Command[]{
  const next=structuredClone(l);
  const cut=next.openings.find(o=>o.id===id);
  const w=next.walls.find(w=>w.id===(cut?.wall??id));
  if(!w)throw Error("请选择墙或门窗");
  const s=segment(l,w);
  if(cut){
    if(change.to)cut.offset=s.project(change.to);
    if(change.length!==undefined)cut.width=change.length;
    if(change.height!==undefined)cut.height=change.height;
    if(cut.type==="door"&&(cut.width<600||cut.height<1900))throw Error("门至少宽 0.6 米、高 1.9 米");
    return structure(next);
  }
  const axis=s.a[0]===s.b[0]?0:1;
  if(change.length!==undefined){
    if(change.length<500||change.length%500)throw Error("墙长按 0.5 米递增");
    // Move the perpendicular end wall too, retaining the corner.
    const end=s.at(change.length);
    const side=next.walls.find(v=>{
      const line=segment(l,v),d=line.project(s.b);
      return v.id!==w.id&&d>=0&&d<=line.length&&
        line.a[1-axis]===s.b[1-axis]&&line.b[1-axis]===s.b[1-axis];
    });
    if(side)translate(side.id,end[axis===0?1:0]);
    else next.vertices[w.to]=end;
  }else if(change.to)translate(w.id,change.to[axis]);
  function translate(wallId:string,value:number){
    const line=segment(l,l.walls.find(v=>v.id===wallId)!);
    const dim=line.a[0]===line.b[0]?0:1;
    for(const [k,p] of Object.entries(l.vertices)){
      const d=line.project(p);
      if(p[dim]===line.a[dim]&&d>=0&&d<=line.length)next.vertices[k]![dim]=value;
    }
  }
  // Vertex IDs encode snapped coordinates. Rebuild once after moving shared endpoints.
  const moved=next.vertices;
  next.vertices=Object.create(null);
  for(const v of next.walls){
    for(const k of ["from","to"] as const){
      const at=moved[v[k]]!;
      v[k]="v"+at.join("-");
      next.vertices[v[k]]=at;
    }
  }
  const commands=structure(next);
  // Anchors identify a use after splitting or merging. For a wall drag, match
  // the directed bounding walls instead, so an anchor can't jump rooms.
  let before:ReturnType<typeof outline>;
  try{before=outline(l);}catch{return commands;}
  const after=outline(next);
  if(l.uses?.length){
    const entries=l.uses.map(u=>{
      const old=before.rooms.find(r=>inside(r.points,u.at[0]/1000,u.at[1]/1000));
      if(!old)return u;
      const target=after.rooms.find(r=>r.boundary===old.boundary);
      if(!target)throw Error("移动会改变已标注的房间边界，请分步调整");
      return {...u,at:target.anchor};
    });
    commands.push({type:"uses",level,entries});
  }
  return commands;
}
