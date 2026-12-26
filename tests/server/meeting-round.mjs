// Isolated real Bun SQLite + real Drizzle schema + real Actions handlers.
// No Muse SDK, provider, network, production database, or actual employee contact.
// Run: bun tests/server/meeting-round.mjs [--red-only]
import assert from "node:assert/strict";
import {mkdtempSync,cpSync,mkdirSync,readdirSync,symlinkSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {Database} from "bun:sqlite";
import {drizzle} from "drizzle-orm/bun-sqlite";
import {getTableConfig,SQLiteTable} from "drizzle-orm/sqlite-core";
import {is,eq} from "drizzle-orm";
const root=resolve(import.meta.dirname,"../.."),temp=mkdtempSync(join(tmpdir(),"y2-meeting-fixture-")),mods=join(temp,"node_modules");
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
  z:"muse1lffwxnmnxae0025dk8z2wqjlzzff9kpfhv9rurfuhzprf3vdd3kqewq8mj",
  m:"muse1s9jhmk3jh6mchgadluls62mt3ezwpdh6flnc2m5vggp032c87jesx850da",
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

 const spawnCount=()=>calls.filter(x=>x.type==="fixture-spawn").length;
 const taskRow=async id=>(await db.select().from(schema.tasks).where(eq(schema.tasks.id,id)))[0];
 const stamp=t=>(t.discussionStartedAt??t.createdAt).toISOString();
 const get=async id=>(await api("getOffice",owner,{})).tasks.find(t=>t.id===id);
 const create=async()=>{const x=await api("createTask",owner,{title:"仅隔离会议测试",description:"不是实际Space任务",priority:"normal",dueDate:null});return taskRow(x.id);};
 const report=(t,statuses,note)=>api("confirmMeetingCall",owner,{
  id:t.id,roundStartedAt:stamp(t),attempt:t.meetingKickCount,note,
  deliveries:[1,2,3,4].map((memberId,i)=>({memberId,status:statuses[i],reason:statuses[i]==="accepted"?"夹具接受":"夹具连接失败"})),
 });
 const opinion=(t,v,body="隔离意见")=>api("addOpinion",v,{id:t.id,roundStartedAt:stamp(t),body});
 const speeches=()=>db.select().from(schema.memberSpeeches);
 const noFake=async()=>assert.ok(!(await speeches()).some(s=>/已喊四位|四位开会/.test(s.body)),"must never state all people are called without verified delivery");
 const age=async t=>{clock=Math.max(clock,Date.now())+160000;await db.update(schema.tasks).set({meetingTriggerAt:new Date(clock-151000)}).where(eq(schema.tasks.id,t.id));};
 const reset=async()=>{await db.update(schema.members).set({status:"idle"});await db.delete(schema.taskOpinions);await db.delete(schema.memberSpeeches);await db.delete(schema.tasks);await db.delete(schema.settings);calls=[];mode="ack";clock=realNow();};
 await run("spawnTask接受仅说明老板任务启动，不确认任何实际收件",async()=>{
  await reset();const t=await create();assert.equal(t.meetingTriggerStatus,"started");assert.equal(t.meetingCallConfirmedAt,null);assert.equal(spawnCount(),1);await noFake();
 });
 await run("四位全部派发失败不能确认已喊四人，不能生成假成功气泡，仍可重试",async()=>{
  await reset();const t=await create();await report(t,["failed","failed","failed","failed"],"四位全失败");
  const after=await taskRow(t.id);console.log("OBS all-failed",JSON.stringify({status:after.meetingTriggerStatus,confirmed:!!after.meetingCallConfirmedAt,speeches:(await speeches()).map(s=>s.body)}));
  assert.equal(after.meetingCallConfirmedAt,null);assert.equal(after.meetingTriggerStatus,"failed");await noFake();
  await age(after);const wd=await api("meetingWatchdog",owner,{});assert.ok(wd.rekicked.includes(t.id));assert.equal(spawnCount(),2);
 });
 await run("三位自报派发接受+一位失败不能伪装全员收件，watchdog仍可补派失败目标",async()=>{
  await reset();const t=await create();await report(t,["accepted","accepted","accepted","failed"],"三位接受，一位失败");
  const after=await taskRow(t.id);console.log("OBS partial",JSON.stringify({status:after.meetingTriggerStatus,confirmed:!!after.meetingCallConfirmedAt,speeches:(await speeches()).map(s=>s.body)}));
  assert.equal(after.meetingCallConfirmedAt,null);await noFake();
  await age(after);const wd=await api("meetingWatchdog",owner,{});assert.ok(wd.rekicked.includes(t.id));assert.equal(spawnCount(),2);
 });
 await run("重开有旧意见时本轮未确认仍必须重试，历史意见不能阻断",async()=>{
  await reset();const t=await create();await opinion(t,peer(viewerIds.a),"第一轮真实fixture意见");
  await api("setConclusion",owner,{id:t.id,conclusion:"旧轮方案",roundStartedAt:stamp(t)});
  await api("setTaskStatus",owner,{id:t.id,status:"discussing"});const fresh=await taskRow(t.id);
  assert.ok((await db.select().from(schema.taskOpinions)).length===1,"old opinion retained");
  await age(fresh);const wd=await api("meetingWatchdog",owner,{});console.log("OBS reopen",JSON.stringify({oldRound:stamp(t),newRound:stamp(fresh),rekicked:wd.rekicked,oldCount:(await db.select().from(schema.taskOpinions)).length,spawnCount:spawnCount()}));
  assert.ok(wd.rekicked.includes(t.id));assert.equal(spawnCount(),3);
 });
 await run("旧讨论轮次的延迟意见不得加入本轮",async()=>{
  await reset();const t=await create();
  await api("setConclusion",owner,{id:t.id,conclusion:"旧轮方案",roundStartedAt:stamp(t)});
  await api("setTaskStatus",owner,{id:t.id,status:"discussing"});const fresh=await taskRow(t.id);assert.notEqual(stamp(t),stamp(fresh));
  await assert.rejects(()=>opinion(t,peer(viewerIds.a),"上一轮迟到"),/本轮|轮次|刷新|过期/);
  assert.equal((await db.select().from(schema.taskOpinions)).length,0);
 });
 await run("老板记录员工原话是转述，不应以员工本人记成功意见",async()=>{
  await reset();const t=await create();
  const x=await api("addOpinion",owner,{id:t.id,roundStartedAt:stamp(t),authorMemberId:1,body:"老板隔离转述"});
  const p=(await db.select().from(schema.taskOpinions))[0];
  console.log("OBS transcript",JSON.stringify({authorName:p.authorName,role:p.authorRole,body:p.body}));
  assert.notEqual(p.authorName,"多啦A");assert.match(p.body,/转述/);assert.notEqual(x.authorName,"多啦A");
 });
 await run("老板只传任意确认说明不能触发成功",async()=>{
  await reset();const t=await create();await assert.rejects(()=>api("confirmMeetingCall",owner,{id:t.id,note:"未提供结构化派发结果"}),/本轮|派发|结果|刷新/);
  assert.equal((await taskRow(t.id)).meetingCallConfirmedAt,null);await noFake();
 });
 if(!process.argv.includes("--red-only")){
  await run("自报全部接受不算真实收件；未接入角色明确不可用且不派发",async()=>{
   await reset();const t=await create();await report(t,["accepted","accepted","accepted","accepted"],"代理自报全接受");
   const r=await get(t.id);assert.equal(r.meetingCallConfirmedAt,null);assert.deepEqual(r.meetingVerifiedMemberIds,[]);
   assert.match(r.meetingCallNote,/已派发（未核验实际收件）/);assert.match(calls[0].message,/tool_search\.load_tool_namespace/);assert.match(calls[0].message,/chat_id=57bd1cd4-9d79-46f8-8d9e-260149a9b71a/);assert.equal(calls[0].options.expectsAction,"confirmMeetingCall");assert.match(r.meetingCallNote,/Gemini：不可用/);assert.match(r.meetingCallNote,/大宝：不可用/);
   assert.equal(calls[0].message.match(/^成员 \d+ /gm).length,4);await noFake();
   await age(t);assert.deepEqual((await api("meetingWatchdog",owner,{})).rekicked,[]);assert.equal(spawnCount(),1);
  });
  await run("失败补派仅针对失败目标；本次报告不可重写，旧尝试不接受",async()=>{
   await reset();const t=await create();
   const first=await report(t,["accepted","accepted","accepted","failed"],"部分");assert.equal(first.alreadyConfirmed,false);
   assert.equal((await report(t,["accepted","accepted","accepted","failed"],"另说明")).alreadyConfirmed,true);
   await assert.rejects(()=>report(t,["accepted","accepted","accepted","accepted"],"偷改"),/不可替换/);
   await age(t);await api("meetingWatchdog",owner,{});const fresh=await taskRow(t.id);
   assert.deepEqual(JSON.parse(fresh.meetingCallNote).attemptTargets,[4]);assert.equal(calls[1].message.match(/^成员 \d+ /gm).length,1);assert.match(calls[1].message,/成员 4 /);
   await assert.rejects(()=>report(t,["accepted","accepted","accepted","accepted"],"迟到旧尝试"),/本轮|本次|派发/);
   const payload={id:t.id,roundStartedAt:stamp(fresh),attempt:fresh.meetingKickCount,note:"第四位自报",deliveries:[{memberId:4,status:"accepted",reason:"非验证fixture"}]};
   await api("confirmMeetingCall",owner,payload);assert.equal((await get(t.id)).meetingCallConfirmedAt,null);await noFake();
  });
  await run("四位可信本轮身份回执才确认；意见和报到分别记录原话，未接入角色仍不可用",async()=>{
   await reset();const t=await create();await report(t,["accepted","accepted","accepted","accepted"],"自报");
   const raw="真实夹具原话：逐条检查，不改写。";
   await opinion(t,peer(viewerIds.a),raw);await api("recordSpeech",local(viewerIds.h,"edit"),{taskId:t.id,roundStartedAt:stamp(t),kind:"checkin",body:"Hana 原话"});
   await opinion(t,peer(viewerIds.z),"Ziggy 原话");
   const partial=await get(t.id);assert.deepEqual(partial.meetingVerifiedMemberIds.sort(),[1,2,3]);assert.equal(partial.meetingCallConfirmedAt,null);assert.equal(partial.opinions[0].body,raw);
   assert.equal(partial.opinions[0].source,"verified");assert.equal(partial.opinions[0].roundStartedAt,stamp(t));assert.ok(partial.opinions[0].verifiedIdentity&&partial.opinions[0].currentRound);
   await api("recordSpeech",peer(viewerIds.m),{taskId:t.id,roundStartedAt:stamp(t),kind:"reply",body:"Muse 原话"});
   const full=await get(t.id);assert.ok(full.meetingCallConfirmedAt);assert.deepEqual(full.meetingVerifiedMemberIds.sort(),[1,2,3,4]);
   const office=await api("getOffice",owner,{});assert.ok(office.speeches.some(s=>s.authorName==="Hana"&&s.source==="verified"&&s.currentRound&&s.body==="Hana 原话"&&s.taskId===t.id));
   assert.match(full.meetingCallNote,/大宝：不可用/);await noFake();
  });
  await run("普通老板本人发言与代理转述区分；没有任务上下文不产生会议回执",async()=>{
   await reset();const t=await create();
   await api("recordSpeech",owner,{body:"老板原话"});
   await api("recordSpeech",owner,{body:"代记原话",authorMemberId:2});
   const data=await api("getOffice",owner,{});
   assert.ok(data.speeches.some(s=>s.source==="owner"&&s.currentRound&&s.body==="老板原话"&&s.taskId===null));
   assert.ok(data.speeches.some(s=>s.source==="transcribed"&&s.authorName==="老板安静"&&s.body.includes("转述自 Hana")));
   assert.deepEqual((await get(t.id)).meetingVerifiedMemberIds,[]);
  });
  await run("无权限、伪造目标、未知连接、没有轮次均拒绝；老板转述不记本人",async()=>{
   await reset();const t=await create();
   await assert.rejects(()=>opinion(t,peer(viewerIds.a,"read"),"无权限"),/已验证身份/);
   await assert.rejects(()=>opinion(t,peer("unknown"),"未知"),/已验证身份/);
   await assert.rejects(()=>api("addOpinion",peer(viewerIds.a),{id:t.id,roundStartedAt:stamp(t),authorMemberId:2,body:"冒名"}),/不匹配/);
   await assert.rejects(()=>api("addOpinion",peer(viewerIds.a),{id:t.id,body:"缺轮次"}),/轮次/);
   await api("addOpinion",owner,{id:t.id,roundStartedAt:stamp(t),authorMemberId:1,body:"代记真实原文"});
   await api("recordSpeech",owner,{taskId:t.id,roundStartedAt:stamp(t),authorMemberId:2,body:"代记报到"});
   const r=await get(t.id);assert.deepEqual(r.meetingVerifiedMemberIds,[]);assert.equal(r.opinions[0].source,"transcribed");assert.equal(r.opinions[0].verifiedIdentity,false);
   assert.match(r.opinions[0].body,/转述自 多啦A/);assert.equal(r.opinions[0].authorName,"老板安静");
   const s=(await api("getOffice",owner,{})).speeches[0];assert.equal(s.source,"transcribed");assert.equal(s.authorName,"老板安静");assert.match(s.body,/转述自 Hana/);
  });
  await run("缺目标、重复、未知、空错误原因和非老板报告均拒绝",async()=>{
   await reset();const t=await create();const args={id:t.id,roundStartedAt:stamp(t),attempt:t.meetingKickCount,note:"隔离报告"};
   const d=(memberId,status="accepted",reason="fixture")=>({memberId,status,reason});
   for(const list of [[d(1)],[d(1),d(1),d(3),d(4)],[d(1),d(2),d(3),d(6)],[d(1),d(2),d(3),d(4,"failed","")]])await assert.rejects(()=>api("confirmMeetingCall",owner,{...args,deliveries:list}),/逐一覆盖/);
   await assert.rejects(()=>api("confirmMeetingCall",peer(viewerIds.a),{...args,deliveries:[d(1),d(2),d(3),d(4)]}),/归老板/);
   assert.equal((await taskRow(t.id)).meetingCallConfirmedAt,null);
  });
  await run("旧意见/旧发言/历史确认保留但未核验；重开清除本轮确认和真实回执",async()=>{
   await reset();const t=await create();
   await db.insert(schema.taskOpinions).values({taskId:t.id,authorName:"Hana",authorRole:"legacy",body:"旧无来源记录"});
   await db.insert(schema.memberSpeeches).values({authorName:"Hana",authorRole:"legacy",kind:"reply",body:"旧无来源发言"});
   await db.update(schema.tasks).set({meetingCallConfirmedAt:new Date(),meetingCallNote:"旧自报已发四人"}).where(eq(schema.tasks.id,t.id));
   assert.equal((await get(t.id)).meetingCallConfirmedAt,null);
   assert.equal((await get(t.id)).opinions[0].source,"legacy");
   await opinion(t,peer(viewerIds.a),"第一轮");
   await api("recordSpeech",peer(viewerIds.h),{taskId:t.id,roundStartedAt:stamp(t),kind:"checkin",body:"第一轮报到"});
   await api("setConclusion",owner,{id:t.id,roundStartedAt:stamp(t),conclusion:"第一轮结论"});
   await api("setTaskStatus",owner,{id:t.id,status:"discussing"});const fresh=await taskRow(t.id);const r=await get(t.id);
   assert.deepEqual(r.meetingVerifiedMemberIds,[]);assert.ok(r.opinions.every(o=>!o.currentRound));assert.equal(r.opinions.length,2);
   const speechesNow=(await api("getOffice",owner,{})).speeches;assert.ok(speechesNow.every(s=>!s.currentRound));assert.equal(speechesNow.length,2);
   await assert.rejects(()=>api("recordSpeech",peer(viewerIds.h),{taskId:t.id,roundStartedAt:stamp(t),body:"迟到旧轮"}),/轮次/);
   await assert.rejects(()=>api("setConclusion",owner,{id:t.id,roundStartedAt:stamp(t),conclusion:"迟到旧结论"}),/轮次/);
   await opinion(fresh,peer(viewerIds.a),"本轮新意见");assert.equal((await get(t.id)).opinions.filter(o=>o.currentRound).length,1);
   await api("setConclusion",owner,{id:t.id,roundStartedAt:stamp(fresh),conclusion:"根据本轮新意见"});await api("bossClaimTask",owner,{id:t.id});await api("submitReport",owner,{id:t.id,report:"隔离测试业务完整链"});
   const done=await get(t.id);assert.equal(done.status,"done");assert.equal(done.report,"隔离测试业务完整链");
  });
  await run("已在讨论按放回操作确立新轮并重新启动；旧令牌无效",async()=>{
   await reset();const t=await create();await opinion(t,peer(viewerIds.a));await api("setTaskStatus",owner,{id:t.id,status:"discussing"});
   const fresh=await taskRow(t.id);assert.notEqual(stamp(t),stamp(fresh));assert.notEqual(t.meetingToken,fresh.meetingToken);assert.equal(spawnCount(),2);
   await assert.rejects(()=>api("confirmMeetingCall",undefined,{id:t.id,roundStartedAt:stamp(fresh),attempt:1,note:"旧令牌",meetingToken:t.meetingToken,deliveries:[1,2,3,4].map(memberId=>({memberId,status:"accepted",reason:"fixture"}))}),/归老板/);
  });
  await run("真实运行时权限拒绝或代理启动抛错明示失败，无假成功；只有离线成员不外发",async()=>{
   await reset();mode="deny";const t=await create();assert.equal(t.meetingTriggerStatus,"failed");assert.match(t.meetingTriggerError,/permission denied/);assert.equal(t.meetingCallConfirmedAt,null);
   await reset();mode="throw";const u=await create();assert.equal(u.meetingTriggerStatus,"failed");assert.match(u.meetingTriggerError,/disconnected/);await noFake();
   await reset();await db.update(schema.members).set({status:"offline"});const v=await create();assert.equal(spawnCount(),0);assert.equal(v.meetingTriggerStatus,"failed");assert.match(v.meetingTriggerError,/没有已配置/);
  });
  await run("并发看门狗仅原子认领一次本轮尝试",async()=>{
   await reset();const t=await create();await age(t);await Promise.all([api("meetingWatchdog",owner,{}),api("meetingWatchdog",owner,{})]);
   assert.equal(spawnCount(),2);assert.equal((await taskRow(t.id)).meetingKickCount,2);
  });
  await run("旧轮慢启动回调不能覆盖重开新轮状态",async()=>{
   await reset();mode="hold";held=null;const delayed=create();
   for(let i=0;i<100&&!held;i++)await new Promise(r=>setTimeout(r,1));assert.ok(held);
   const [old]=await db.select().from(schema.tasks);const release=held;mode="ack";
   await api("setTaskStatus",owner,{id:old.id,status:"discussing"});
   const fresh=await taskRow(old.id);assert.notEqual(stamp(old),stamp(fresh));
   release({ok:false,error:"旧轮延迟失败"});await delayed;
   const after=await taskRow(old.id);assert.equal(stamp(after),stamp(fresh));assert.equal(after.meetingToken,fresh.meetingToken);assert.equal(after.meetingTriggerStatus,"started");assert.equal(after.meetingTriggerError,"");
  });
  await run("会议超时只催结论，不重复派发",async()=>{
   await reset();const t=await create();await report(t,["accepted","accepted","accepted","accepted"],"自报");
   clock=new Date(stamp(t)).getTime()+800000;await db.update(schema.tasks).set({meetingTriggerAt:new Date(clock-151000)}).where(eq(schema.tasks.id,t.id));
   await api("meetingWatchdog",owner,{});assert.equal(spawnCount(),2);assert.match(calls[1].message,/只催结论，不重复/);assert.equal(calls[1].message.match(/^成员 \d+ /gm),null);
  });
  await run("自动重试封顶；已完成任务历史意见不跨轮次",async()=>{
   await reset();const t=await create();await age(t);await api("meetingWatchdog",owner,{});await age(t);await api("meetingWatchdog",owner,{});await age(t);await api("meetingWatchdog",owner,{});
   assert.equal(spawnCount(),3);assert.equal((await taskRow(t.id)).meetingTriggerStatus,"failed");
  });
 }
 Date.now=realNow;dbFile.close();
}finally{rmSync(temp,{recursive:true,force:true});}
console.log("RESULT",passes,"passed",failures,"failed");
process.exitCode=failures?1:0;
