import type {Level,Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {draw,outline,selectPart} from "./room";
import {graph} from "./topology";

export function divide(l:Level,start:Point,end:Point,door:boolean):Command[]{
  const to:Point=Math.abs(end[0]-start[0])>=Math.abs(end[1]-start[1])?[end[0],start[1]]:[start[0],end[1]];
  const [change]=draw(l,"wall",to,start);
  if(change?.type!=="structure")throw Error("无法创建隔墙");
  const next={...l,...change.structure};
  if(door){
    const length=Math.hypot(to[0]-start[0],to[1]-start[1]);
    if(length<1500)throw Error("带门隔墙至少长 1.5 米");
    const wall=next.walls.at(-1)!;
    let n=0;
    const ids=new Set([...l.walls,...l.items,...l.openings].map(v=>v.id));
    while(ids.has("partition-door-"+n))n++;
    next.openings.push({id:"partition-door-"+n,type:"door",wall:wall.id,
      offset:length/2,width:1000,height:2200,sill:0});
    graph(next);
  }
  const before=outline(l),after=outline(next);
  if(before.area!==after.area||before.rooms.length>=after.rooms.length)throw Error("隔墙两端需要连接已有墙体");
  return [change];
}

export function removeDivider(l:Level,at:Point):Command[]{
  const id=selectPart(l,at),key=l.openings.find(o=>o.id===id)?.wall??id;
  const next={...l,walls:l.walls.filter(w=>w.id!==key),openings:l.openings.filter(o=>o.wall!==key)};
  const before=outline(l);
  let after;
  try{after=outline(next);}catch{throw Error("请保留外墙和其他隔墙的支撑");}
  if(after.area!==before.area||after.rooms.length>=before.rooms.length)throw Error("只能拆除内部隔墙");
  return [{type:"structure",level:l.id,structure:{vertices:l.vertices,walls:next.walls,openings:next.openings}}];
}
