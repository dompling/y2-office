import {emptyPlot,type Level,type Point,type Wall} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {createWorldSession} from "../runtime/session";
import type {prepareParcel} from "../runtime/parcel";

export type Preview=NonNullable<ReturnType<typeof prepareParcel>>;
export type Tool="wall"|"door"|"window"|"chair"|"erase";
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

export function segment(l:Level,w:Wall){
  const a=l.vertices[w.from]!,b=l.vertices[w.to]!;
  const dx=Math.sign(b[0]-a[0]),dz=Math.sign(b[1]-a[1]);
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const at=(offset:number):Point=>[a[0]+dx*offset,a[1]+dz*offset];
  return {a,b,length,at,project:([x,z]:Point)=>(x-a[0])*dx+(z-a[1])*dz};
}
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function draw(l:Level,tool:Tool,p:Point,start?:Point,yaw=0):Command[]{
  const id=tool+"-"+p.join("-");
  if(tool==="wall"){
    if(!start||distance(p,start)===0)throw Error("请选择另一个端点");
    if(start[0]!==p[0]&&start[1]!==p[1])throw Error("请沿横向或纵向画墙");
    const from="v"+start.join("-"),to="v"+p.join("-");
    return [{type:"vertex",level,id:from,at:start},{type:"vertex",level,id:to,at:p},
      {type:"wall",level,wall:{id:from+"_"+to,from,to,thickness:120}}];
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
  return [{type:"opening",level,opening:{id,wall:w.id,type:tool,offset,
    width:door?1000:1800,height:door?2200:1300,sill:door?0:900}}];
}

export function sample():Command[]{
  const session=workshop(),commands:Command[]=[];
  function add(tool:Tool,p:Point,start?:Point){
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

// Single simple orthogonal cycle. Reject branches, overlaps and crossings
// before computing the area or creating a floor.
export function outline(l:Level){
  const edges=new Map<string,string[]>();
  for(const w of l.walls){
    for(const [a,b] of [[w.from,w.to],[w.to,w.from]] as const)
      edges.set(a,[...(edges.get(a)??[]),b]);
  }
  if(!l.walls.length||[...edges.values()].some(v=>v.length!==2))throw Error("请将墙体首尾闭合");
  const first=l.walls[0]!.from,points:Point[]=[];
  let previous="",key=first;
  do{
    points.push(l.vertices[key]!);
    const next=edges.get(key)!.find(v=>v!==previous)!;
    previous=key;key=next;
  }while(key!==first);
  if(points.length!==l.walls.length)throw Error("当前仅支持一间房");
  let twice=0;
  for(const [i,a] of points.entries()){
    const b=points[(i+1)%points.length]!;
    twice+=a[0]*b[1]-a[1]*b[0];
    for(let j=i+1;j<points.length;j++){
      const c=points[j]!,d=points[(j+1)%points.length]!;
      const overlap=(k:0|1)=>Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-
        Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]));
      const x=overlap(0),z=overlap(1);
      if(x>=0&&z>=0&&(x+z>0||!(j===i+1||i===0&&j===points.length-1)))throw Error("墙段交叉或重叠");
    }
  }
  return {points,area:Math.abs(twice)/2e6};
}

function inside(points:Point[],x:number,z:number){
  let odd=false;
  points.forEach(([ax,az],i)=>{
    const [,bz]=points[(i+1)%points.length]!;
    if((az>z*1000)!==(bz>z*1000)&&ax>x*1000)odd=!odd;
  });
  return odd;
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
  let entered=false;
  for(const [x,z] of queue){
    if(!entered&&inside(room.points,x/10,z/10))entered=true;
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]] as const){
      const p:Point=[x+dx,z+dz];
      if(!seen.has(p.join())&&free(p[0]/10,p[1]/10)){seen.add(p.join());queue.push(p);}
    }
  }
  if(!entered)throw Error("从起点无法进屋，请检查门口净空");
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
