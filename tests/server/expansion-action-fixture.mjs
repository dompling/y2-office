// Isolated Bun SQLite + real Drizzle settings schema and actual action
// handlers. The only synthetic piece is SDK defineAction and fixture viewer.
// No production database or RPC; stdin bridge is for browser regression.
import {mkdtempSync,cpSync,mkdirSync,readdirSync,symlinkSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {Database} from "bun:sqlite";
import {drizzle} from "drizzle-orm/bun-sqlite";
import {getTableConfig,SQLiteTable} from "drizzle-orm/sqlite-core";
import {is} from "drizzle-orm";
import {createInterface} from "node:readline";
const root=resolve(import.meta.dirname,"../..");
export async function expansionFixture(){
 const temp=mkdtempSync(join(tmpdir(),"y2-expansion-fixture-")),mods=join(temp,"node_modules");
 cpSync(join(root,"server","src"),join(temp,"server","src"),{recursive:true});mkdirSync(mods);
 for(const dep of readdirSync(join(root,"node_modules")))if(dep!=="@hatch"&&!dep.startsWith("."))symlinkSync(join(root,"node_modules",dep),join(mods,dep));
 mkdirSync(join(mods,"@hatch","space-sdk"),{recursive:true});
 writeFileSync(join(mods,"@hatch","space-sdk","package.json"),JSON.stringify({name:"@hatch/space-sdk",type:"module",exports:{".":"./index.ts"}}));
 writeFileSync(join(mods,"@hatch","space-sdk","index.ts"),'export {z} from "zod";export const defineAction=def=>def;');
 const schema=await import(join(temp,"server","src","schema.ts")), {expansionActions}=await import(join(temp,"server","src","expansionActions.ts"));
 const {cardroomActions}=await import(join(temp,"server","src","cardroomActions.ts"));
 const file=new Database(":memory:"),db=drizzle(file,{schema});
 // DDL derived from exact shipped schema. No production DB is read.
 const conf=getTableConfig(schema.settings);
 if(!is(schema.settings,SQLiteTable))throw Error("settings schema mismatch");
 const quote=s=>'"'+s.replaceAll('"','""')+'"';
 const cols=conf.columns.map(c=>quote(c.name)+" "+c.getSQLType()+(c.primary?" PRIMARY KEY":"")+(c.notNull?" NOT NULL":""));
 file.exec("CREATE TABLE "+quote(conf.name)+"("+cols.join(",")+")");
 const memberConf=getTableConfig(schema.members);
 const memberCols=memberConf.columns.map(c=>quote(c.name)+" "+c.getSQLType()+(c.primary?" PRIMARY KEY":"")+(c.notNull?" NOT NULL":""));
 file.exec("CREATE TABLE "+quote(memberConf.name)+"("+memberCols.join(",")+")");
 for(let i=1;i<=6;i++)await db.insert(schema.members).values({id:i,name:["多啦A","Hana","Ziggy","恒恒","Gemini","大宝"][i-1],role:"test",status:"idle",sortOrder:i,color:"#478580"});
 const viewers={owner:{isOwner:true,source:"local"},peer:{isOwner:false,source:"peer",role:"use"},wrongSource:{isOwner:true,source:"peer"}};
 const call=async(action,args,role="owner")=>{
  const f=expansionActions[action]??cardroomActions[action];if(!f)throw Error("fixture action not whitelisted");
  return f.response.parse(await f.handler({viewer:viewers[role],db:()=>db},f.request.parse(args)));
 };
 const tool=async(name,args={},role="owner")=>JSON.parse((await call("expansionTool",{tool:name,argumentsJson:JSON.stringify({mapId:"y2-office",...args})},role)).resultJson);
 const approve=async(kind,preview,targetRevision,role="owner")=>call("approveExpansionPreview",{kind,base:preview.base,targetRevision,digest:preview.digest},role);
 return {call,tool,approve,rows:()=>db.select().from(schema.settings),close(){file.close();rmSync(temp,{recursive:true,force:true});}};
}
if(process.argv.includes("--stdio")){
 const f=await expansionFixture();console.log(JSON.stringify({ready:true}));
 const rl=createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of rl){
  let q;try{q=JSON.parse(line);const result=await f.call(q.action,q.args,q.role);console.log(JSON.stringify({id:q.id,result}));}
  catch(e){console.log(JSON.stringify({id:q?.id,error:String(e)}));}
 }
 f.close();
}
