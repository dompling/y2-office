import {requireWorldOwner} from "./revisions";
import {privateDraft} from "./validate";

export type Grant={epoch:number;version:number};
export type Access={
  current:()=>Promise<Grant>;
  append:(next:Grant)=>Promise<boolean>;
  read:(version:number)=>Promise<string>;
};
export function drawing(json:string){
  const plan=privateDraft(JSON.parse(json),true);
  return {width:plan.footprint.width,depth:plan.footprint.depth,levels:plan.levels.map(l=>({
    walls:l.walls.map(w=>[l.vertices[w.from]!,l.vertices[w.to]!] as const),
    items:l.items.map(i=>{
      const [width,,depth]=plan.assets.find(a=>a.id===i.asset)!.size;
      return {at:i.at,yaw:i.yaw,width,depth};
    })
  }))};
}
export async function changeAccess(db:Access,viewer:{isOwner?:boolean}|undefined,base:number,version:number){
  requireWorldOwner(viewer);
  if(!Number.isSafeInteger(version)||version<0||version>999999999||
     !Number.isSafeInteger(base)||base<0||base>=999999999)throw Error("授权参数无效");
  if(version) drawing(await db.read(version));
  const next={epoch:base+1,version};
  if((await db.current()).epoch!==base||!await db.append(next))throw Error("权限已变化，请重新查询");
  return next;
}
export async function visit(db:Access){
  const grant=await db.current();
  if(!grant.version)throw Error("暂无访问权限");
  const view=drawing(await db.read(grant.version));
  const latest=await db.current();
  if(latest.epoch!==grant.epoch||latest.version!==grant.version)throw Error("访问权限已变化");
  return JSON.stringify(view);
}
