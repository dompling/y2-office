import type {Blueprint,Opening,Point} from "./blueprint";
import type {ExpansionValidationBase} from "./navTypes";
import {gymFence} from "./gymExpansion";
import {emptyExpansion,editExpansion,expansionFence,allExpansionCatalog,sampleCardroom,sampleGym,readExpansionDraft,validateExpansion,type ExpansionEdit,type ExpansionSnapshot} from "./expansion";

export const expansionTools = ["map_status","blueprint_get","catalog_list","draft_create","room_add","room_remove","opening_add","furniture_place","furniture_move","furniture_remove","station_bind","validate","preview","commit","rollback"] as const;
export type ExpansionTool=typeof expansionTools[number];
export type ExpansionRecord={
  revision:number; requestId:string; fingerprint:string; kind:ExpansionTool;
  draft:Blueprint|null; active:ExpansionSnapshot|null; activeEpoch:number;
};
export interface ExpansionRepository {
  latest():Promise<ExpansionRecord|null>;
  get(revision:number):Promise<ExpansionRecord|null>;
  /** Atomic compare-and-append, implemented by the trusted host. Never overwrite history. */
  append(expected:number,record:ExpansionRecord):Promise<boolean>;
}
export type PreviewApproval={kind:"commit"|"rollback";mapId:typeof expansionFence.mapId;base:number;targetRevision:number;digest:string};
export interface ExpansionContext {
  /** Resolved by authenticated host middleware, NEVER by MCP caller fields. */
  owner:boolean;
  /** Only a trusted owner-confirmed receipt store may authorize this exact digest.
   * If the host lacks verified preview approvals, commit/rollback stay disabled. */
  confirmPreview?:(approval:PreviewApproval)=>Promise<boolean>;
}
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const canonical=(v:unknown):string=>JSON.stringify(v,(_key,value:unknown)=>value&&typeof value==="object"&&!Array.isArray(value)
  ?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const hash=async(v:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(v)))),b=>b.toString(16).padStart(2,"0")).join("");
const integer=(n:unknown):n is number=>Number.isSafeInteger(n)&&Number(n)>=0;
const str=(n:unknown):n is string=>typeof n==="string"&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(n)&&n!=="constructor"&&n!=="prototype";
const obj=(v:unknown,keys:readonly string[])=>{
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==keys.length||
    keys.some(k=>!Object.hasOwn(v,k)))throw Error("参数不符合扩建工具契约");
  return v as Record<string,unknown>;
};
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const emptyRecord=():ExpansionRecord=>({revision:0,requestId:"initial",fingerprint:"",kind:"map_status",draft:null,active:null,activeEpoch:0});
const fieldNames:Record<ExpansionTool,readonly string[]>={
  map_status:[],blueprint_get:["layer"],catalog_list:[],validate:[],preview:[],
  draft_create:["sample"],room_add:[],room_remove:[],opening_add:["opening"],
  furniture_place:["id","asset","at","yaw"],furniture_move:["id","at","yaw"],furniture_remove:["id"],station_bind:["id"],
  commit:["digest"],rollback:["targetRevision","digest"],
};
const mutation=["draft_create","room_add","room_remove","opening_add","furniture_place","furniture_move","furniture_remove","station_bind","commit","rollback"] as const;
const writes=new Set<ExpansionTool>(mutation);
const point=(v:unknown):v is Point=>Array.isArray(v)&&v.length===2&&v.every(integer);
const yaw=(v:unknown):v is number=>integer(v)&&[0,90,180,270].includes(v);
const openingKeys=["id","wall","type","offset","width","height","sill"] as const;
function toEdit(name:ExpansionTool,args:Record<string,unknown>):ExpansionEdit{
  if(name==="room_add"||name==="room_remove")return {type:name};
  if(name==="opening_add"){
    const o=obj(args.opening,openingKeys);
    if(!str(o.id)||!str(o.wall)||o.type!=="window"||![o.offset,o.width,o.height,o.sill].every(integer))throw Error("无效窗口");
    return {type:name,opening:o as unknown as Opening};
  }
  if(!str(args.id))throw Error("无效家具标识");
  if(name==="furniture_place"||name==="furniture_move"){
    if(!point(args.at)||!yaw(args.yaw))throw Error("无效家具位置/朝向");
    if(name==="furniture_move")return {type:name,id:args.id,at:args.at,yaw:args.yaw};
    if(!str(args.asset))throw Error("无效家具目录标识");
    return {type:name,id:args.id,asset:args.asset,at:args.at,yaw:args.yaw};
  }
  if(name==="furniture_remove"||name==="station_bind")return {type:name,id:args.id};
  throw Error("未知编辑操作");
}
const previewHash=(kind:PreviewApproval["kind"],base:number,targetRevision:number,blueprint:Blueprint|null)=>hash({
  version:1,kind,mapId:expansionFence.mapId,fence:blueprint?.id??expansionFence.id,base,targetRevision,blueprint,
});
/** Bounded repo-side dispatcher. No filesystem, raw DB, host commands, URLs, user code,
 * credentials or direct production SDK registration. The external MCP host must inject
 * authenticated owner identity, atomic storage and the actual approval verifier. */
