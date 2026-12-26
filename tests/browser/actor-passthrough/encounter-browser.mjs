// Real browser UI + real OfficeScene. DOM mode isolates WebGL creation and
// actor entry only; WORLD mode uses actual native actor picking and rendering.
// Transport responses are explicit fixtures, never actual employee replies.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {fixtureTransport} from "./fixture-transport.mjs";
const base=import.meta.dirname,out=path.join(base,process.env.AUDIT_OUT??"out"),site=path.join(out,"site"),ev=path.join(out,"evidence");
const pin=fs.readFileSync(path.join(ev,"product-sha.txt"),"utf8").trim();
assert.equal(pin,process.env.PRODUCT_SHA,"exact product pin");
const mobile=process.env.DEVICE==="mobile",dom=process.env.MODE==="dom",label=(mobile?"mobile":"desktop")+"-encounter-"+(dom?"dom":"world");
const transport=await fixtureTransport(site),browser=await chromium.launch({headless:true,args:dom?["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-webgl"]:transport.args});
const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,reducedMotion:"no-preference"}),page=await ctx.newPage();
const rows=[],errors=[],requests=[],picks=[];
const check=(name,ok,data={})=>{rows.push({name,ok:!!ok,data});console.log(ok?"PASS":"FAIL",name,JSON.stringify(data).slice(0,1000));if(!ok)process.exitCode=1;};
const save=(n,x)=>fs.writeFileSync(path.join(ev,label+"-"+n+".json"),JSON.stringify(x,null,2));
const snap=n=>page.screenshot({path:path.join(ev,label+"-"+n+".png"),timeout:120000});
const native=loc=>mobile?loc.tap():loc.click();
const dialog=()=>page.getByRole("dialog",{name:"和多啦A对话",exact:true});
await transport.route(ctx);page.on("pageerror",e=>errors.push(String(e)));page.on("crash",()=>errors.push("page crash"));page.on("response",r=>{if(r.status()>=400)errors.push("HTTP "+r.status()+" "+r.url())});page.on("request",r=>requests.push(r.url()));
await ctx.addInitScript(dom=>{
 window.__Y2_ENCOUNTER_DOM_ONLY=dom;window.__Y2_ENCOUNTER_AUDIT=true;window.__encounterBubbles=[];window.__crossingEncounterCalls=[];
 window.__Y2_CROSSING=true;window.__Y2_CLEAR_STAIRS=false;window.__Y2_STAIR_IDLE_OFFICE=true;
 window.__encounterNative=[];for(const type of ["pointerdown","pointerup"])window.addEventListener(type,e=>window.__encounterNative.push({type,trusted:e.isTrusted,pointerType:e.pointerType,tag:e.target?.tagName,dialog:!!e.target?.closest?.("[role=dialog]")}),true);
 if(!dom){
  let audit;Object.defineProperty(window,"__y2Audit",{configurable:true,get:()=>audit,set(v){audit=v;v.setClockReplay([]);}});
  localStorage.setItem("y2-office-map-plugin","y2-office");
  const mk=(s)=>({x:s.x,y:0,z:s.z,yaw:s.yaw,action:"stand",status:"idle",walking:false,dest:s.dest});
  // The obsolete legacy-camera sample at z=3.2 forced the actual safety
  // gate back to God mode on 349a. Use the independently observed legal
  // 5.2m saved personal view at z=.35; no runtime camera override.
  localStorage.setItem("y2-office-camera-position-lock-v1","on");
  const x=.1,z=.35,yaw=Math.PI,elevation=.45,distance=5.2,target=[x,.93,z],position=[x-Math.sin(yaw)*Math.cos(elevation)*distance,.93+Math.sin(elevation)*distance,z-Math.cos(yaw)*Math.cos(elevation)*distance];
  localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),peopleById:{0:mk({x,z,yaw,dest:"restored-0"}),1:mk({x:.85,z:-1.35,yaw:0,dest:"restored-1"})},controlledId:0,controlledManual:true,viewMode:"boss",viewVersion:4,manualCamera:{target,position,yaw,elevation,distance,zoomDistance:distance},god:{x:0,y:0,z:0,yaw:.85,el:.8,dist:20,focus:"0"}}));
 }
 const state=window.__encounterState={mode:"waiting",events:[],slots:{},held:null};
 function result(key,slot,mode=state.mode){
  const status=mode==="verified"||mode==="unverified"?"received":mode==="cancelled"?"cancelled":"waiting";
  return {...key,memberName:slot.memberName,expiresAt:slot.expiresAt,status,
    reply:status==="received"?"【隔离夹具】逐字回复\n非真实员工消息":"",
    reason:status==="cancelled"?"夹具已取消":"",
    identityVerified:mode==="verified",receivedAt:status==="received"?Date.now():null};
 }
 window.__encounterTransport={
  start:async args=>{
   state.events.push({phase:"start",memberId:args.memberId,requestId:args.requestId,text:args.message});
   if(args.memberId===5)throw Error("Gemini 本人的真实连接尚未接通，当前不可用。（隔离夹具）");
   const slot={requestId:args.requestId,receiptId:crypto.randomUUID(),memberName:args.memberId===1?"多啦A":"Hana",expiresAt:Date.now()+120000};
   state.slots[args.requestId]=slot;
   return {...slot,reply:"",relayed:false,status:"waiting"};
  },
  receipt:async key=>{
   state.events.push({phase:"read",...key});
   const slot=state.slots[key.requestId];
   if(!slot||slot.receiptId!==key.receiptId)throw Error("fixture mismatched receipt");
   if(state.mode==="held")return new Promise(resolve=>{state.held=()=>resolve(result(key,slot,"verified"));});
   return result(key,slot);
  },
  cancel:async key=>{state.events.push({phase:"cancel",...key});return {accepted:true};},
 };
},dom);
const state=()=>page.evaluate(()=>({events:window.__encounterState.events,bubbles:window.__encounterBubbles,calls:window.__crossingEncounterCalls}));
const counts=async()=>{const s=await state();return {starts:s.events.filter(e=>e.phase==="start").length,cancels:s.events.filter(e=>e.phase==="cancel").length,bubbles:s.bubbles.length};};
const mode=x=>page.evaluate(x=>{window.__encounterState.mode=x;},x);
async function open(){
 if(dom)await native(page.getByRole("button",{name:"夹具打开多啦A",exact:true}));
 else{
  const observation=await page.evaluate(()=>({summary:window.__y2Audit.summary(),pick:window.__y2Audit.specificPick("p:1")}));
  assert.equal(JSON.parse(observation.summary.dataset.manualCameraPose).mode,"boss","actual camera must enter personal dialogue mode, not God fallback");
  assert.ok(observation.pick,"no actual native person pixel");
  const p=observation.pick;
  const a=observation.summary.roles.find(r=>r.id===0).position,b=observation.summary.roles.find(r=>r.id===1).position;
  assert.ok(Math.hypot(a[0]-b[0],a[2]-b[2])>=1.5&&Math.hypot(a[0]-b[0],a[2]-b[2])<=2,"actual near role from restored position");
  await page.evaluate(()=>window.__y2Audit.clearPointerTrace());
  if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
  picks.push(observation);save("actual-picks",picks);
 }
 await dialog().waitFor({state:"visible",timeout:25000});
 if(!dom){const trace=await page.evaluate(()=>window.__y2Audit.pointerTrace);assert.ok(trace.some(t=>t.what==="hit"&&t.id==="p:1"),"actual native picker did not hit intended actor");picks.at(-1).pointerTrace=trace;save("actual-picks",picks);}
}
async function send(text){
 await dialog().getByRole("textbox",{name:"对多啦A说的话"}).fill(text);
 await native(dialog().getByRole("button",{name:"发送对话",exact:true}));
 await dialog().getByText(/等待多啦A本人的身份回执/).waitFor({state:"visible",timeout:25000});
}
async function close(){await native(dialog().getByRole("button",{name:"结束对话",exact:true}));await dialog().waitFor({state:"hidden",timeout:25000});}
try{
 await page.goto(transport.url+"/?y2Perf=1",{waitUntil:"domcontentloaded"});
 if(dom)await page.getByRole("button",{name:"夹具打开多啦A"}).waitFor({state:"visible",timeout:30000});
 else await page.waitForFunction(()=>{const a=window.__y2Audit?.summary();return a?.dataset?.mapPlugin==="y2-office"&&a.dataset.worldReady==="true"&&a.dataset.roleModels==="7"&&a.calls>0&&a.roles.every(x=>x.loaded)},undefined,{timeout:120000});
 await open();const pre=await counts();
 check((dom?"真实DOM测试入口":"真实人物原生点击")+"只开放明确匹配对话，不自动派发",pre.starts===0&&pre.bubbles===0,pre);
 await send("隔离测试：请回本人消息");
 const waiting=await dialog().innerText();
 check("等待状态明确派发不等于送达，零假回复/零气泡",(await counts()).starts===1&&(await counts()).bubbles===0&&waiting.includes("派发不代表送达")&&!waiting.includes("逐字回复"),{waiting});
 await snap("waiting");
 await mode("verified");
 await dialog().getByText(/逐字回复/).waitFor({state:"visible",timeout:25000});
 const done=await state(),body=await dialog().innerText();
 check("仅匹配本人核验夹具回执进入真实对话和气泡回调",done.bubbles.length===1&&done.bubbles[0].personId===1&&done.bubbles[0].text==="【隔离夹具】逐字回复\n非真实员工消息"&&body.includes("已收到本人身份核验回复"),{body,events:done.bubbles});
 await snap("verified-fixture");
 await close();await mode("held");await open();await send("隔离测试：关闭后禁止晚回复");
 await page.waitForFunction(()=>!!window.__encounterState.held,undefined,{timeout:25000});
 const beforeClose=await counts();await close();
 await page.waitForFunction(n=>window.__encounterState.events.filter(e=>e.phase==="cancel").length>n,beforeClose.cancels,{timeout:25000});
 await page.evaluate(()=>{window.__encounterState.held?.();window.__encounterState.held=null;});
 await page.waitForTimeout(250);
 check("关闭真实面板向对应请求取消，实际迟到的已核验夹具响应也不冒气泡",(await counts()).bubbles===beforeClose.bubbles&&await dialog().count()===0,{beforeClose,after:await counts()});
 await mode("held");await open();await send("隔离测试：切换人物不能晚回");
 await page.waitForFunction(()=>!!window.__encounterState.held,undefined,{timeout:25000});
 const beforeSwitch=await counts();await native(page.getByRole("button",{name:"夹具切换Hana"}));
 await dialog().waitFor({state:"hidden",timeout:25000});
 await page.waitForFunction(n=>window.__encounterState.events.filter(e=>e.phase==="cancel").length>n,beforeSwitch.cancels,{timeout:25000});
 await page.evaluate(()=>{window.__encounterState.held?.();window.__encounterState.held=null;});
 await page.waitForTimeout(250);
 check("切换操作人物关闭旧对话并取消，不追加旧角色文字/气泡",(await counts()).bubbles===beforeSwitch.bubbles,{beforeSwitch,after:await counts()});
 if(dom){
  await native(page.getByRole("button",{name:"夹具打开Gemini"}));
  const g=page.getByRole("dialog",{name:"和Gemini对话",exact:true});
  await g.getByRole("textbox",{name:"对Gemini说的话"}).fill("隔离测试：未连接");
  await native(g.getByRole("button",{name:"发送对话",exact:true}));
  await g.getByText(/尚未接通，当前不可用/).waitFor({state:"visible",timeout:25000});
  check("未连接角色的真实面板显示不可用而非即时假回复",(await counts()).bubbles===beforeSwitch.bubbles&&(await g.innerText()).includes("尚未接通"),{text:await g.innerText()});
  await snap("unconnected");
  await native(g.getByRole("button",{name:"结束对话"}));
  await mode("waiting");await open();await send("隔离测试：未核验");await mode("unverified");
  await dialog().getByText(/未通过本人身份核验/).waitFor({state:"visible",timeout:25000});
  check("未核验文字不进入真实对话或气泡",!(await dialog().innerText()).includes("逐字回复")&&(await counts()).bubbles===beforeSwitch.bubbles,{text:await dialog().innerText()});
  await close();await mode("held");await open();await send("隔离测试：主人撤权");
  await page.waitForFunction(()=>!!window.__encounterState.held,undefined,{timeout:25000});
  const prior=await counts();await native(page.getByRole("button",{name:"夹具撤销主人控制"}));await dialog().waitFor({state:"hidden",timeout:25000});
  await page.waitForFunction(n=>window.__encounterState.events.filter(e=>e.phase==="cancel").length>n,prior.cancels,{timeout:25000});
  await page.evaluate(()=>{window.__encounterState.held?.();window.__encounterState.held=null;});await page.waitForTimeout(250);
  check("主人控制权限撤销时关闭并取消在途请求",(await counts()).bubbles===prior.bubbles,{prior,after:await counts()});
 }
 check("没有浏览器JS/HTTP错误",errors.length===0,{errors});
 if(dom)check("DOM专项确实无画布GPU上下文",await page.locator("canvas").count()===0,{mode:"DOM only"});
 else{const v=await page.evaluate(()=>({a:window.__y2Audit.summary(),trace:window.__y2Audit.pointerTrace,native:window.__encounterNative}));check("真实OfficeScene实际渲染且7个模型均就绪",v.a.calls>0&&v.a.roles.every(r=>r.loaded),{frame:v.a.frame,calls:v.a.calls,roleCount:v.a.roles.length});check("原生触摸/点击面板未被拾取成地面移动；实际点击目标为人物",picks.length===3&&picks.every(p=>p.pointerTrace.some(t=>t.what==="hit"&&t.id==="p:1"))&&v.trace.filter(t=>t.what==="ground").length===0&&v.native.some(e=>e.dialog&&e.trusted&&e.pointerType===(mobile?"touch":"mouse"))&&v.native.some(e=>e.tag==="CANVAS"&&e.trusted&&e.pointerType===(mobile?"touch":"mouse")),{native:v.native,trace:v.trace});await snap("real-scene");}
}catch(e){errors.push(String(e));console.error("ERROR",String(e));process.exitCode=1;try{await snap("error");}catch{}}
finally{let final;try{final=await state();}catch{}save("report",{pin,dom,mobile,rows,errors,requests,picks,final});await ctx.close();await browser.close();await transport.close();}
