import {parseBlueprint,PlanError,type Blueprint,type Level,type Point,type Wall,type Item,type Opening} from "./blueprint";

export type Command={level:string}&(
  | {type:"wallpaper";value:Level["wallpaper"]|null}
  | {type:"tint";ids:string[];color:string|null}
  | {type:"finish";finish:string}
  | {type:"asset";asset:Blueprint["assets"][number]}
  | {type:"upper";floor:Level|null}
  | {type:"stair";stair:Blueprint["stair"]|null}
  | {type:"restore";blueprint:Blueprint;localKey?:string}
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
    case "wallpaper":
      if(c.value===null)delete level.wallpaper;
      else if(c.value)level.wallpaper=c.value;
      else throw new PlanError(c.level,"墙面设置无效");
      break;
    case "tint":{
      const ids=new Set(c.ids);
      if(!ids.size||ids.size!==c.ids.length)throw new PlanError(c.level,"请重新选择家具");
      for(const item of level.items)if(ids.delete(item.id)){
        if(c.color===null)delete item.tint;else item.tint=c.color;
      }
      if(ids.size)throw new PlanError(c.level,"家具已变更");
      break;
    }
    case "finish":level.floorFinish=c.finish;break;
    case "asset":data.assets.push(c.asset);break;
    case "restore":{
      const plan=parseBlueprint(c.blueprint);
      if(plan.id!==data.id)throw new PlanError("id","草稿地块不匹配");
      delete data.stair;Object.assign(data,plan);break;
    }
    case "upper":
      if(data.levels[0]?.id!=="L0"||c.level!=="L0")throw new PlanError("level","请选择一层");
      if(c.floor){
        if(data.levels.length!==1||c.floor.id!=="L1")throw new PlanError("level","二层已存在或编号无效");
        data.levels.push(c.floor);
      }else{
        if(data.levels.length!==2||data.levels[1]?.id!=="L1")throw new PlanError("level","没有可移除的二层");
        data.levels.pop();delete data.stair;
      }
      break;
    case "stair":
      if(c.stair)data.stair=c.stair;
      else delete data.stair;
      break;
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
  // Browser-local life state follows undo/redo without entering portable JSON.
  const localKeys=new WeakMap<Blueprint,string>();
  const newKey=()=>globalThis.crypto.randomUUID();
  function localKey(){
    if(!localKeys.has(current))localKeys.set(current,newKey());
    return localKeys.get(current)!;
  }
  localKey();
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
    read,localKey,
    commit(expected:number,commands:readonly Command[]){
      check(expected);
      if(!Array.isArray(commands)||!commands.length||commands.length>256)throw new PlanError("commands","操作数量无效");
      const candidate=structuredClone(current);
      for(const cmd of structuredClone(commands))apply(candidate,cmd);
      const next=parseBlueprint(candidate);
      const restore=[...commands].reverse().find(c=>c.type==="restore");
      if(restore?.type==="restore"){
        if(restore.localKey&&/^[a-zA-Z0-9-]{1,64}$/.test(restore.localKey))localKeys.set(next,restore.localKey);
        if(!localKeys.has(next))localKeys.set(next,newKey());
      }else localKeys.set(next,localKey());
      undo.push(current);if(undo.length>40)undo.shift();
      redo.length=0;current=next;revision++;
      return read();
    },
    undo:(expected:number)=>step(expected,undo,redo),
    redo:(expected:number)=>step(expected,redo,undo),
  };
}