export function createExpansionAdapter(base:ExpansionValidationBase,repo:ExpansionRepository){
  if(base.id!==expansionFence.mapId)throw Error("地图不匹配");
  async function active():Promise<ExpansionSnapshot|null>{
    const s=(await repo.latest())?.active;
    if(!s)return null;
    const v=validateExpansion(s,base);
    if(!v.valid)throw Error("生效蓝图校验失败");
    return {revision:s.revision,blueprint:v.compiled.plan};
  }
  async function activeDelivery(){
    const record=await repo.latest();
    const s=record?.active;
    if(!s)return {revision:record?.activeEpoch??0,active:null};
    const v=validateExpansion(s,base);
    if(!v.valid||s.revision!==record?.activeEpoch)throw Error("生效蓝图校验失败");
    return {revision:s.revision,active:{revision:s.revision,blueprint:v.compiled.plan}};
  }
  async function call(name:ExpansionTool,input:unknown,ctx:ExpansionContext):Promise<unknown>{
    if(ctx.owner!==true)throw Error("需要已验证的空间所有者");
    if(!expansionTools.includes(name))throw Error("未知扩建工具");
    const mut=writes.has(name),keys=["mapId",...fieldNames[name],...(mut?["base","requestId"]:[])];
    // Optional rollback preview is deliberately a read (blueprint_get layer history),
    // not an approval-controlled write.
    const history=name==="blueprint_get"&&input&&typeof input==="object"&&(input as {layer?:unknown}).layer==="rollback";
    const args=obj(input,history?[...keys,"targetRevision"]:keys);
    if(args.mapId!==expansionFence.mapId)throw Error("地图不在扩建白名单");
    const current=await repo.latest()??emptyRecord();
    const layout=()=>{if(!current.draft)throw Error("没有草稿");return readExpansionDraft(current.draft);};
    const previous=async(n:unknown)=>{
      if(!integer(n)||n>current.revision)throw Error("未知回滚版本");
      if(n===0)return null;
      const record=await repo.get(n);
      if(!record||record.active?.revision!==n)throw Error("只能回滚到真实历史生效版本");
      return validateExpansion(record.active,base).valid?readExpansionDraft(record.active.blueprint):(()=>{throw Error("历史版本不再通过校验");})();
    };
    if(name==="map_status")return {mapId:base.id,revision:current.revision,activeRevision:current.activeEpoch,hasDraft:!!current.draft,fence:expansionFence,gymFence};
    if(name==="catalog_list")return clone(allExpansionCatalog);
    if(name==="blueprint_get"){
      if(history){
        const target=await previous(args.targetRevision);
        return {base:current.revision,targetRevision:args.targetRevision,blueprint:target,digest:await previewHash("rollback",current.revision,args.targetRevision as number,target)};
      }
      if(args.layer==="draft")return {revision:current.revision,blueprint:current.draft?layout():null};
      if(args.layer==="active")return clone(current.active);
      throw Error("未知蓝图层");
    }
    if(name==="preview"||name==="validate"){
      const blueprint=layout(),v=validateExpansion({revision:current.revision,blueprint},base);
      const result={base:current.revision,valid:v.valid,errors:v.errors,stats:v.stats};
      return name==="validate"?result:{...result,blueprint,digest:await previewHash("commit",current.revision,current.revision+1,blueprint)};
    }
    if(!integer(args.base)||!str(args.requestId))throw Error("无效修订或请求标识");
    const fingerprint=await hash({name,args}),replay=await repo.get(args.base+1);
    if(replay?.requestId===args.requestId&&replay.fingerprint===fingerprint)return clone(replay);
    if(args.base!==current.revision)throw Error("草稿已变化，请重新读取预览");
    const next:ExpansionRecord={...clone(current),revision:current.revision+1,kind:name,requestId:args.requestId,fingerprint};
    if(name==="draft_create"){
      if(args.sample==="empty")next.draft=emptyExpansion();
      else if(args.sample==="cardroom")next.draft=sampleCardroom();
      else if(args.sample==="gym"){
        if(!current.active||!validateExpansion(current.active,base).valid)throw Error("需先有有效的生效棋牌室");
        next.draft=sampleGym(current.active.blueprint);
      }
      else throw Error("未知样板");
    }else if(name==="commit"||name==="rollback"){
      let draft:Blueprint|null,targetRevision:number;
      if(name==="commit"){
        draft=layout();targetRevision=next.revision;
        const v=validateExpansion({revision:targetRevision,blueprint:draft},base);
        if(!v.valid)throw Error("草稿未通过校验: "+v.errors.join("; "));
      }else {draft=await previous(args.targetRevision);targetRevision=args.targetRevision as number;}
      const digest=await previewHash(name,current.revision,targetRevision,draft);
      if(!hex(args.digest)||args.digest!==digest)throw Error("预览指纹或修订不匹配");
      if(!ctx.confirmPreview||await ctx.confirmPreview({kind:name,mapId:expansionFence.mapId,base:current.revision,targetRevision,digest})!==true)
        throw Error("缺少所有者对该预览的真实确认，未生效");
      next.active=draft?{revision:next.revision,blueprint:draft}:null;next.activeEpoch=next.revision;
    }else next.draft=editExpansion(layout(),toEdit(name,args));
    if(!await repo.append(current.revision,clone(next)))throw Error("修订冲突，请重新预览");
    return clone(next);
  }
  return {active,activeDelivery,call};
}

