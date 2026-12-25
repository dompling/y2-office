// Optional, isolated browser acceptance. No production SDK, DB or AI calls.
// BUN_FIXTURE_OUTPUT must contain the real split App bundle compiled by the
// isolated build fixture; PLAYWRIGHT_MODULE names an installed optional module.
// Run separately per DEVICE=desktop|mobile|narrow|landscape.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
const output=path.resolve(process.env.BUN_FIXTURE_OUTPUT||"");
const site=path.join(output,"client");
const report=path.resolve(process.env.EVIDENCE_OUT||"./notice-theme-evidence");
fs.mkdirSync(report,{recursive:true});
const office=JSON.parse(fs.readFileSync(path.join(output,"fixture-office.json"),"utf8"));
const entry=fs.readdirSync(site).find(name=>name.endsWith(".js")&&fs.readFileSync(path.join(site,name),"utf8").includes("missing generated space root element"));
const boot=fs.readdirSync(site).find(name=>name.endsWith(".js")&&fs.readFileSync(path.join(site,name),"utf8").includes("y2-startup")&&fs.readFileSync(path.join(site,name),"utf8").includes("import("));
assert.ok(boot||entry,"actual bundled application entry");
const device=process.env.DEVICE||"desktop";
const viewport={desktop:{width:1366,height:768},mobile:{width:390,height:844},narrow:{width:320,height:568},landscape:{width:844,height:390}}[device];
assert.ok(viewport);
const mobile=device!=="desktop";
const origin="https://y2-notice-theme-fixture.test";
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,colorScheme:"dark",reducedMotion:"reduce"});
let releaseScene;const pendingScene=new Promise(resolve=>releaseScene=resolve);
let sceneHeld=true,replyIndex=0;
const responses=["小","中等通知示例".repeat(10),"超长中文".repeat(140),"x".repeat(550),"https://example.invalid/"+"z".repeat(550),"中文\r\n🙂".repeat(110)];
const calls=[],errors=[],checks=[];
const doc='<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture-tailwind.css"><body><div data-generated-space-root></div><script type="module" src="/'+(boot||entry)+'"></script></body></html>';
await ctx.route("**/*",async route=>{
 const u=new URL(route.request().url());
 if(u.origin!==origin)return route.abort();
 if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:doc});
 if(u.pathname==="/fixture-rpc"){
  const c=route.request().postDataJSON();calls.push(c.action);
  let data;
  if(c.action==="getOffice")data=office;
  else if(c.action==="getAutonomyState")data={settings:{enabled:false,intervalMinutes:10,nextAt:0,busy:false},command:null,recentSpeech:[]};
  else if(c.action==="getAutonomyCalendar")data={activities:[],limited:false};
  else if(c.action==="getPortalSpaces")data={spaces:[]};
  else if(c.action==="recordSpeech"){data={authorName:responses[replyIndex++%responses.length]};}
  else return route.fulfill({status:400,body:"Unexpected fixture mutation "+c.action});
  return route.fulfill({contentType:"application/json",body:JSON.stringify(data)});
 }
 if(sceneHeld&&/OfficeScene-.*\.js$/.test(u.pathname)){await pendingScene;if(process.env.LAYOUT_ONLY==="1")return route.abort();}
 const file=path.resolve(site,"."+u.pathname);
 if(!file.startsWith(site+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
 const mime={".js":"text/javascript",".css":"text/css",".jpg":"image/jpeg",".webp":"image/webp",".png":"image/png",".gz":"application/octet-stream"};
 return route.fulfill({path:file,contentType:mime[path.extname(file)]||"application/octet-stream"});
});
if(process.env.GESTURE_ONLY==="1")await ctx.addInitScript(()=>{if(localStorage.getItem("gesture-seed"))return;localStorage.setItem("gesture-seed","1");localStorage.setItem("y2-office-map-plugin","y2-office");localStorage.setItem("y2-office-camera-position-lock-v1","off");localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,peopleById:{0:{x:3.45,y:0,z:-.15,yaw:Math.PI,action:"stand",status:"idle",walking:false}}}));});
const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));
const click=l=>mobile?l.tap():l.click();
const card=page.locator("[data-office-toast]");
const sample=()=>card.evaluate(e=>{const r=e.getBoundingClientRect(),t=e.querySelector("[data-toast-text]"),close=e.querySelector("[aria-label='关闭通知']").getBoundingClientRect();return {w:r.width,h:r.height,x:r.x,y:r.y,right:r.right,bottom:r.bottom,inner:innerWidth,innerH:innerHeight,bodyWidth:document.documentElement.scrollWidth,text:t.textContent,scrollHeight:t.scrollHeight,clientHeight:t.clientHeight,close:{x:close.x,y:close.y,right:close.right,bottom:close.bottom,w:close.width,h:close.height},id:e.dataset.noticeId}});
function contained(m){assert.ok(m.x>=-1&&m.y>=-1&&m.right<=m.inner+1&&m.bottom<=m.innerH+1,JSON.stringify(m));assert.ok(m.bodyWidth<=m.inner+1);assert.ok(m.close.w>=43&&m.close.h>=43&&m.close.bottom<=m.innerH+1);}
const closeDrawer=()=>click(page.getByRole("button",{name:"关闭",exact:true}));
try{
 await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
 // The actual App startup fallback remains available while the real dynamic
 // OfficeScene request is held. Only network timing is controlled.
 await page.getByRole("button",{name:"团队",exact:true}).waitFor({timeout:30000});
 assert.equal(await page.locator("html").getAttribute("data-office-theme"),"dark");
 if(process.env.GESTURE_ONLY==="1"){
  assert.ok(mobile);await click(page.getByRole("button",{name:"团队",exact:true}));
  const input=page.locator("#speech-recorder-0");await input.waitFor();
  replyIndex=2;await input.fill("合成输入");await click(page.getByRole("button",{name:"上气泡"}));
  await card.waitFor();await click(page.getByRole("button",{name:"查看通知全文"}));
  await closeDrawer();sceneHeld=false;releaseScene();
  const canvas=page.locator('canvas[data-world-playable="true"]');await canvas.waitFor({timeout:120000});
  const ctl=page.getByRole("button",{name:"关闭通知"}),beforeId=(await sample()).id;
  const cdp=await ctx.newCDPSession(page);
  const touch=async(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  const control=await ctl.boundingBox();assert.ok(control);
  const close={x:control.x+22,y:control.y+22,id:2};
  const view=await page.evaluate(()=>{const c=document.querySelector('canvas[data-world-playable="true"]');for(let y=innerHeight*.48;y<innerHeight*.8;y+=15)for(let x=innerWidth*.3;x<innerWidth*.7;x+=15)if(document.elementFromPoint(x,y)===c)return {x,y,id:1};return null;});assert.ok(view);
  const state=()=>canvas.evaluate(e=>({pose:e.dataset.manualCameraPose,nav:e.dataset.navigationTarget,revision:e.dataset.cameraYaw}));
  const p0=await state();
  await touch("touchStart",[close]);await touch("touchStart",[close,view]);
  await touch("touchMove",[close,{...view,x:view.x+45,y:view.y+12}]);await touch("touchEnd",[]);
  await page.waitForTimeout(300);const p1=await state();assert.equal(p1.nav,p0.nav);assert.equal(p1.pose,p0.pose);assert.equal((await sample()).id,beforeId);
  await touch("touchStart",[view]);await page.waitForFunction(()=>!!document.querySelector('[data-scene-touch-active="true"]'));
  const hit=await card.locator("[data-toast-text]").evaluate(e=>{const b=e.getBoundingClientRect(),c=document.querySelector('canvas[data-world-playable="true"]');for(let y=b.top+8;y<b.bottom-8;y+=8)for(let x=b.left+8;x<b.right-8;x+=8)if(document.elementFromPoint(x,y)===c)return {pointer:getComputedStyle(e).pointerEvents,tag:"CANVAS",x,y,id:2};return {pointer:getComputedStyle(e).pointerEvents,tag:"NONE"};});
  assert.equal(hit.pointer,"none");assert.equal(hit.tag,"CANVAS");
  const second={x:hit.x,y:hit.y,id:2};await touch("touchStart",[view,second]);const dx=view.x-second.x,dy=view.y-second.y;
  for(let i=1;i<=4;i++){const scale=.08*i;await touch("touchMove",[{...view,x:view.x+dx*scale,y:view.y+dy*scale},{...second,x:second.x-dx*scale,y:second.y-dy*scale}]);await page.waitForTimeout(40);}
  await touch("touchEnd",[]);
  await page.waitForTimeout(350);const p2=await state();assert.equal(p2.nav,p0.nav);assert.equal((await sample()).id,beforeId);
  assert.ok(JSON.parse(p2.pose).zoomDistance<JSON.parse(p0.pose).zoomDistance-.05,"actual two canvas contacts must produce the pinch zoom");
  await page.screenshot({path:path.join(report,device+"-toast-gesture.png")});await click(ctl);await card.waitFor({state:"hidden"});await cdp.detach();
  checks.push({device,gesture:{p0,p1,p2,hit},closed:true});
 }else{
 for(const title of ["任务板","会议桌","公告栏","咖啡角","唱片机","休息区","传送门","团队"]){
  await click(page.getByRole("button",{name:title,exact:true}));
  await page.getByRole("button",{name:"关闭",exact:true}).waitFor();
  const dialog=page.locator('[role="dialog"]').first();
  if(await dialog.count())await page.screenshot({path:path.join(report,device+"-dark-"+title+".png")});
  await closeDrawer();
 }
 await click(page.getByRole("button",{name:"团队",exact:true}));
 const input=page.locator("#speech-recorder-0");
 await input.waitFor();
 const record=async()=>{await input.fill("合成输入");await click(page.getByRole("button",{name:"上气泡"}));await input.waitFor();};
 await record();await card.waitFor();let short=await sample();contained(short);await page.screenshot({path:path.join(report,device+"-short-toast.png")});
 await click(page.getByRole("button",{name:"关闭通知"}));
 await record();await card.waitFor();let medium=await sample();contained(medium);assert.ok(medium.w>short.w);await page.screenshot({path:path.join(report,device+"-medium-toast.png")});
 await click(page.getByRole("button",{name:"关闭通知"}));
 for(let i=0;i<4;i++){await record();await page.waitForFunction(n=>document.querySelector("#speech-recorder-0")?.value==="",i);}
 // Queued messages must be observed, not injected directly into React state.
 const ids=[];
 for(const expected of responses.slice(2)){
  await card.waitFor();const m=await sample();contained(m);assert.ok(m.text.includes(expected.replaceAll("\r\n","\n"))||m.text.includes(expected));ids.push(m.id);
  await click(page.getByRole("button",{name:"查看通知全文"}));
  const expanded=await sample();contained(expanded);assert.ok(expanded.scrollHeight>=expanded.clientHeight);
  if(device==="mobile"&&ids.length===1){
    await page.setViewportSize({width:844,height:390});const rotated=await sample();contained(rotated);assert.equal(rotated.id,m.id);
    await page.setViewportSize(viewport);
  }
  await page.screenshot({path:path.join(report,device+"-notice-"+ids.length+".png")});
  await click(page.getByRole("button",{name:"关闭通知"}));
 }
 assert.equal(new Set(ids).size,4);await closeDrawer();
 if(process.env.LAYOUT_ONLY==="1"){
  await click(page.getByRole("button",{name:"AI 自由发挥与活动日历"}));await page.getByRole("button",{name:"关闭",exact:true}).waitFor();
  await page.screenshot({path:path.join(report,device+"-dark-autonomy.png")});await closeDrawer();
  await page.emulateMedia({colorScheme:"light"});await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="light");
  for(const title of ["任务板","会议桌","公告栏","咖啡角","唱片机","休息区","传送门","团队"]){
    await click(page.getByRole("button",{name:title,exact:true}));await page.getByRole("button",{name:"关闭",exact:true}).waitFor();
    await page.screenshot({path:path.join(report,device+"-light-"+title+".png")});await closeDrawer();
  }
  await click(page.getByRole("button",{name:"AI 自由发挥与活动日历"}));await page.getByRole("button",{name:"关闭",exact:true}).waitFor();await page.screenshot({path:path.join(report,device+"-light-autonomy.png")});await closeDrawer();
  checks.push({device,short,medium,ids,theme:"actual system light/dark all startup drawer screens; true full-App fixture; 3D deferred"});
 }else{
 sceneHeld=false;releaseScene();
 await page.locator('canvas[data-world-playable="true"]').waitFor({timeout:120000});
 const canvas=page.locator('canvas[data-world-playable="true"]');
 const initial=await canvas.elementHandle();
 await click(page.getByRole("button",{name:"场景设置",exact:true}));
 await click(page.getByRole("button",{name:"主题 浅色",exact:true}));
 await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="light");
 assert.equal(await page.evaluate(()=>localStorage.getItem("y2-office-theme")),"light");
 assert.ok(await initial.evaluate(e=>e.isConnected),"theme must not recreate active canvas");
 await page.screenshot({path:path.join(report,device+"-light.png")});
 await page.emulateMedia({colorScheme:"dark"});
 assert.equal(await page.locator("html").getAttribute("data-office-theme"),"light");
 await click(page.getByRole("button",{name:"主题 深色",exact:true}));
 await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="dark");
 await page.screenshot({path:path.join(report,device+"-dark.png")});
 await click(page.getByRole("button",{name:"主题 跟随系统",exact:true}));
 await page.emulateMedia({colorScheme:"light"});await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="light");
 await page.emulateMedia({colorScheme:"dark"});await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="dark");
 assert.equal(await page.evaluate(()=>localStorage.getItem("y2-office-theme")),"system");
 await click(page.getByRole("button",{name:"主题 浅色",exact:true}));
 await page.reload({waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>document.documentElement.dataset.officeTheme==="light");
 checks.push({device,short,medium,ids,theme:"system/light/dark + same canvas + reload"});
 }
 }
 assert.deepEqual(errors,[]);
}finally{
 sceneHeld=false;releaseScene();fs.writeFileSync(path.join(report,device+"-report.json"),JSON.stringify({device,calls,errors,checks},null,2));await browser.close();
}
