import {rectangle} from "./room";
import {graph,inside,outline,segment} from "./topology";
import type {Blueprint,Level,Point,Wall} from "../domain/blueprint";
import type {Command} from "../domain/draft";

// One complete room is one history entry. Keep the original wall IDs and
// openings on shared edges; extend only the portions that don't exist yet.
export function buildRoom(plan:Blueprint,l:Level,a:Point,b:Point):Command[]{
  if([...a,...b].some(n=>!Number.isFinite(n)||n%500!==0))throw Error("房间请对齐半米地块网格");
  const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),z0=Math.min(a[1],b[1]),z1=Math.max(a[1],b[1]);
  if(x0<0||z0<0||x1>plan.footprint.width||z1>plan.footprint.depth)
    throw Error("房间超出地块");
  if(x1-x0<1500||z1-z0<1500)throw Error("带门房间宽和深至少各 1.5 米");
  const corners:Point[]=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  const before=l.walls.length?outline(l):undefined;
  if(before){
    // The user grid is half-metre; checking each cell interior avoids accepting
    // a rectangle that partly overlaps an existing concave room.
    for(let x=x0+250;x<x1;x+=500)for(let z=z0+250;z<z1;z+=500)
      if(inside(before.points,x/1000,z/1000))throw Error("房间不能重叠，请沿现有墙向外拖");
  }
  const next=structuredClone(l);
  const ids=new Set([...next.walls,...next.openings,...next.items].map(v=>v.id));
  function id(prefix:string){let n=1;while(ids.has(l.id+"-"+prefix+n))n++;const key=l.id+"-"+prefix+n;ids.add(key);return key;}
  function wall(a:Point,b:Point){
    const from="v"+a.join("-"),to="v"+b.join("-");
    next.vertices[from]=a;next.vertices[to]=b;
    next.walls.push({id:id("room-wall"),from,to,thickness:120});
    return next.walls.at(-1)!;
  }
  const shared:{w:Wall;lo:number;hi:number}[]=[];
  const outer:Wall[]=[];
  if(!before){
    const [cmd]=rectangle(l,corners[0]!,corners[2]!);
    if(cmd?.type!=="structure")throw Error("无法建造房间");
    Object.assign(next,cmd.structure);
    outer.push(...next.walls);
  }else for(let i=0;i<4;i++){
    const a=corners[i]!,b=corners[(i+1)%4]!;
    const axis=a[0]===b[0]?1:0,other=(1-axis) as 0|1;
    const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
    const at=(v:number)=>axis===0?[v,a[1]] as Point:[a[0],v] as Point;
    const covered:{lo:number;hi:number}[]=[];
    for(const w of l.walls){
      const line=segment(l,w);
      if(line.a[other]!==a[other]||line.b[other]!==a[other])continue;
      const start=Math.max(lo,Math.min(line.a[axis],line.b[axis])),end=Math.min(hi,Math.max(line.a[axis],line.b[axis]));
      if(end<=start)continue;
      covered.push({lo:start,hi:end});
      const u=line.project(at(start)),v=line.project(at(end));
      shared.push({w,lo:Math.min(u,v),hi:Math.max(u,v)});
    }
    let cursor=lo;
    for(const range of covered.sort((u,v)=>u.lo-v.lo)){
      if(range.lo>cursor)outer.push(wall(at(cursor),at(range.lo)));
      cursor=Math.max(cursor,range.hi);
    }
    if(cursor<hi)outer.push(wall(at(cursor),at(hi)));
  }
  if(before&&!shared.length)throw Error("新房间须与旧房间共享一段墙");
  if(l.id==="L0"||before){
    const candidates=before?shared:outer.map(w=>({w,lo:0,hi:segment(next,w).length}));
    const dest=plan.spawn.at;
    // First room gets the door on the side nearest the approach point;
    // attached rooms prefer an existing usable common doorway.
    const existing=candidates.some(({w,lo,hi})=>next.openings.some(o=>o.wall===w.id&&o.type==="door"&&o.offset-o.width/2>=lo+60&&o.offset+o.width/2<=hi-60));
    if(!existing){
      const sorted=candidates.filter(c=>c.hi-c.lo>=1500).sort((u,v)=>{
        if(before)return (v.hi-v.lo)-(u.hi-u.lo);
        const distance=({w,lo,hi}:typeof u)=>{const p=segment(next,w).at((lo+hi)/2);return Math.hypot(p[0]-dest[0],p[1]-dest[1]);};
        return distance(u)-distance(v);
      });
      let door=false;
      for(const {w,lo,hi} of sorted){
        const offset=(lo+hi)/2;
        if(next.openings.some(o=>o.wall===w.id&&Math.abs(o.offset-offset)<o.width/2+560))continue;
        next.openings.push({id:id("room-door"),type:"door",wall:w.id,offset,width:1000,height:2200,sill:0});
        try{graph(next);door=true;break;}catch{next.openings.pop();}
      }
      if(!door)throw Error("共墙没有足够的开门位置");
    }
  }
  const after=outline(next);
  if(after.rooms.length!==(before?.rooms.length??0)+1||after.area!==(before?.area??0)+(x1-x0)*(z1-z0)/1e6)
    throw Error("请将房间完整接在现有外墙上");
  const {vertices,walls,openings}=next;
  return [{type:"structure",level:l.id,structure:{vertices,walls,openings}}];
}
