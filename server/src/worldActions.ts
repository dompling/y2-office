import {defineAction,z,type Ctx} from "@hatch/space-sdk";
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
export const worldActions={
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
