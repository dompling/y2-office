import type {Blueprint} from "../domain/blueprint";

export function compareDrafts(local:Blueprint,remote:Blueprint){
  function entries(plan:Blueprint){
    return new Map(plan.levels.flatMap(l=>l.items.map(i=>[l.id+"/"+i.id,JSON.stringify([
      i.at,i.yaw,i.asset,i.version,plan.assets.find(a=>a.id===i.asset)
    ])] as const)));
  }
  const a=entries(local),b=entries(remote);
  const count=(m:Map<string,string>,n:Map<string,string>)=>[...m.keys()].filter(k=>!n.has(k)).length;
  const structure=(p:Blueprint)=>JSON.stringify([p.footprint,p.stair,p.levels.map(l=>({
    id:l.id,vertices:l.vertices,walls:l.walls,doors:l.openings,finish:l.floorFinish,uses:l.uses
  }))]);
  return {localOnly:count(a,b),remoteOnly:count(b,a),
    changed:[...a].filter(([key,v])=>b.has(key)&&b.get(key)!==v).length,
    structure:structure(local)!==structure(remote)};
}
