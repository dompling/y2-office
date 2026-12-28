import {defineAction,z,type Ctx} from "@hatch/space-sdk";
import {desc,eq,like} from "drizzle-orm";
import * as schema from "./schema";
import {requireWorldOwner} from "./world/revisions";
import {createExpansionAdapter,expansionTools,type ExpansionRepository,type ExpansionRecord,type PreviewApproval} from "./world/expansionAdapter";
import {y2OfficeNavigation} from "./world/y2OfficeNavigation";

const prefix="y2-expansion:v1:office:revision:",approvalPrefix="y2-expansion:v1:office:approval:";
const maxRevision=999999999;
const integer=(v:number)=>Number.isSafeInteger(v)&&v>=0&&v<=maxRevision;
function key(revision:number){
 if(!integer(revision)||revision<1)throw Error("扩建修订号无效");
 return prefix+String(revision).padStart(9,"0");
}
function decode(row:{key:string;value:string}|undefined):ExpansionRecord|null{
 if(!row)return null;
 const v=JSON.parse(row.value) as ExpansionRecord;
 if(!v||!integer(v.revision)||v.revision<1||row.key!==key(v.revision)||!integer(v.activeEpoch)||v.activeEpoch>v.revision||
    (v.active!==null&&(!v.active||v.active.revision!==v.activeEpoch))||typeof v.requestId!=="string"||
    typeof v.fingerprint!=="string"||!expansionTools.includes(v.kind))throw Error("扩建存档版本无效");
 return v;
}
// All reads/writes use one Space-scoped settings namespace. No DB table,
// path, owner ID or SQL is caller-controlled. Primary key at next revision
// arbitrates concurrent writes, as with existing private blueprint revisions.
function store(ctx:Ctx):ExpansionRepository{
 const db=ctx.db<typeof schema>(),table=schema.settings;
 const latest=async()=>decode((await db.select().from(table).where(like(table.key,prefix+"%")).orderBy(desc(table.key)).limit(1))[0]);
 return {
  latest,
  async get(revision){if(revision===0)return null;return decode((await db.select().from(table).where(eq(table.key,key(revision))).limit(1))[0]);},
  async append(expected,record){
   if(record.revision!==expected+1||!integer(expected)||!integer(record.revision)||((await latest())?.revision??0)!==expected)return false;
   const rows=await db.insert(table).values({key:key(record.revision),value:JSON.stringify(record)}).onConflictDoNothing().returning({key:table.key});
   return rows.length===1;
  },
 };
}
function localOwner(ctx:Ctx){
 requireWorldOwner(ctx.viewer);
 // Existing SDK's local owner context is trusted; another employee's
 // peer connection or a caller-supplied `owner/approved` field cannot authorize.
 if(ctx.viewer?.source!=="local")throw Error("需要空间主人真实本地身份");
}
function parseArgs(text:string):Record<string,unknown>{
 const v:unknown=JSON.parse(text);
 if(!v||typeof v!=="object"||Array.isArray(v))throw Error("扩建参数必须是对象");
 return v as Record<string,unknown>;
}
const digestSchema=z.string().regex(/^[a-f0-9]{64}$/);
const revisionSchema=z.number().int().min(0).max(maxRevision);
function exactApproval(value:unknown,approval:PreviewApproval){
 if(!value||typeof value!=="object")return false;
 const v=value as PreviewApproval;
 return v.kind===approval.kind&&v.mapId===approval.mapId&&v.base===approval.base&&v.targetRevision===approval.targetRevision&&v.digest===approval.digest;
}
function approvedKey(digest:string){
 if(!/^[a-f0-9]{64}$/.test(digest))throw Error("扩建预览指纹无效");
 return approvalPrefix+digest;
}
async function checkReceipt(ctx:Ctx,approval:PreviewApproval){
 const [row]=await ctx.db<typeof schema>().select().from(schema.settings).where(eq(schema.settings.key,approvedKey(approval.digest))).limit(1);
 if(!row)return false;
 const r=JSON.parse(row.value) as {approval:unknown;source?:unknown;approvedAt?:unknown};
 return r.source==="verified-local-owner"&&typeof r.approvedAt==="number"&&Number.isFinite(r.approvedAt)&&exactApproval(r.approval,approval);
}
/** Server-only active delivery; does not expose draft/approval. */
export const activeExpansionDelivery=(ctx:Ctx)=>createExpansionAdapter(y2OfficeNavigation,store(ctx)).activeDelivery();
export const expansionActions={
 readActiveExpansion:defineAction({
  description:"只读取得已生效的办公室扩建修订和几何蓝图。未更改版本不传正文；永不返回草稿、审批回执或私人数据。",
  request:z.object({knownRevision:z.number().int().min(-1).max(maxRevision)}),
  response:z.object({revision:revisionSchema,changed:z.boolean(),content:z.string().max(150000)}),
  async handler(ctx,args){
   const repo=store(ctx),head=await repo.latest(),revision=head?.activeEpoch??0;
   if(revision===args.knownRevision)return {revision,changed:false,content:""};
   if(revision<args.knownRevision)throw Error("扩建生效版本回退，保留当前场景");
   const delivery=await createExpansionAdapter(y2OfficeNavigation,repo).activeDelivery();
   return {revision:delivery.revision,changed:true,content:JSON.stringify(delivery.active)};
  },
 }),
 expansionTool:defineAction({
  description:"空间主人在固定办公区围栏内查询和修改蓝图草稿。工具名白名单；commit/rollback须事先保存真实主人对精确预览的批准，校验及CAS均通过才生效。",
  request:z.object({tool:z.enum(expansionTools),argumentsJson:z.string().max(20000)}),
  response:z.object({resultJson:z.string().max(150000)}),
  async handler(ctx,args){
   localOwner(ctx);
   const a=createExpansionAdapter(y2OfficeNavigation,store(ctx));
   const value=await a.call(args.tool,parseArgs(args.argumentsJson),{owner:ctx.viewer?.isOwner===true,confirmPreview:approval=>checkReceipt(ctx,approval)});
   return {resultJson:JSON.stringify(value)};
  },
 }),
 approveExpansionPreview:defineAction({
  description:"空间主人真实确认当前扩建草稿或历史回滚预览的精确修订和指纹。只保留批准回执，不直接生效；后续commit/rollback仍必须校验。",
  request:z.object({kind:z.enum(["commit","rollback"]),base:revisionSchema,targetRevision:revisionSchema,digest:digestSchema}),
  response:z.object({approved:z.literal(true),base:revisionSchema,targetRevision:revisionSchema,digest:digestSchema}),
  async handler(ctx,args){
   localOwner(ctx);const a=createExpansionAdapter(y2OfficeNavigation,store(ctx));
   const mapId="y2-office";
   const raw=await a.call(args.kind==="commit"?"preview":"blueprint_get",
     args.kind==="commit"?{mapId}:{mapId,layer:"rollback",targetRevision:args.targetRevision},{owner:ctx.viewer?.isOwner===true});
   const preview=raw as {base:number;targetRevision?:number;digest:string;valid?:boolean};
   const target=args.kind==="commit"?preview.base+1:preview.targetRevision;
   if(preview.base!==args.base||target!==args.targetRevision||preview.digest!==args.digest||
      (args.kind==="commit"&&preview.valid!==true))throw Error("预览已变化或未通过校验，不能批准");
   const approval:PreviewApproval={kind:args.kind,mapId,base:args.base,targetRevision:args.targetRevision,digest:args.digest};
   const row={approval,source:"verified-local-owner",approvedAt:Date.now()};
   const db=ctx.db<typeof schema>(),table=schema.settings;
   await db.insert(table).values({key:approvedKey(args.digest),value:JSON.stringify(row)}).onConflictDoNothing();
   if(!await checkReceipt(ctx,approval))throw Error("批准回执未成功保存");
   return {approved:true as const,base:args.base,targetRevision:args.targetRevision,digest:args.digest};
  },
 }),
};
