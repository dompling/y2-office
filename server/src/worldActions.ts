import {defineAction,z,type Ctx} from "@hatch/space-sdk";
import {linkedMuseId,employeeIdentity} from "./employeeIdentity";
import {visit,changeAccess,type Access,type Grant} from "./world/sharing";
import {key as revisionKey} from "./world/revisions";
import {desc,eq,like} from "drizzle-orm";
import * as schema from "./schema";
import {prefix,readWorld,saveWorld,requireWorldOwner,type Repository,type Stored} from "./world/revisions";

// The database is already scoped to the Space. Never accept a caller-supplied
// table, owner, space or key. Keep the private draft namespace append-only.
function store(ctx:Ctx):Repository{
  requireWorldOwner(ctx.viewer);
  const db=ctx.db<typeof schema>(),table=schema.settings;
  function unpack(row:{value:string}|undefined):Stored|undefined{
    return row?JSON.parse(row.value):undefined;
  }
  return {
    async latest(){
      return unpack((await db.select().from(table).where(like(table.key,prefix+"%")).orderBy(desc(table.key)).limit(1))[0]);
    },
    async get(key){
      return unpack((await db.select().from(table).where(eq(table.key,key)).limit(1))[0]);
    },
    async insert(key,value){
      const rows=await db.insert(table).values({key,value:JSON.stringify(value)}).onConflictDoNothing().returning({key:table.key});
      return rows.length===1;
    },
  };
}
const revision=z.number().int().min(0).max(999999999);
const member=z.enum(["多啦A","Hana","Ziggy","恒恒的 Muse"]);
const grant=z.object({epoch:revision,version:revision});
function permissions(ctx:Ctx,account:string|undefined):Access{
  if(!account)throw Error("暂无访问权限");
  const db=ctx.db<typeof schema>(),table=schema.settings;
  // Encode the trusted ID as hex to exclude LIKE wildcards and separators.
  const root="y2-visit:v1:"+Array.from(account,c=>c.codePointAt(0)!.toString(16)).join("-")+":";
  return {
    async current(){
      const [row]=await db.select().from(table).where(like(table.key,root+"%")).orderBy(desc(table.key)).limit(1);
      return row?grant.parse(JSON.parse(row.value)):{epoch:0,version:0};
    },
    async append(next:Grant){
      const key=root+String(next.epoch).padStart(9,"0");
      const rows=await db.insert(table).values({key,value:JSON.stringify(next)}).onConflictDoNothing().returning({key:table.key});
      return rows.length===1;
    },
    async read(version){
      const [row]=await db.select().from(table).where(eq(table.key,revisionKey(version))).limit(1);
      if(!row)throw Error("修订不存在");
      return (JSON.parse(row.value) as Stored).content;
    }
  };
}
export const worldActions={
  inspectWorldAccess:defineAction({
    description:"主人查询指定成员的只读平面图权限。",
    request:z.object({member}),response:grant,
    async handler(ctx,args){
      requireWorldOwner(ctx.viewer);
      return permissions(ctx,linkedMuseId(args.member)).current();
    }
  }),
  setWorldAccess:defineAction({
    description:"主人确认后将指定修订的几何平面图授权给单个成员只读，版本零撤销。",
    request:z.object({member,base:revision,version:revision}),response:grant,
    async handler(ctx,args){
      requireWorldOwner(ctx.viewer);
      return changeAccess(permissions(ctx,linkedMuseId(args.member)),ctx.viewer??undefined,args.base,args.version);
    }
  }),
  visitWorld:defineAction({
    description:"已授权成员只读查看指定版本的几何平面图。",
    request:z.object({}),response:z.object({drawing:z.string()}),
    async handler(ctx){
      const identity=employeeIdentity(ctx);
      if(!identity?.memberName||ctx.viewer?.source!=="peer")throw Error("暂无访问权限");
      return {drawing:await visit(permissions(ctx,identity.museId))};
    }
  }),
  readPrivateBlueprint:defineAction({
    description:"主人读取本空间私人小院草稿。版本 0 读取最新修订。",
    request:z.object({version:revision}),
    response:z.object({version:revision,created:z.number(),content:z.string()}),
    async handler(ctx,args){return readWorld(store(ctx),args.version);},
  }),
  appendPrivateBlueprint:defineAction({
    description:"主人明确保存或恢复小院私人草稿。追加修订，不发布、分享或更改线上场景。",
    request:z.object({base:revision,requestId:z.string().max(96),content:z.string().max(150000),restore:revision}),
    response:z.object({version:revision,status:z.enum(["saved","replayed","conflict"])}),
    async handler(ctx,args){return saveWorld(store(ctx),args);},
  }),
};
