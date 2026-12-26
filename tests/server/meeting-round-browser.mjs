// Actual product App from the isolated public Bun artifact; real local SQLite/Actions RPC.
// Deliberately withhold the OfficeScene chunk to isolate task-card DOM from GPU.
// No actual Muse SDK, Space data, employee/provider contact, or WebGL acceptance.
import assert from "node:assert/strict";
import { mkdtempSync, cpSync, mkdirSync, readdirSync, symlinkSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { is } from "drizzle-orm";
import { chromium } from "playwright";
const root=resolve(import.meta.dirname,"../.."),build=resolve(process.env.MEETING_PUBLIC_OUT??""),out=resolve(process.env.MEETING_EVIDENCE??"");
assert.ok(process.env.MEETING_PUBLIC_OUT&&process.env.MEETING_EVIDENCE,"explicit artifact/evidence directories required");
const buildIdentity=JSON.parse(readFileSync(join(build,"build-identity.json"),"utf8")),site=join(build,"client");
assert.ok(existsSync(join(site,"main.js")));
mkdirSync(out,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),"y2-meeting-dom-")),mods=join(temp,"node_modules");
let browser,server;
try{
 cpSync(join(root,"server","src"),join(temp,"server","src"),{recursive:true});
 mkdirSync(mods);
 for(const dep of readdirSync(join(root,"node_modules")))if(dep!=="@hatch"&&!dep.startsWith("."))symlinkSync(join(root,"node_modules",dep),join(mods,dep));
 mkdirSync(join(mods,"@hatch","space-sdk"),{recursive:true});
 writeFileSync(join(mods,"@hatch","space-sdk","package.json"),JSON.stringify({name:"@hatch/space-sdk",type:"module",exports:{"." : "./index.ts"}}));
 writeFileSync(join(mods,"@hatch","space-sdk","index.ts"),'export {z} from "zod";export const defineAction=def=>def;');
 const schema=await import(join(temp,"server","src","schema.ts")), {Actions}=await import(join(temp,"server","src","actions.ts"));
 const dbFile=new Database(":memory:"),db=drizzle(dbFile,{schema});
 for(const t of Object.values(schema).filter(x=>is(x,SQLiteTable))){
  const conf=getTableConfig(t),quote=s=>'"'+s.replaceAll('"','""')+'"';
  dbFile.exec("CREATE TABLE "+quote(conf.name)+"("+conf.columns.map(c=>quote(c.name)+" "+c.getSQLType()+(c.primary?" PRIMARY KEY":"")+(c.notNull?" NOT NULL":"")).join(",")+")");
 }
 await db.insert(schema.settings).values({key:"initialized",value:"1"});
 // Shipped migration drizzle/0014_add_autonomy_activities.sql seeds id=1
 // and defaults. This fixture builds DDL from the schema without SQL defaults.
 await db.insert(schema.autonomySettings).values({id:1,enabled:false,intervalMinutes:10,nextAt:0,activeRun:null,activeExpiresAt:0,lastMemberId:0,revision:0});
 for(const [i,name] of ["多啦A","Hana","Ziggy","恒恒的 Muse","Gemini","大宝"].entries())await db.insert(schema.members).values({id:i+1,name,role:"隔离岗位",status:"idle",color:"#112233",sortOrder:i+1});
 const owner={isOwner:true,source:"local"},peer={isOwner:false,source:"peer",role:"use",museId:"muse1m5c7ckyxd3p6sdtwjjuk4smhats4vut54nlza5lvx983ldv9qxuqhaycva"};
 const requests=[],spawns=[],errors=[];
 const ctx=viewer=>({viewer,db:()=>db,invalidateQueries:()=>{},inference:{complete:async()=>{throw Error("隔离fixture禁止访问真实推理");}},agent:{spawnTask:async(message,options)=>{spawns.push({message,options});return{ok:true};}}});
 const api=async(action,args,viewer=owner)=>{const def=Actions[action];assert.ok(def,"missing action "+action);return def.response.parse(await def.handler(ctx(viewer),def.request.parse(args)));};
 const create=async(title)=>(await api("createTask",{title,description:"本地测试，非正式Space",priority:"normal",dueDate:null})).id;
 const get=async(id)=>(await api("getOffice",{})).tasks.find(t=>t.id===id);
 const unavailable=process.env.MEETING_CASE==="all-unavailable";
 const title="隔离会议验收",id=await create(title);
 let task=await get(id);
 await api("addOpinion",{id,roundStartedAt:task.discussionStartedAt,body:"上一轮旧意见不计入本轮"},peer);
 await api("setConclusion",{id,roundStartedAt:task.discussionStartedAt,conclusion:"上一轮旧结论"});
 await api("setTaskStatus",{id,status:"discussing"});
 task=await get(id);
 await api("confirmMeetingCall",{id,roundStartedAt:task.discussionStartedAt,attempt:task.meetingKickCount,note:"隔离代理自报",deliveries:[1,2,3,4].map(memberId=>({memberId,status:unavailable?"unavailable":memberId===4?"failed":"accepted",reason:unavailable?"缺少消息工具 meetingToken=do-not-echo":memberId===4?"隔离网络失败":"隔离自报"}))});
 if(!unavailable)await api("recordSpeech",{taskId:id,roundStartedAt:task.discussionStartedAt,body:"本轮本人已报到",kind:"checkin"},peer);
 task=await get(id);
 const round=task.discussionStartedAt;
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture-tailwind.css"><body><div data-generated-space-root></div><script type="module" src="/main.js"></script></body></html>';
 server=Bun.serve({hostname:"127.0.0.1",port:0,async fetch(req){
  const url=new URL(req.url);
  if(url.pathname==="/fixture-rpc"){
   const {action,args}=await req.json();requests.push({action,args});
   try{return Response.json(await api(action,args??{}));}catch(e){errors.push({action,error:String(e)});return Response.json({error:String(e)},{status:400});}
  }
  if(url.pathname==="/")return new Response(html,{headers:{"content-type":"text/html; charset=utf-8"}});
  const file=resolve(site,"."+decodeURIComponent(url.pathname));
  return file.startsWith(site+sep)&&existsSync(file)?new Response(Bun.file(file)):new Response("not found",{status:404});
 }});
 const url="http://127.0.0.1:"+server.port+"/";
 browser=await chromium.launch({headless:true,...(process.env.MEETING_CHROMIUM?{executablePath:process.env.MEETING_CHROMIUM}:{}),args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-webgl"]});
 const mobile=process.env.DEVICE==="mobile",label=(mobile?"mobile":"desktop")+(unavailable?"-all-unavailable":"");
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile});
 const page=await context.newPage(),jsErrors=[],external=[],checks=[];
 const check=(name,value,details={})=>{checks.push({name,ok:!!value,details});console.log(value?"PASS":"FAIL",name,JSON.stringify(details).slice(0,500));assert.ok(value,name);};
 const native=loc=>mobile?loc.tap():loc.click();
 const snap=name=>page.screenshot({path:join(out,label+"-"+name+".png"),timeout:30000});
 await context.route("**/*",async route=>{
  const u=route.request().url();
  if(u.startsWith(url)&&/\/OfficeScene-[^/]+\.js$/.test(u))return route.abort("failed");
  if(!u.startsWith(url)&&!u.startsWith("data:")&&!u.startsWith("blob:")){external.push(u);return route.abort("blockedbyclient");}
  return route.continue();
 });
 page.on("pageerror",e=>jsErrors.push(String(e)));
 try{
  await page.goto(url,{waitUntil:"domcontentloaded"});
  const buildStatus=page.getByTestId("office-build-version");
  await buildStatus.waitFor({timeout:30000});
  check("真实编译 App 版本与实际本地 server Actions 一致",await buildStatus.getAttribute("data-version-status")==="latest",{build:buildIdentity,tooltip:await buildStatus.getAttribute("title")});
  const open=page.getByRole("button",{name:/任务/});
  await page.waitForTimeout(1200);
  const visible=await page.getByRole("button").evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0).map(n=>({name:n.getAttribute("aria-label"),text:n.textContent})));
  console.log("OBS visible",JSON.stringify(visible).slice(0,1800));
  const taskButton=page.getByRole("button",{name:"任务",exact:true});
  if(await taskButton.count()&&await taskButton.first().isVisible()) await native(taskButton.first());
  else if(await page.getByRole("button",{name:/打开任务详情/}).count()===0) await native(open.first());
  const specific=page.getByRole("button",{name:"打开任务详情「"+title+"」"});
  if(await specific.count())await native(specific.first());
  else if(await page.getByRole("button",{name:"打开讨论中的任务「"+title+"」详情"}).count())await native(page.getByRole("button",{name:"打开讨论中的任务「"+title+"」详情"}).first());
  await page.getByText("派发或代理任务失败",{exact:false}).first().waitFor({timeout:20000});
  const summary=page.locator("details > summary").filter({hasText:unavailable?"本人回执 0/6":"本人回执 1/6"}).first();
  await summary.waitFor({timeout:10000});
  check("失败默认折叠且摘要保留真实人数",!(await summary.evaluate(el=>el.parentElement.open))&&!(await page.locator("body").innerText()).includes("代理自报：网络异常"),{});
  check("收起时不显示逐人详情",!(await page.locator("body").innerText()).includes("Gemini：不可用"),{});
  await snap("collapsed");
  await native(summary);
  const body=await page.locator("body").innerText();
  if(unavailable){
    check("四人工具不可用、两人未接入、零回执",body.split("代理自报：工具不可用").length===5&&body.includes("Gemini：不可用")&&body.includes("大宝：不可用")&&!body.includes("do-not-echo")&&!body.includes("本人已回执")&&!body.includes("派发接受"),{});
  }else check("部分派发失败、已验证报到、未接入角色、代理自报未核验均真实显示",body.includes("代理自报：网络异常")&&!body.includes("隔离网络失败")&&body.includes("多啦A：本人已回执")&&body.includes("代理自报派发接受（未核验实际收件）")&&body.includes("Gemini：不可用")&&body.includes("大宝：不可用")&&!body.includes("老板已喊人开会"),{});
  check("旧轮意见留历史、真实本轮无意见计数为零",body.includes("上一轮旧意见不计入本轮")&&body.includes("上一轮")&&body.includes("本轮 0 条"),{});
  await snap("partial-history");
  check("重开保留旧结论但必须标成上一轮历史，不能显示为本轮结论",body.includes("上一轮旧结论")&&body.includes("上一轮结论（历史）"),{});
  await page.getByText("上一轮结论（历史）",{exact:true}).first().scrollIntoViewIfNeeded();
  await snap("historical-conclusion");
  await native(page.getByRole("button",{name:"对任务「"+title+"」提意见"}).first());
  const text=page.getByRole("textbox",{name:"对任务「"+title+"」的讨论意见"});
  await text.waitFor();
  const transcript=page.getByRole("button",{name:/转述 Hana/});
  if(await transcript.count())await native(transcript.first());
  else throw Error("真实转述选择器缺失");
  await text.fill("老板隔离转述 Hana 原话");
  await native(page.getByRole("button",{name:"发表",exact:true}).first());
  await page.getByText(/转述自 Hana（未核验本人）：老板隔离转述 Hana 原话/).first().waitFor({timeout:15000});
  const written=requests.filter(r=>r.action==="addOpinion").at(-1);
  const after=await get(id);
  check("真实前端向实际本地 Actions 发送当前轮和明确转述目标",written?.args.roundStartedAt===round&&written.args.authorMemberId===2&&after.opinions.some(o=>o.currentRound&&o.source==="transcribed"&&o.authorName==="老板安静"&&!o.verifiedIdentity),{sent:written});
  check("转述未冒充本人意见或回执",(unavailable?after.meetingVerifiedMemberIds.length===0:after.meetingVerifiedMemberIds.length===1&&after.meetingVerifiedMemberIds[0]===1)&&after.opinions.filter(o=>o.currentRound&&o.verifiedIdentity).length===0,{verified:after.meetingVerifiedMemberIds});
  await snap("transcribed");
  const conclusion=page.getByRole("textbox",{name:"任务「"+title+"」的结论方案"});
  const directly=page.getByRole("button",{name:"给任务「"+title+"」定结论方案"}).first();
  await native(directly);await conclusion.waitFor();
  check("随时定结论入口不自动带入上一轮旧结论",await conclusion.inputValue()==="",{});
  await snap("direct-conclusion-empty");
  await native(directly);await conclusion.waitFor({state:"hidden"});
  await native(page.getByRole("button",{name:"汇总任务「"+title+"」的意见生成结论"}).first());
  await conclusion.waitFor();
  const draft=await conclusion.inputValue();
  check("新轮结论草稿仅含本轮意见，不自动复用旧轮结论",draft.includes("转述自 Hana")&&!draft.includes("上一轮旧意见")&&!draft.includes("上一轮旧结论"),{draft});
  await conclusion.fill("新轮隔离结论");
  await native(page.getByRole("button",{name:"定结论，交给老板",exact:true}).first());
  await page.getByText("新轮隔离结论",{exact:true}).first().waitFor({timeout:15000});
  // The text can match the just-submitted editor before React Query refetches.
  // Wait for actual status-dependent control, not merely text visibility.
  await page.getByRole("button",{name:"老板安静认领开发任务「"+title+"」"}).first().waitFor({timeout:15000});
  const setIndex=requests.findLastIndex(r=>r.action==="setConclusion");
  assert.ok(requests.slice(setIndex+1).some(r=>r.action==="getOffice"),"actual office query readback required");
  const end=await get(id);
  check("真实前端结论带轮次，实际数据库任务状态变为已出结论",requests.filter(r=>r.action==="setConclusion").at(-1)?.args.roundStartedAt===round&&end.status==="concluded"&&end.conclusion==="新轮隔离结论"&&end.conclusionAt!==null,{});
  check("提交B后本轮仅有B结论，A不再被标为当前",await page.getByText("上一轮结论（历史）",{exact:true}).count()===0&&end.opinions.some(o=>!o.currentRound&&o.body==="上一轮旧意见不计入本轮"),{});
  await snap("conclusion");
  check("无真实外部通信/JS异常/RPC错误（3D模块有意隔离）",external.length===0&&jsErrors.length===0&&errors.length===0,{external,jsErrors,errors,spawns:spawns.length});
 }finally{
  writeFileSync(join(out,label+"-checks.json"),JSON.stringify({buildIdentity,round,checks,requests,errors,external,jsErrors},null,2));
  await context.close();
 }
 dbFile.close();
}finally{await browser?.close();server?.stop(true);rmSync(temp,{recursive:true,force:true});}
