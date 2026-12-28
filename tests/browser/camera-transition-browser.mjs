// Full-App acceptance over actual HTTPS and real mouse/touch inputs.
// Only the unavailable Muse SDK/RPC transport is isolated by compile.mjs.
// No pose setters, synthetic camera clocks, move hooks, app.db or real AI.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {realHttpsTransport} from "./actor-passthrough/tls-transport.mjs";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
const output=path.resolve(process.env.BUN_FIXTURE_OUTPUT||"");
const site=path.join(output,"client");
const report=path.resolve(process.env.EVIDENCE_OUT||"./camera-transition-evidence");
fs.mkdirSync(report,{recursive:true});
const sha=fs.readFileSync(path.join(output,"product-sha.txt"),"utf8").trim();
assert.equal(sha,process.env.PRODUCT_SHA,"exact compiled source pin");
const identity=JSON.parse(fs.readFileSync(path.join(output,"build-identity.json"),"utf8"));
const office=JSON.parse(fs.readFileSync(path.join(output,"fixture-office.json"),"utf8"));
assert.equal(office.buildId,identity.id);assert.equal(office.buildTag,identity.tag);
const entry=fs.readdirSync(site).find(n=>n.endsWith(".js")&&fs.readFileSync(path.join(site,n),"utf8").includes("missing generated space root element"));
const boot=fs.readdirSync(site).find(n=>n.endsWith(".js")&&fs.readFileSync(path.join(site,n),"utf8").includes("y2-startup")&&fs.readFileSync(path.join(site,n),"utf8").includes("import("));
assert.ok(boot||entry);
const device=process.env.DEVICE||"desktop",mobile=device==="mobile";
const viewport=mobile?{width:390,height:844}:{width:1366,height:768};
const errors=[],checks=[],rpc=[],badHttp=[],traces={};
// Explicit route-only mode for a cloud sandbox without raw interfaces.
 // Both modes exercise the exact same compiled entry and synthetic RPC.
