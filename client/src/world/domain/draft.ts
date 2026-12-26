import {parseBlueprint,PlanError,type Blueprint,type Level,type Point,type Wall,type Item,type Opening} from "./blueprint";

export type Command={level:string}&(
  | {type:"structure";structure:Pick<Level,"vertices"|"walls"|"openings">}
  | {type:"uses";entries:NonNullable<Level["uses"]>}
  | {type:"vertex";id:string;at:Point}
  | {type:"wall";wall:Wall}
  | {type:"opening";opening:Opening}
  | {type:"place";item:Item}
  | {type:"transform";id:string;at:Point;yaw:number}
  | {type:"copy";id:string;newId:string;at:Point}
  | {type:"remove";id:string}
);
function apply(data:Blueprint,c:Command){
  const level=data.levels.find(l=>l.id===c.level);
  if(!level)throw new PlanError(c.level,"楼层不存在");
  switch(c.type){
    case "structure":
      level.vertices=c.structure.vertices;level.walls=c.structure.walls;level.openings=c.structure.openings;break;
    case "uses":level.uses=c.entries;break;
    case "vertex":
      if(!Object.hasOwn(level.vertices,c.id)&&Object.hasOwn(Object.prototype,c.id))throw new PlanError(c.id,"保留名称");
      level.vertices[c.id]=c.at;break;
    case "wall":level.walls.push(c.wall);break;
    case "opening":level.openings.push(c.opening);break;
    case "place":level.items.push(c.item);break;
    case "copy":
    case "transform":{
      const item=level.items.find(i=>i.id===c.id);
      if(!item)throw new PlanError(c.id,"家具不存在");
      if(c.type==="copy")level.items.push({...item,id:c.newId,at:c.at});
      else {item.at=c.at;item.yaw=c.yaw;}
      break;
    }
    case "remove":{
      const before=level.walls.length+level.openings.length+level.items.length;
      level.items=level.items.filter(i=>i.id!==c.id);
      level.walls=level.walls.filter(w=>w.id!==c.id);
      level.openings=level.openings.filter(o=>o.id!==c.id);
      if(before===level.walls.length+level.openings.length+level.items.length)throw new PlanError(c.id,"目标不存在");
      break;
    }
    default:throw new PlanError("command","未知操作");
  }
}

// Local edit revision only. Never substitute this counter for a server CAS.
export function createDraft(initial:unknown){
  let current=parseBlueprint(initial),revision=0;
  const undo:Blueprint[]=[],redo:Blueprint[]=[];
  const read=()=>({revision,blueprint:structuredClone(current)});
  function check(expected:number){
    if(expected!==revision)throw new PlanError("revision","草稿已更新，请重新读取");
  }
  function step(expected:number,from:Blueprint[],to:Blueprint[]){
    check(expected);
    const next=from.pop();
    if(next){to.push(current);current=next;revision++;}
    return read();
  }
  return {
    read,
    commit(expected:number,commands:readonly Command[]){
      check(expected);
      if(!Array.isArray(commands)||!commands.length||commands.length>256)throw new PlanError("commands","操作数量无效");
      const candidate=structuredClone(current);
      for(const cmd of structuredClone(commands))apply(candidate,cmd);
      const next=parseBlueprint(candidate);
      undo.push(current);if(undo.length>40)undo.shift();
      redo.length=0;current=next;revision++;
      return read();
    },
    undo:(expected:number)=>step(expected,undo,redo),
    redo:(expected:number)=>step(expected,redo,undo),
  };
}
