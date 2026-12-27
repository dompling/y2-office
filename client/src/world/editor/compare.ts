import type {Blueprint,Level} from "../domain/blueprint";

// Input is validated portable JSON. Compare object keys independent of insertion order.
function key(value:unknown){
  return JSON.stringify(value,(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
const paper=(l:Level)=>l.wallpaper&&[l.wallpaper.pattern,l.wallpaper.color.toLowerCase()];
const byId=(a:{id:string},b:{id:string})=>a.id<b.id?-1:a.id>b.id?1:0;
const building=(l:Level)=>[l.elevation,l.height,l.vertices,[...l.walls].sort(byId),[...l.openings].sort(byId),l.uses??[]];

export function draftDifferences(local:Blueprint,remote:Blueprint){
  const lines:string[]=[];
  let localOnly=0,remoteOnly=0,changed=0,structure=false;
  function note(text:string){structure=true;lines.push(text);}
  if(key(local.footprint)!==key(remote.footprint))note("地块尺寸不同");
  if(key(local.stair)!==key(remote.stair))note("楼梯不同");
  if(key(local.spawn)!==key(remote.spawn))note("出生点不同");
  const assets=(p:Blueprint)=>new Map(p.assets.map(a=>[a.id,key(a)]));
  const a=assets(local),b=assets(remote);
  const levels=new Set([...local.levels,...remote.levels].map(l=>l.id));
  for(const id of levels){
    const left=local.levels.find(l=>l.id===id),right=remote.levels.find(l=>l.id===id);
    const floor=(Number(id.slice(1))+1)+" 层";
    if(!left||!right)note(floor+"仅"+(left?"本机":"云端")+"有");
    else{
      if(key(building(left))!==key(building(right)))note(floor+"墙体、门窗或房间信息不同");
      if(left.floorFinish!==right.floorFinish)note(floor+"地板不同");
      if(key(paper(left))!==key(paper(right)))note(floor+"墙纸不同");
    }
    const other=new Map(right?.items.map(i=>[i.id,i]));
    for(const item of left?.items??[]){
      const match=other.get(item.id),label=floor+" · "+item.id;
      if(!match){localOnly++;lines.push(label+" 仅本机有");continue;}
      other.delete(item.id);
      const changes:string[]=[];
      if(key(item.at)!==key(match.at))changes.push("位置");
      if(item.yaw!==match.yaw)changes.push("朝向");
      if(item.tint?.toLowerCase()!==match.tint?.toLowerCase())changes.push("颜色");
      if(item.asset!==match.asset||item.version!==match.version||a.get(item.asset)!==b.get(match.asset))changes.push("模型");
      if(key(item.slots)!==key(match.slots))changes.push("交互点");
      if(changes.length){changed++;lines.push(label+" 的"+changes.join("、")+"不同");}
    }
    remoteOnly+=other.size;
    for(const item of other.values())lines.push(floor+" · "+item.id+" 仅云端有");
  }
  return {summary:{localOnly,remoteOnly,changed,structure},lines};
}

export function compareDrafts(local:Blueprint,remote:Blueprint){
  return draftDifferences(local,remote).summary;
}