const routeOnly=process.env.Y2_ROUTE_ONLY==="1";
const transport=routeOnly?null:realHttpsTransport();
const doc='<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture-tailwind.css"><body><div data-generated-space-root></div><script type="module" src="/'+(boot||entry)+'"></script></body></html>';
function responseFor(url,body){
 const response=(status,contentType,body)=>({status,contentType,body});
 try{
  if(url.pathname==="/")return response(200,"text/html; charset=utf-8",doc);
  if(url.pathname==="/favicon.ico")return response(200,"image/png",Buffer.from([]));
  if(url.pathname==="/fixture-rpc"){
   const c=JSON.parse(body);rpc.push(c.action);
   const data=c.action==="getOffice"?office:c.action==="getAutonomyState"?{settings:{enabled:false,intervalMinutes:10,nextAt:0,busy:false},command:null,recentSpeech:[]}:c.action==="getAutonomyCalendar"?{activities:[],limited:false}:c.action==="getPortalSpaces"?{spaces:[]}:null;
   return data?response(200,"application/json",JSON.stringify(data)):response(400,"text/plain","Unexpected fixture mutation "+c.action);
  }
  const file=path.resolve(site,"."+decodeURIComponent(url.pathname));if(!file.startsWith(site+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return response(404,"text/plain","missing");
  return response(200,({".js":"text/javascript",".css":"text/css",".jpg":"image/jpeg",".webp":"image/webp",".png":"image/png",".gz":"application/octet-stream"})[path.extname(file)]||"application/octet-stream",fs.readFileSync(file));
 }catch(e){return response(500,"text/plain",String(e));}
}
const server=transport?.createServer(async(req,res)=>{
 const chunks=[];for await(const ch of req)chunks.push(ch);
 const {status,contentType,body}=responseFor(new URL(req.url,"https://"+req.headers.host),Buffer.concat(chunks).toString());
 res.statusCode=status;res.setHeader("content-type",contentType);res.setHeader("content-length",Buffer.byteLength(body));res.end(body);
});
if(server)await new Promise(r=>server.listen(0,transport.ip,r));
const origin=server?transport.origin(server):"https://y2-camera-transition-fixture.test";
const browser=await chromium.launch({headless:true,args:transport?.browserArgs??["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,reducedMotion:"no-preference"});
const routed=[];
if(routeOnly)await ctx.route("**/*",async route=>{
 const url=new URL(route.request().url());
 if(url.origin!==origin){routed.push({url:url.href,status:"blocked non-fixture"});return route.abort();}
 const result=responseFor(url,route.request().postData()||"");
 routed.push({url:url.href,status:result.status,mime:result.contentType});
 return route.fulfill(result);
});
await ctx.addInitScript(()=>{
 if(sessionStorage.getItem("camera-transition-seed"))return;
 sessionStorage.setItem("camera-transition-seed","1");
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-controlled-id","0");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const yaw=Math.PI,elevation=.45,distance=1.45,target=[.1,.9,3.2];
 const p={target,yaw,elevation,distance,zoomDistance:distance,position:[target[0]-Math.sin(yaw)*Math.cos(elevation)*distance,target[1]+Math.sin(elevation)*distance,target[2]-Math.cos(yaw)*Math.cos(elevation)*distance]};
 const spot=(x,y,z,heading=yaw)=>({x,y,z,yaw:heading,dest:null,action:"stand",status:"idle",walking:false});
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,
   manualCamera:p,peopleById:{0:spot(.1,0,3.2),2:spot(.1,0,1.8),5:spot(6.69,3.8,-3.95,0)}}));
 const island={...p,target:[-.1,.9,-3],position:[-.1, .9+Math.sin(elevation)*distance,-3+Math.cos(elevation)*distance]};
 localStorage.setItem("y2-office-positions-v3-qingyu-island",JSON.stringify({at:Date.now(),viewMode:"boss",viewVersion:4,controlledId:5,controlledManual:true,manualCamera:island,peopleById:{0:spot(-.1,0,-3)}}));
});
const page=await ctx.newPage();
page.on("pageerror",e=>errors.push(e.message));page.on("crash",()=>errors.push("renderer crashed"));
page.on("response",r=>{if(r.status()>=400)badHttp.push({url:r.url(),status:r.status()});});
const click=loc=>mobile?loc.tap():loc.click();
const named=(name)=>page.getByRole("button",{name,exact:true});
const canvas=()=>page.locator('canvas[data-world-playable="true"]').first();
const snap=()=>canvas().evaluate(c=>({p:JSON.parse(c.dataset.manualCameraPose),tr:c.dataset.cameraTransition?JSON.parse(c.dataset.cameraTransition):null,lock:c.dataset.cameraLocked,map:c.dataset.mapPlugin,npc:JSON.parse(c.dataset.npcMotion||"null"),reason:c.dataset.manualCameraReason,nav:c.dataset.navigationState,reads:c.dataset.cameraTransitionSample?JSON.parse(c.dataset.cameraTransitionSample):null,clock:JSON.parse(c.dataset.runtimeClock||"null")}));
const angle=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const check=(label,ok,detail={})=>{checks.push({label,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",label,JSON.stringify(detail).slice(0,1400));};
async function waitReady(map="y2-office"){
 await page.waitForFunction(map=>[...document.querySelectorAll('canvas[data-world-ready="true"]')].some(c=>c.dataset.mapPlugin===map&&c.dataset.roleModels==="7"&&Number(c.dataset.renderCalls)>0),map,{timeout:120000});
}
async function waitIdle(mode){
 await page.waitForFunction(mode=>[...document.querySelectorAll('canvas[data-world-playable="true"]')].some(c=>{
  const p=JSON.parse(c.dataset.manualCameraPose||"{}");const t=JSON.parse(c.dataset.cameraTransition||"null");return (!mode||p.mode===mode)&&(!t||t.kind==="none");
 }),mode??null,{timeout:30000});
}
async function recordStart(){
 await page.evaluate(()=>{
  window.__cameraTransitionTrace=[];window.__cameraTransitionRecord=true;
  const capture=()=>{if(!window.__cameraTransitionRecord)return;
   const c=[...document.querySelectorAll('canvas[data-world-playable="true"]')].find(c=>c.getBoundingClientRect().width>0&&getComputedStyle(c).visibility!=="hidden");
   if(c?.dataset.manualCameraPose){const p=JSON.parse(c.dataset.manualCameraPose),tr=JSON.parse(c.dataset.cameraTransition||"null"),sample=JSON.parse(c.dataset.cameraTransitionSample||"null");
    const item={t:performance.now(),p,tr,sample,reason:c.dataset.manualCameraReason,lock:c.dataset.cameraLocked};
    window.__cameraTransitionTrace.push(item);}
   requestAnimationFrame(capture);
  };capture();
 });
}
async function recordEnd(name){const values=await page.evaluate(()=>{window.__cameraTransitionRecord=false;return window.__cameraTransitionTrace;});traces[name]=values;return values;}
async function settings(){const menu=named("场景设置");if(await menu.getAttribute("aria-expanded")!=="true")await click(menu);}
async function closeSettings(){const menu=named("场景设置");if(await menu.getAttribute("aria-expanded")==="true")await click(menu);}
async function mode(name){await settings();await click(named(name));}
async function choosePerson(name){await click(page.getByRole("button",{name:/展开团队头像/}));await click(page.getByRole("button",{name:new RegExp("^切换到"+name+"并操作"+name)}));}
const maskCut=(trace)=>trace.some((t,i)=>i>0&&t.tr?.opacity===1&&distance(t.p.position,trace[i-1].p.position)>.05);

const screen=(suffix)=>page.screenshot({path:path.join(report,device+"-"+suffix+".png")});
let exit=0;
try{
 await page.goto(origin+"/?y2Perf=1",{waitUntil:"domcontentloaded"});await waitReady();
 const initial=await snap();assert.equal(initial.p.mode,"boss");assert.equal(initial.lock,"false");
 await screen("initial");
 // Force the same-room safe camera mode change on the exact same rendered
 // position; the old direct requestCamera used to jump .45→.08 in one write.
 await recordStart();await mode("低机位自由镜头");await waitIdle("fps");await closeSettings();await page.waitForTimeout(160);
 const first=await recordEnd("near-mode");
 const fps=await snap(),pitch=initial.p.elevation;
 const intermediates=first.filter(t=>t.p.elevation>Math.min(pitch,fps.p.elevation)+.025&&t.p.elevation<Math.max(pitch,fps.p.elevation)-.025);
 check("same-room low-angle switch displays real intermediate pitch poses, not an immediate jump",intermediates.length>0&&Math.abs(fps.p.elevation-.08)<1e-6&&angle(initial.p.yaw,fps.p.yaw)<1e-6&&initial.p.zoomDistance===fps.p.zoomDistance,{distinctIntermediate:new Set(intermediates.map(t=>t.p.elevation)).size,initial:initial.p,final:fps.p,samples:first.length});
 await screen("low-angle");
 if(process.env.EXPECT_BASELINE==="1"){
  assert.ok(checks.some(c=>!c.ok),"old candidate unexpectedly satisfied real regression");
  exit=1;
 }else{
  assert.ok(checks.every(c=>c.ok),"near transition regression");
  // Same safe point, same build, twenty actual explicit mode switches. Do
  // not turn these into a simulated update loop or report a CPU mean as p95.
  await recordStart();await settings();
  for(let i=0;i<10;i++){
   await click(named("自由镜头（手动控制）"));await waitIdle("boss");
   await click(named("低机位自由镜头"));await waitIdle("fps");
  }
  const sustained=await recordEnd("twenty-switches");await closeSettings();
  const completed=(await snap()).tr;
  check("20 real repeated switches complete with no stuck masks",completed?.kind==="none"&&completed?.opacity===0&&completed?.completed>=21&&completed?.failed===0,{metrics:completed,frames:sustained.length});
  // Held keyboard input belongs to same actor and survives cycling FPS→3rd.
  // Actual touch stick and pinch are covered independently below/historical.
  await page.keyboard.down("KeyW");
  try{
   await page.waitForTimeout(420);const moving=await snap();
   await recordStart();await page.keyboard.press("KeyV");await waitIdle("boss");await page.waitForFunction(v=>{const c=document.querySelector('canvas[data-world-playable="true"]');const a=JSON.parse(c?.dataset.npcMotion||"null")?.actors?.find(a=>a.id===0);return a&&Math.hypot(...a.position.map((x,i)=>x-v[i]))>.08;},moving.npc?.actors.find(a=>a.id===0)?.position??[0,0,0],{timeout:4000});
   const end=await snap(),trace=await recordEnd("moving-mode");
   const beforeActor=moving.npc?.actors.find(a=>a.id===0),afterActor=end.npc?.actors.find(a=>a.id===0);
   check("held movement continues after a camera mode transition",!!beforeActor&&!!afterActor&&distance(beforeActor.position,afterActor.position)>.08&&end.p.mode==="boss",{beforeActor,afterActor,traceLength:trace.length});
  }finally{await page.keyboard.up("KeyW");}
  await page.waitForTimeout(300);
  const freeBefore=await snap();await recordStart();await choosePerson("Hana");await waitIdle();await page.waitForTimeout(320);
  const freeAfter=await snap();const freeTrace=await recordEnd("unlocked-avatar");
  check("actual bottom avatar selection leaves an unlocked camera exactly in place",distance(freeBefore.p.position,freeAfter.p.position)<1e-6&&angle(freeBefore.p.yaw,freeAfter.p.yaw)<1e-8&&freeBefore.p.zoomDistance===freeAfter.p.zoomDistance&&freeTrace.every(t=>distance(t.p.position,freeBefore.p.position)<1e-6),{before:freeBefore.p,after:freeAfter.p});
  if(!await page.getByTestId("camera-position-lock").isVisible())await click(page.getByRole("button",{name:"场景设置",exact:true}));await click(page.getByTestId("camera-position-lock"));await waitIdle();const locked=await snap();assert.equal(locked.lock,"true");
  await recordStart();await choosePerson("Gemini");await page.waitForFunction(n=>{const c=document.querySelector('canvas[data-world-playable="true"]');const p=JSON.parse(c?.dataset.cameraTransition||"null");return p?.started>n||c?.dataset.manualCameraReason==="lock-switch-person";},locked.tr?.started??0,{timeout:15000});await waitIdle();await page.waitForTimeout(350);const after=await snap();const lockedTrace=await recordEnd("locked-avatar");
  check("locked avatar selection relocates, keeps personal yaw/pitch/FOV/requested zoom, and never exposes a large position jump",distance(locked.p.target,after.p.target)>.05&&angle(locked.p.yaw,after.p.yaw)<1e-6&&Math.abs(locked.p.elevation-after.p.elevation)<1e-7&&locked.p.fov===after.p.fov&&locked.p.zoomDistance===after.p.zoomDistance&&lockedTrace.every((t,i)=>!i||distance(t.p.position,lockedTrace[i-1].p.position)<2.4||t.tr?.opacity===1),{before:locked.p,after:after.p,coverObserved:maskCut(lockedTrace),frames:lockedTrace.length});
  await screen("locked-avatar");
  if(!await page.getByTestId("camera-position-lock").isVisible())await click(page.getByRole("button",{name:"场景设置",exact:true}));await click(page.getByTestId("camera-position-lock"));await waitIdle();const manual=await snap();
  // God is never traversed as a physical flight; the hidden cut must be
  // measured at full opacity and the old personal pose is restored on exit.
  await recordStart();await mode("全屋俯瞰（一次定位）");await waitIdle("god");await closeSettings();await page.waitForTimeout(150);
  const godTrace=await recordEnd("god-enter");const god=await snap();await screen("god");
  check("God transition swaps layer and projection behind a real full cover",maskCut(godTrace)&&god.p.mode==="god"&&god.lock==="false",{coverObserved:maskCut(godTrace),frames:godTrace.length,pose:god.p});
  await recordStart();await mode("自由镜头（手动控制）");await waitIdle("boss");await closeSettings();await page.waitForTimeout(180);
  const personalTrace=await recordEnd("god-exit"),manualAfter=await snap();
  check("God exit safely restores previous manual personal pose without resetting zoom",maskCut(personalTrace)&&distance(manual.p.position,manualAfter.p.position)<.015&&angle(manual.p.yaw,manualAfter.p.yaw)<1e-6&&manual.p.zoomDistance===manualAfter.p.zoomDistance,{before:manual.p,after:manualAfter.p,coverObserved:maskCut(personalTrace)});
  await screen("restored-personal");
  // Rapid explicit mode requests must end at the last intent, not resume a
  // prior queued transition. Wheel/pinch gestures take over from visible pose.
  await recordStart();await page.keyboard.press("KeyV");await page.keyboard.press("KeyV");await page.keyboard.press("KeyV");await waitIdle("boss");await page.waitForTimeout(300);
  const rapid=await recordEnd("rapid-mode");
  check("rapid mode cycling leaves no pending transition or stale cover",(await snap()).tr?.kind==="none"&&(await snap()).tr?.opacity===0,{frames:rapid.length,last:(await snap()).tr});
  // Actual wheel (desktop) or a two-finger pinch (mobile). Begin an explicit
  // God transition first, then immediately take over with device input.
  const gestureBefore=await snap();
  const xy=await page.evaluate(()=>{const c=document.querySelector('canvas[data-world-playable="true"]');for(let y=innerHeight*.38;y<innerHeight*.75;y+=12)for(let x=innerWidth*.35;x<innerWidth*.65;x+=12)if(document.elementFromPoint(x-22,y)===c&&document.elementFromPoint(x+22,y)===c)return {x,y};return null;});
  assert.ok(xy,"real unobstructed canvas gesture surface");
  // Submit the native events together instead of awaiting an extra pointer
  // move roundtrip (on slow CI that can finish the entire transition). A
  // capture observer proves overlap and trusted input before product handlers.
  if(!mobile)await page.mouse.move(xy.x,xy.y);
  await page.evaluate(()=>{
   window.__cameraNativeInput=[];
   const log=e=>{const c=document.querySelector('canvas[data-world-playable="true"]');
    window.__cameraNativeInput.push({type:e.type,trusted:e.isTrusted,pointer:e.pointerType,time:performance.now(),target:e.target===c,
      transition:JSON.parse(c?.dataset.cameraTransition||"null"),pose:JSON.parse(c?.dataset.manualCameraPose||"null")});};
   window.addEventListener("wheel",log,true);window.addEventListener("pointerdown",log,true);
  });
  await recordStart();
  const cdp=await ctx.newCDPSession(page);
  const key={key:"v",code:"KeyV",windowsVirtualKeyCode:86,nativeVirtualKeyCode:86};
  const keyDown=cdp.send("Input.dispatchKeyEvent",{...key,type:"rawKeyDown"});
  if(mobile){
   const points=spread=>[{x:xy.x-spread,y:xy.y,id:1},{x:xy.x+spread,y:xy.y,id:2}];
   const touchStart=cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(20)});
   await Promise.all([keyDown,touchStart]);
   await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(38)});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(54)});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }else{
   const wheel=cdp.send("Input.dispatchMouseEvent",{type:"mouseWheel",x:xy.x,y:xy.y,deltaY:-120,deltaX:0});
   await Promise.all([keyDown,wheel]);
  }
  await cdp.send("Input.dispatchKeyEvent",{...key,type:"keyUp"});await cdp.detach();
  await waitIdle();await page.waitForTimeout(250);const gestureAfter=await snap();const gestureTrace=await recordEnd("native-interrupt");
  const inputs=await page.evaluate(()=>window.__cameraNativeInput.splice(0));const overlap=inputs.some(e=>e.trusted&&e.target&&e.transition?.kind!=="none"&&e.transition);
  check("native wheel/pinch interrupts a pending view transition from displayed pose and creates no ground destination",overlap&&gestureAfter.tr?.cancelled>(gestureBefore.tr?.cancelled??0)&&gestureAfter.p.zoomDistance!==gestureBefore.p.zoomDistance&&gestureAfter.nav===gestureBefore.nav&&gestureAfter.tr?.kind==="none"&&gestureAfter.tr?.opacity===0,{before:gestureBefore.p,after:gestureAfter.p,metrics:gestureAfter.tr,frames:gestureTrace.length,inputs,overlap});
  // A transactional map change must resume the destination's saved camera,
  // then recover the source map's manual position/angle/zoom on return.
  if(gestureAfter.p.mode!=="boss"){await mode("自由镜头（手动控制）");await waitIdle("boss");await closeSettings();}
  const beforeMap=await snap();await page.waitForTimeout(1150);
  async function mapTo(name,id){
   await settings();await click(named("切换地图插件"));await click(named("切换到地图"+name));
   await waitReady(id);await page.waitForFunction(id=>{const list=[...document.querySelectorAll('canvas[data-world-ready="true"]')];return list.length===1&&list[0].dataset.mapPlugin===id;},id,{timeout:120000});await page.waitForTimeout(250);
  }
  await mapTo("晴屿度假岛","qingyu-island");const island=await snap();await screen("map-island");
  check("island loads its own saved manual camera and all seven actual models",island.map==="qingyu-island"&&distance(island.p.target,[-.1,.9,-3])<.015&&island.p.zoomDistance===1.45&&island.p.mode==="boss",{pose:island.p});
  await mapTo("Y2 事务所","y2-office");const home=await snap();await screen("map-return");
  check("map roundtrip restores the exact prior manual camera and desired zoom",home.map==="y2-office"&&distance(home.p.position,beforeMap.p.position)<.015&&angle(home.p.yaw,beforeMap.p.yaw)<1e-6&&home.p.zoomDistance===beforeMap.p.zoomDistance,{before:beforeMap.p,after:home.p});
  const allCost=Array.from(new Map(Object.values(traces).flat().filter(t=>t.sample).map(t=>[t.sample.sequence,t.sample.cpuMs])).values());
  const costs=[...allCost].sort((a,b)=>a-b),p95=costs[Math.max(0,Math.ceil(costs.length*.95)-1)];
  // Raw cost gathered per unique transition sample; actual performance gate
  // evaluated by the report alongside same-device baseline frame metrics.
  check("unique real transition CPU samples p95 ≤ 1.25ms (not mean)",costs.length>=20&&p95<=1.25,{count:costs.length,p95,max:costs.at(-1)});
  check("no runtime/HTTP errors and no real action mutations",!errors.length&&!badHttp.length&&rpc.every(x=>["getOffice","getAutonomyState","getAutonomyCalendar","getPortalSpaces"].includes(x)),{errors,badHttp,rpc:[...new Set(rpc)]});
  if(checks.some(c=>!c.ok))exit=1;
 }
}catch(e){errors.push(String(e));exit=1;console.log("FAIL",String(e));try{await screen("failure");}catch{}}
finally{
 fs.writeFileSync(path.join(report,device+"-result.json"),JSON.stringify({sha,identity,device,viewport,baseline:process.env.EXPECT_BASELINE==="1",origin,checks,errors,badHttp,traces,rpc,transport:routeOnly?"playwright HTTPS route fixture":"actual non-loopback HTTPS",requests:routeOnly?routed:transport.records},null,2));
 await ctx.close();await browser.close();if(server)await new Promise(r=>server.close(r));transport?.close();
}
process.exitCode=exit;
