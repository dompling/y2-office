import {fixtureTransport} from "./fixture-transport.mjs";
import fs from "node:fs";import path from "node:path";import {chromium} from "playwright";import assert from "node:assert/strict";
const site=process.env.AUDIT_SITE||path.join(import.meta.dirname,process.env.AUDIT_OUT||"out","site"),out=process.env.REPORT_OUT||path.join(site,"../evidence"),pin=fs.readFileSync(path.join(site,"../evidence/product-sha.txt"),"utf8").trim();fs.mkdirSync(out,{recursive:true});
assert.equal(pin,process.env.PRODUCT_SHA);const transport=await fixtureTransport(site),browser=await chromium.launch({headless:true,args:transport.args});
const device=process.env.DEVICE||"mobile",mobile=device==="mobile",errors=[],results=[];
const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,reducedMotion:process.env.NORMAL_MOTION==="1"?"no-preference":"reduce"});
await transport.route(ctx);
// Existing test fixture option feeds legitimate busy-member props so all NPCs
// retain their real assigned desks while normal animation/physics stay enabled.
if(process.env.BUSY_MEMBERS==="1")await ctx.addInitScript(()=>{window.__Y2_CLEAR_STAIRS=true;});
await ctx.addInitScript(()=>{
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({viewMode:"god",viewVersion:3,controlledId:0,controlledManual:true,peopleById:{"0":{x:.1,y:0,z:4.3,yaw:Math.PI,action:"stand",dest:"boss-entry",status:"idle",walking:false}},god:{x:0,y:0,z:0,yaw:.85,el:.8,dist:20,focus:"0"}}));
 window.__noticeNavObserved=[];new MutationObserver(()=>{for(const n of document.querySelectorAll('[role="status"],[role="alert"]')){const t=n.textContent?.trim();if(t&&!window.__noticeNavObserved.includes(t))window.__noticeNavObserved.push(t);}}).observe(document,{childList:true,subtree:true,characterData:true});
});
const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));
const tap=async pt=>{assert.ok(pt,"real visible triangle");if(mobile)await p.touchscreen.tap(pt.x,pt.y);else await p.mouse.click(pt.x,pt.y);};
const camera=async(position,target,fov)=>{await p.evaluate(c=>window.__y2Audit.setFixedCamera(c),{position,target,fov});await p.waitForFunction(v=>Math.hypot(...window.__y2Audit.summary().camera.position.map((x,i)=>x-v[i]))<.001,position,{timeout:25000});};
const query=()=>p.evaluate(()=>window.__y2Audit.summary());
const inspect=(id,bounds)=>p.evaluate(({id,bounds})=>window.__y2Audit.inspectPhysical(id,bounds),{id,bounds});
const arrived=async(state,id)=>p.waitForFunction(({state,id})=>{const s=window.__y2Audit.summary().dataset;return s.navigationState===state&&JSON.parse(s.navigationTarget||"null")?.id===id;},{state,id},{timeout:120000});
const shot=label=>p.screenshot({path:path.join(out,device+"-nav-"+label+".png"),timeout:120000});
try{
 await p.goto(transport.url+"/index.html?y2Perf=1");await p.waitForFunction(()=>{const s=window.__y2Audit?.summary();return s?.dataset.worldReady==="true"&&s.dataset.worldPlayable==="true"&&s.dataset.roleModels==="7"&&s.calls>0;},{},{timeout:120000});
 if(process.env.NAV_CASE!=="free"){
 // Actual occupied physical chair: assert guard retains visible explanation.
 await p.waitForFunction(()=>{const a=window.__y2Audit.summary().roles.find(x=>x.id===4);return a?.clip==="SitDown"&&Math.hypot(a.position[0]+4.709128632,a.position[2]-2.2178429)<.12;},{},{timeout:30000});
 await camera([-2,3.1,.9],[-4.7,.6,2.2],62);
 const occupied=await inspect("sofa-0",[-5.48,0,1.15,-4.16,1.45,2.41]);
 const before=await query();await tap(occupied?.screen);
 await p.waitForFunction(()=>document.body.innerText.includes("这个位置有人或已被预留"),{},{timeout:10000});
 const after=await query();assert.equal(after.dataset.navigationTarget,before.dataset.navigationTarget);
 results.push({occupied:occupied?.source,notice:"这个位置有人或已被预留"});await shot("occupied-refused");
 }
 if(process.env.NAV_CASE!=="occupied"){
 // Same actual physical chair geometry for unoccupied seat.
 await camera([-1.8,3.7,5.4],[-4.7,.6,3.85],54);
 const seat=await inspect("sofa-1",[-5.48,0,3.66,-4.16,1.45,4.91]);const target=seat?.screen,hit=target?await p.evaluate(({x,y})=>{const e=document.elementFromPoint(x,y);return {tag:e?.tagName,canvas:e===document.querySelector('canvas[data-world-playable="true"]'),title:e?.getAttribute("aria-label")};},target):null;
 const pre=target?await p.evaluate(({x,y})=>({pick:window.__y2Audit.seatProbe("sofa-1",x,y),toast:!!document.querySelector("[data-office-toast]"),playable:document.querySelector('canvas[data-world-playable="true"]')!==null}),target):null;
 const time=await query();results.push({seatPick:seat,domHit:hit,pre,before:time.dataset.navigationState,npcMotion:JSON.parse(time.dataset.npcMotion||"null"),mode:process.env.NORMAL_MOTION==="1"?"no-preference":"reduce",busyMembers:process.env.BUSY_MEMBERS==="1"});
 if(process.env.NORMAL_MOTION==="1"){assert.equal(await p.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches),false);assert.equal(JSON.parse(time.dataset.npcMotion).reduced,false);}assert.ok(hit?.canvas&&pre?.playable,"actual native target must be active canvas");
 assert.equal(pre.pick.ray,"act:sofa-1");assert.equal(pre.pick.station.blocked,false,"actual station reservation must be available before native input");await tap(target);
 const native=await p.evaluate(({x,y})=>({pick:window.__y2Audit.seatProbe("sofa-1",x,y),trace:window.__y2Audit.pointerTrace,statuses:window.__noticeNavObserved}),target);results.push({postNative:native});
 assert.ok(native.trace.some(e=>e.what==="down"&&e.pointerType===(mobile?"touch":"mouse")&&e.worldPlayable===true&&e.domTag==="CANVAS"));
 assert.ok(native.trace.some(e=>e.what==="hit"&&e.id==="act:sofa-1"));
 await p.waitForFunction(()=>JSON.parse(window.__y2Audit.summary().dataset.navigationTarget||"null")?.id==="sofa-1",{},{timeout:15000});
 const route=await query();results.push({requested:route.dataset.navigationTarget,state:route.dataset.navigationState});
 await p.waitForFunction(()=>["interacting","blocked"].includes(window.__y2Audit.summary().dataset.navigationState),{},{timeout:35000});
 const terminal=await query();results.push({terminal:terminal.dataset.navigationState,position:terminal.roles[0].position,statuses:await p.evaluate(()=>window.__noticeNavObserved)});assert.equal(terminal.dataset.navigationState,"interacting");
 await p.waitForFunction(()=>{const q=window.__y2Audit.loungeSupport();return q?.pose==="SitDown"&&q.clipTime>=q.duration*.95;},{},{timeout:120000});
 const support=await p.evaluate(()=>window.__y2Audit.loungeSupport());assert.ok(support.cushion!==null&&Math.abs(support.gap)<.055);
 results.push({actualSeat:support});await shot("seat-success");
 const go=await p.evaluate(()=>window.__y2Audit.groundPoint(-3.35,0,3.76,.75));await tap(go);await arrived("arrived","ground");
 const statuses=await p.evaluate(()=>window.__noticeNavObserved);assert.ok(!statuses.some(x=>/^(已到达|已开始互动|已安全下椅|正在安全下椅|坐下休息)/.test(x)));
 results.push({actualExit:(await query()).roles[0].position,statuses});await shot("exit-success");
 }
 assert.deepEqual(errors,[]);
}catch(e){results.push({error:String(e),last:await query().catch(()=>null),pointerTrace:await p.evaluate(()=>window.__y2Audit.pointerTrace).catch(()=>null),statuses:await p.evaluate(()=>window.__noticeNavObserved).catch(()=>[])});await shot("failure").catch(()=>{});throw e;}finally{await browser.close();await transport.close();fs.writeFileSync(path.join(out,device+"-nav-seat-report.json"),JSON.stringify({pin,device,errors,results},null,2));}
