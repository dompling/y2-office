// Isolated real Bun SQLite + real Drizzle schema + real Actions handlers.
// No Muse SDK, provider, network, production database, or actual employee contact.
// Run: bun tests/server/encounter-identity.mjs [--red-only]
import assert from "node:assert/strict";
import {mkdtempSync,cpSync,mkdirSync,readdirSync,symlinkSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {Database} from "bun:sqlite";
import {drizzle} from "drizzle-orm/bun-sqlite";
import {getTableConfig,SQLiteTable} from "drizzle-orm/sqlite-core";
import {is,eq} from "drizzle-orm";
const root=resolve(import.meta.dirname,"../.."),temp=mkdtempSync(join(tmpdir(),"y2-encounter-fixture-")),mods=join(temp,"node_modules");
let failures=0,passes=0;
const run=async(name,f)=>{try{await f();console.log("PASS",name);passes++;}catch(e){console.error("FAIL",name,String(e),e.stack);failures++;}};
try{
 cpSync(join(root,"server","src"),join(temp,"server","src"),{recursive:true});
 mkdirSync(mods);
 for(const dep of readdirSync(join(root,"node_modules")))if(dep!=="@hatch"&&!dep.startsWith("."))symlinkSync(join(root,"node_modules",dep),join(mods,dep));
 mkdirSync(join(mods,"@hatch","space-sdk"),{recursive:true});
 writeFileSync(join(mods,"@hatch","space-sdk","package.json"),JSON.stringify({name:"@hatch/space-sdk",type:"module",exports:{"." : "./index.ts"}}));
 writeFileSync(join(mods,"@hatch","space-sdk","index.ts"),'export {z} from "zod";export const defineAction=def=>def;');
 const schema=await import(join(temp,"server","src","schema.ts")), {Actions}=await import(join(temp,"server","src","actions.ts"));
 const dbFile=new Database(":memory:"),db=drizzle(dbFile,{schema});
 // DDL derived from the shipped Drizzle schema, not an invented prod database.
 for(const t of Object.values(schema).filter(x=>is(x,SQLiteTable))){
  const conf=getTableConfig(t);
  const quote=s=>'"'+s.replaceAll('"','""')+'"';
  const cols=conf.columns.map(c=>quote(c.name)+" "+c.getSQLType()+(c.primary?" PRIMARY KEY":"")+(c.notNull?" NOT NULL":""));
  dbFile.exec("CREATE TABLE "+quote(conf.name)+"("+cols.join(",")+")");
 }
 for(const [i,name] of ["多啦A","Hana","Ziggy","恒恒的 Muse","Gemini","大宝"].entries())
  await db.insert(schema.members).values({id:i+1,name,role:"fixture-role-"+(i+1),status:"idle",color:"#112233",sortOrder:i+1});
 const viewerIds={
  a:"muse1m5c7ckyxd3p6sdtwjjuk4smhats4vut54nlza5lvx983ldv9qxuqhaycva",
  h:"muse1swpz8hlq3xxj55xh44u6l899apr84jps39pryt0dtce8pxd23xsqtshqpr",
 };
 const owner={isOwner:true,source:"local"},peer=(museId,role="use")=>({isOwner:false,source:"peer",museId,role});
 const local=(museId,role="use")=>({isOwner:false,source:"local",onBehalfOf:{museId,role}});
 let calls=[],mode="ack",held=null,clock=Date.now();const realNow=Date.now;Date.now=()=>clock;
 const ctx=viewer=>({viewer,db:()=>db,invalidateQueries:()=>{},inference:{complete:async()=>{calls.push({type:"generic-inference"});throw Error("fixture deliberately unavailable");}},agent:{spawnTask:async(message,options)=>{
   calls.push({type:"fixture-spawn",message,options});
   if(mode==="throw")throw Error("fixture transport disconnected");
   if(mode==="deny")return{ok:false,error:"fixture permission denied"};
   if(mode==="hold")return await new Promise(resolve=>{held=resolve;});
   return{ok:true};
 }}});
 const api=async (action,viewer,args)=>{const def=Actions[action];assert.ok(def,"missing actual action "+action);const result=await def.handler(ctx(viewer),def.request.parse(args));return def.response.parse(result);};
 const start=(memberId,requestId=crypto.randomUUID(),viewer=owner)=>api("encounterChat",viewer,{memberId,requestId,message:"仅隔离测试的问题",history:[]});
 const noWrites=async()=>assert.equal((await db.select().from(schema.memberSpeeches)).length,0,"no impersonated member speech");
 const noGeneric=()=>assert.ok(!calls.some(x=>x.type==="generic-inference"),"must never use generic persona inference");
 const reset=async()=>{await db.delete(schema.settings);await db.delete(schema.memberSpeeches);calls=[];mode="ack";held=null;clock+=180000;};
 await run("未接通Gemini/大宝/安静必须明确拒绝，零泛模型、零派发、零假发言",async()=>{
  await reset();
  for(const id of [5,6,0])await assert.rejects(async()=>{const x=await start(id);if(process.argv.includes("--red-only"))console.log("BASELINE unexpected unconnected result",{memberId:id,reply:x.reply,relayed:x.relayed,inferenceCalls:calls.filter(x=>x.type==="generic-inference").length});return x;},/未连接|不可用|未接通|连接/);
  noGeneric();assert.equal(calls.length,0);await noWrites();
 });
 await run("spawnTask接受仅等待，不是送达、不是本人回复",async()=>{
  await reset();const id=crypto.randomUUID(),x=await start(1,id);
  if(process.argv.includes("--red-only"))console.log("BASELINE mapped ack result",{reply:x.reply,relayed:x.relayed,requestId:x.requestId??null,inferenceCalls:calls.filter(x=>x.type==="generic-inference").length,spawnCalls:calls.filter(x=>x.type==="fixture-spawn").length});
  assert.equal(x.requestId,id);assert.equal(x.status,"waiting");assert.equal(x.reply,"");assert.equal(x.relayed,false);
  noGeneric();assert.equal(calls.filter(x=>x.type==="fixture-spawn").length,1);await noWrites();
 });
 await run("无owner权限禁止主人请求",async()=>{
  await reset();
  for(const v of [undefined,peer(viewerIds.a),local(viewerIds.h)])await assert.rejects(()=>api("encounterChat",v,{memberId:1,requestId:crypto.randomUUID(),message:"仅隔离测试的问题"}));
  assert.equal(calls.length,0);await noWrites();
 });
 if(!process.argv.includes("--red-only")){
  const key=(member,x)=>({memberId:member,requestId:x.requestId,receiptId:x.receiptId});
  const read=(k,v=owner)=>api("getEncounterReceipt",v,k);
  const submit=(k,v,reply="真实隔离本人原话")=>api("submitEncounterReceipt",v,{...k,reply});
  const cancel=k=>api("cancelEncounterReceipt",owner,k);
  const verifyAwait=()=>new Promise(resolve=>setTimeout(resolve,1));
  const spin=async(f)=>{for(let i=0;i<100;i++){if(f())return;await verifyAwait();}throw Error("fixture condition not reached");};
  await run("旧缓存客户端缺请求ID拒绝，旧speech不能顶替本轮回执",async()=>{
   await reset();await db.insert(schema.memberSpeeches).values({authorName:"多啦A",authorRole:"fixture",kind:"reply",body:"旧记录，不是本轮"});
   await assert.rejects(()=>api("encounterChat",owner,{memberId:1,message:"旧缓存协议"}),/刷新|旧版/);
   const x=await start(1),r=await read(key(1,x));
   assert.equal(r.status,"waiting");assert.equal(r.reply,"");assert.equal(r.identityVerified,false);
   assert.equal((await db.select().from(schema.memberSpeeches)).length,1);
   noGeneric();
  });
  await run("派发失败或无权限明确失败，不能调用泛模型或写假发言",async()=>{
   for(const failure of ["deny","throw"]){
    await reset();mode=failure;const id=crypto.randomUUID();
    await assert.rejects(()=>start(1,id),/派发失败|权限/);
    const [row]=await db.select().from(schema.settings);
    const proof=JSON.parse(row.value).receiptId,r=await read({memberId:1,requestId:id,receiptId:proof});
    assert.equal(r.status,"failed");assert.equal(r.reply,"");assert.equal(r.identityVerified,false);
    assert.equal((await submit(key(1,r),peer(viewerIds.a))).accepted,false);
    noGeneric();await noWrites();
   }
  });
  await run("真实回执仅平台目标本人，错误peer、未授权role、owner、无viewer及自报身份全拒",async()=>{
   await reset();const x=await start(1),k=key(1,x);
   const prompt=calls.find(x=>x.type==="fixture-spawn").message;
   assert.ok(prompt.includes(viewerIds.a)&&prompt.includes(x.requestId)&&prompt.includes(x.receiptId)&&prompt.includes("submitEncounterReceipt"));
   for(const v of [undefined,owner,peer(viewerIds.h),peer(viewerIds.a,"read"),peer("unknown","edit"),local(viewerIds.a,"read"),{isOwner:false,source:"local",museId:viewerIds.a,role:"edit"}]){
    const denied=await api("submitEncounterReceipt",v,{...k,reply:"冒充",memberName:"多啦A",museId:viewerIds.a});
    assert.equal(denied.accepted,false);
   }
   for(const v of [undefined,peer(viewerIds.a)])await assert.rejects(()=>api("getEncounterReceipt",v,k),/仅主人/);
   assert.equal((await submit({...k,receiptId:crypto.randomUUID()},peer(viewerIds.a))).accepted,false);
   assert.equal((await submit({...k,requestId:crypto.randomUUID()},peer(viewerIds.a))).accepted,false);
   assert.equal((await submit({...k,memberId:2},peer(viewerIds.a))).accepted,false);
   const pending=await read(k);assert.equal(pending.status,"waiting");assert.equal(pending.reply,"");assert.equal(pending.identityVerified,false);
   assert.equal((await read({...k,receiptId:crypto.randomUUID()})).identityVerified,false);
   await noWrites();
  });
  await run("隔离runtime peer用真实匹配身份递交原话，owner查到逐字相同，仅一条有效回执",async()=>{
   await reset();const x=await start(1),k=key(1,x),raw="  这是本人原话。\n换行必须保留 🐱  ";
   assert.equal((await submit(k,peer(viewerIds.a),raw)).accepted,true);
   const r=await read(k);assert.equal(r.status,"received");assert.equal(r.identityVerified,true);assert.equal(r.reply,raw);
   assert.equal((await submit(k,peer(viewerIds.a),"重复改写")).accepted,false);
   assert.equal((await read(k)).reply,raw);await noWrites();noGeneric();
  });
  await run("local onBehalfOf 与 use/edit 真实SDK viewer契约一致，和peer目标隔离",async()=>{
   await reset();const x=await start(2),k=key(2,x);
   assert.equal((await submit(k,local(viewerIds.h,"edit"),"Hana独立隔离回执")).accepted,true);
   assert.equal((await read(k)).reply,"Hana独立隔离回执");await noWrites();
  });
  await run("同请求幂等；同ID改内容拒绝；两标签不同ID只一份派发",async()=>{
   await reset();const id=crypto.randomUUID(),x=await start(1,id);
   const again=await start(1,id);assert.equal(again.receiptId,x.receiptId);
   assert.equal(calls.length,1);
   await assert.rejects(()=>api("encounterChat",owner,{memberId:1,requestId:id,message:"不同内容"}),/内容|身份/);
   const race=await Promise.allSettled([start(2),start(2)]);assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
   assert.equal(calls.length,2);noGeneric();await noWrites();
  });
  await run("超时、取消、旧receipt nonce重复使用、新一轮替换均拒晚回执",async()=>{
   await reset();const id=crypto.randomUUID(),x=await start(1,id),k=key(1,x);
   assert.equal((await cancel(k)).accepted,true);
   assert.equal((await submit(k,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(k)).status,"cancelled");
   clock+=130000;const midway=await start(1),mk=key(1,midway);
   clock+=130000;assert.equal((await submit(mk,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(mk)).identityVerified,false);
   const renewed=await start(1,id),newKey=key(1,renewed);
   assert.notEqual(renewed.receiptId,x.receiptId);
   assert.equal((await submit(k,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(k)).identityVerified,false);
   assert.equal((await submit(newKey,peer(viewerIds.a),"仅新回执")).accepted,true);
   assert.equal((await read(newKey)).reply,"仅新回执");await noWrites();
  });
  await run("收到回执后主人关闭，取消和撤权后不能查询/恢复原话",async()=>{
   await reset();const x=await start(1),k=key(1,x);
   assert.equal((await submit(k,peer(viewerIds.a))).accepted,true);
   assert.equal((await cancel(k)).accepted,true);
   assert.equal((await read(k)).identityVerified,false);assert.equal((await read(k)).reply,"");
   await assert.rejects(()=>api("getEncounterReceipt",peer(viewerIds.a),k));
   await assert.rejects(()=>api("cancelEncounterReceipt",undefined,k));
  });
  await run("成员离线、改名、重复身份、删除后拒绝本人迟到回执",async()=>{
   await reset();const x=await start(1),k=key(1,x);
   await db.update(schema.members).set({status:"offline"}).where(eq(schema.members.id,1));
   assert.equal((await submit(k,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(k)).identityVerified,false);
   await assert.rejects(()=>start(1),/离线|不可用/);
   await db.update(schema.members).set({status:"idle"}).where(eq(schema.members.id,1));
   await reset();const y=await start(1),ky=key(1,y);
   await db.insert(schema.members).values({id:9,name:"多啦A",role:"重复",status:"idle",color:"#334455"});
   assert.equal((await submit(ky,peer(viewerIds.a))).accepted,false);
   await assert.rejects(()=>start(1),/不唯一/);
   await db.delete(schema.members).where(eq(schema.members.id,9));
   await reset();const z=await start(1),kz=key(1,z);
   await db.update(schema.members).set({name:"重命名"}).where(eq(schema.members.id,1));
   assert.equal((await submit(kz,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(kz)).identityVerified,false);
   await db.update(schema.members).set({name:"多啦A"}).where(eq(schema.members.id,1));
   await reset();const w=await start(1),kw=key(1,w);
   await db.delete(schema.members).where(eq(schema.members.id,1));
   assert.equal((await submit(kw,peer(viewerIds.a))).accepted,false);
   assert.equal((await read(kw)).identityVerified,false);
   await db.insert(schema.members).values({id:1,name:"多啦A",role:"fixture-role-1",status:"idle",color:"#112233",sortOrder:1});
   await noWrites();
  });
  await run("真实数据库CAS：并发两次本人回执只接受一次",async()=>{
   await reset();const x=await start(1),k=key(1,x);
   const results=await Promise.all([submit(k,peer(viewerIds.a),"第一"),submit(k,peer(viewerIds.a),"第二")]);
   assert.equal(results.filter(x=>x.accepted).length,1);
   assert.ok(["第一","第二"].includes((await read(k)).reply));await noWrites();
  });
  await run("主人在被挂起的派发中取消；迟到的accepted ack不得重开请求",async()=>{
   await reset();mode="hold";const id=crypto.randomUUID(),pending=start(1,id);
   const rejected=assert.rejects(pending,/取消|超时|失败/);
   await spin(()=>!!held);
   assert.equal((await cancel({memberId:1,requestId:id})).accepted,true);
   held({ok:true});await rejected;
   const [row]=await db.select().from(schema.settings),k=key(1,JSON.parse(row.value));
   assert.equal((await submit(k,peer(viewerIds.a))).accepted,false);assert.equal((await read(k)).status,"cancelled");
  });
  const {awaitVerifiedEncounter}=await import(join(root,"client","src","encounterClient.ts"));
  const input={memberId:1,message:"客户端与真实服务隔离联调",history:[]};
  const transport={start:args=>api("encounterChat",owner,args),receipt:k=>read(k),cancel:k=>cancel(k)};
  await run("实际客户端等待逻辑 + 实际Actions/SQLite：只在本人回执后解析原话",async()=>{
   await reset();let settled=false;const p=awaitVerifiedEncounter(input,transport,undefined,{pollMs:2,timeoutMs:500}).then(r=>{settled=true;return r;});
   await spin(()=>calls.length===1);await verifyAwait();assert.equal(settled,false);
   const [row]=await db.select().from(schema.settings),k=key(1,JSON.parse(row.value));
   const raw="真实客户端联调本人原话\n完整内容";
   assert.equal((await submit(k,peer(viewerIds.a),raw)).accepted,true);
   const result=await p;assert.equal(result.reply,raw);assert.equal(result.identityVerified,true);await noWrites();
  });
  await run("实际客户端旧缓存、错角色/错nonce、伪身份状态不会返回文字",async()=>{
   const legacy={start:async()=>({reply:"预设冒充",relayed:true,memberName:"多啦A"}),receipt:async()=>assert.fail("legacy should not poll"),cancel:async()=>({accepted:false})};
   await assert.rejects(()=>awaitVerifiedEncounter(input,legacy,undefined,{pollMs:1,timeoutMs:50}),/可信身份回执/);
   for(const bad of ["memberId","receiptId","identityVerified"]){
    const proof=crypto.randomUUID(),expiresAt=Date.now()+120000;
    const evil={start:async x=>({requestId:x.requestId,receiptId:proof,memberName:"多啦A",expiresAt,status:"waiting",reply:"",relayed:false}),
      receipt:async k=>({...k,memberName:"多啦A",expiresAt,status:"received",reply:"伪造",identityVerified:true,[bad]:bad==="memberId"?2:bad==="receiptId"?crypto.randomUUID():false}),cancel:async()=>({accepted:false})};
    await assert.rejects(()=>awaitVerifiedEncounter(input,evil,undefined,{pollMs:1,timeoutMs:100}),/拒绝|核验/);
   }
  });
  await run("实际客户端等待中关闭，挂起的派发晚返回后仍取消并拒绝晚回执",async()=>{
   await reset();mode="hold";const ac=new AbortController();
   const p=awaitVerifiedEncounter(input,transport,ac.signal,{pollMs:1,timeoutMs:500}),reject=assert.rejects(p,/取消/);
   await spin(()=>!!held);ac.abort();await reject;held({ok:true});await new Promise(resolve=>setTimeout(resolve,20));
   const [row]=await db.select().from(schema.settings),k=key(1,JSON.parse(row.value));
   assert.equal((await read(k)).status,"cancelled");assert.equal((await submit(k,peer(viewerIds.a))).accepted,false);
   await noWrites();
  });
  await run("实际客户端超时与服务拒绝均不返回文字，服务器取消状态无伪记录",async()=>{
   await reset();await assert.rejects(()=>awaitVerifiedEncounter(input,transport,undefined,{pollMs:2,timeoutMs:35}),/超时/);
   await new Promise(resolve=>setTimeout(resolve,10));
   const [row]=await db.select().from(schema.settings),k=key(1,JSON.parse(row.value));
   assert.equal((await read(k)).status,"cancelled");await noWrites();
   await reset();mode="deny";await assert.rejects(()=>awaitVerifiedEncounter(input,transport,undefined,{pollMs:1,timeoutMs:100}),/派发失败|权限/);
   await noWrites();
  });
 }
 Date.now=realNow;
 dbFile.close();
}finally{rmSync(temp,{recursive:true,force:true});}
console.log("RESULT",passes,"passed",failures,"failed");
process.exitCode=failures?1:0;
