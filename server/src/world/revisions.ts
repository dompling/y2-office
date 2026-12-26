import {privateDraft} from "./validate";

export const prefix="y2-world:v1:site:";
export type Stored={version:number;requestId:string;created:number;content:string;restoredFrom:number};
export type Request={base:number;requestId:string;content:string;restore:number};
export type Repository={
  latest:()=>Promise<Stored|undefined>;
  get:(key:string)=>Promise<Stored|undefined>;
  insert:(key:string,value:Stored)=>Promise<boolean>;
};
export function key(revision:number){
  if(!Number.isSafeInteger(revision)||revision<1||revision>999999999)throw Error("修订号无效");
  return prefix+String(revision).padStart(9,"0");
}
export function requireWorldOwner(viewer:{isOwner?:boolean}|null|undefined){
  if(viewer?.isOwner!==true)throw Error("只有空间主人可访问私人蓝图");
}
export async function readWorld(db:Repository,version:number){
  const row=version===0?await db.latest():await db.get(key(version));
  if(!row&&version!==0)throw Error("找不到该修订");
  if(!row)return {version:0,created:0,content:""};
  return {version:row.version,created:row.created,content:row.content};
}
export async function saveWorld(db:Repository,r:Request){
  const version=r.base+1,slot=key(version);
  if(!/^[0-9]+:[a-zA-Z0-9-]{8,80}$/.test(r.requestId)||!r.requestId.startsWith(r.base+":"))
    throw Error("保存请求和基线不匹配");
  if(r.restore<0||r.restore>r.base||!Number.isSafeInteger(r.restore)||!!r.restore===!!r.content)
    throw Error("请选择提交草稿或恢复历史版本");
  const raw=r.restore?(await readWorld(db,r.restore)).content:r.content;
  if(raw.length>150000)throw Error("蓝图超出云端草稿限制");
  const content=JSON.stringify(privateDraft(JSON.parse(raw),true));
  const row={version,content,requestId:r.requestId,created:Date.now(),restoredFrom:r.restore};
  const head=(await db.latest())?.version??0;
  // One insert includes the revision, content and idempotency record.
  // The primary key on the next slot arbitrates concurrent writers.
  if(head===r.base&&await db.insert(slot,row))return {version,status:"saved" as const};
  const existing=await db.get(slot);
  if(existing?.requestId===r.requestId){
    if(existing.content!==row.content||existing.restoredFrom!==r.restore)throw Error("相同请求不能更改内容");
    return {version,status:"replayed" as const};
  }
  return {version:(await db.latest())?.version??0,status:"conflict" as const};
}