/** Registration metadata consumed by the external MCP host. This does not
 * register or expand the privileges of any existing tool itself. */
const schemaId={type:"string",pattern:"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$"} as const;
const schemaInt={type:"integer",minimum:0} as const;
const schemaPoint={type:"array",items:schemaInt,minItems:2,maxItems:2} as const;
const schemaDigest={type:"string",pattern:"^[0-9a-f]{64}$"} as const;
const inputSchemas:Record<string,unknown>={
  id:schemaId,asset:{enum:allExpansionCatalog.map(a=>a.id)},at:schemaPoint,yaw:{enum:[0,90,180,270]},
  digest:schemaDigest,targetRevision:schemaInt,sample:{enum:["empty","cardroom","gym"]},layer:{enum:["draft","active"]},
  opening:{type:"object",additionalProperties:false,required:openingKeys,properties:{
    id:schemaId,wall:{enum:["east-wall","south-wall","west-wall","gym-east-wall","gym-south-wall","gym-west-wall"]},type:{const:"window"},
    offset:schemaInt,width:{type:"integer",minimum:1,maximum:2000},height:{type:"integer",minimum:1,maximum:3000},sill:{type:"integer",minimum:900,maximum:3000},
  }},
};
export const expansionToolDefinitions=expansionTools.map(name=>{
  const properties={mapId:{const:expansionFence.mapId},...(writes.has(name)?{base:schemaInt,requestId:schemaId}:{}),
    ...Object.fromEntries(fieldNames[name].map(k=>[k,inputSchemas[k]]))};
  const regular={type:"object",additionalProperties:false,properties,required:Object.keys(properties)};
  const inputSchema=name==="blueprint_get"?{oneOf:[regular,{type:"object",additionalProperties:false,
    properties:{mapId:{const:expansionFence.mapId},layer:{const:"rollback"},targetRevision:schemaInt},required:["mapId","layer","targetRevision"]}]}:regular;
  return {name,description:"Y2 bounded blueprint "+name,inputSchema,annotations:{readOnlyHint:!writes.has(name),destructiveHint:name==="commit"||name==="rollback"}};
});
