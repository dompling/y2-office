import {fixtureTransport} from "./fixture-transport.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
const site=path.join(import.meta.dirname,process.env.AUDIT_OUT??"out","site");
const evidence=path.join(site,"../evidence");
const product=fs.readFileSync(path.join(evidence,"product-sha.txt"),"utf8").trim();assert.equal(product,process.env.PRODUCT_SHA);
const mobile=process.env.DEVICE==="mobile";
const type=mobile?"mobile":"desktop";
const transport=await fixtureTransport(site),url=transport.url;
const launch={headless:true,args:transport.args};
if(process.env.CHROMIUM_EXECUTABLE)launch.executablePath=process.env.CHROMIUM_EXECUTABLE;
const results=[],errors=[];
const report=(what,value)=>{results.push({what,value});console.log("PASS",what,JSON.stringify(value));};
let browser,ctx,page;
const record=()=>fs.writeFileSync(path.join(evidence,"coffee-"+type+".json"),JSON.stringify({product,type,transport:transport.kind,http:transport.records,results,errors},null,2));
const probe=()=>page.evaluate(()=>window.__y2Audit.coffeeProbe(0));
const summary=()=>page.evaluate(()=>window.__y2Audit.summary());
const tap=async(p)=>{assert.ok(p,"expected actual pickable point");if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y)};
const snapshot=async(name)=>page.screenshot({path:path.join(evidence,type+"-coffee-"+name+".png"),timeout:120000});
async function ready(){
 await page.waitForFunction(()=>{const s=window.__y2Audit?.summary();return s?.dataset.mapPlugin==="y2-office"&&s.dataset.worldReady==="true"&&s.dataset.roleModels==="7"&&s.calls>0;},{},{timeout:120000});
 const camera={position:[5.7,3.2,.8],target:[3.9,.85,-1.65],fov:50};
 await page.evaluate(camera=>window.__y2Audit.setFixedCamera(camera),camera);
 await page.waitForFunction(v=>{const s=window.__y2Audit.summary();return Math.hypot(...s.camera.position.map((x,i)=>x-v[i]))<.001;},camera.position,{timeout:30000});
}
async function nativeMachine(){
 const p=await page.evaluate(()=>window.__y2Audit.physicalCoffeePoint());
 await tap(p);
 await page.waitForFunction(()=>{const s=window.__y2Audit.summary();return s.dataset.navigationState==="arrived"&&JSON.parse(s.dataset.navigationArrived??"null")?.id==="coffee-machine-pickup"&&window.__y2Audit.coffeeProbe(0).until>Date.now();},{},{timeout:120000});
 return {p,probe:await probe()};
}
try{
 browser=await chromium.launch(launch);
 ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile});
 await transport.route(ctx);
 await ctx.addInitScript(()=>{const actual=Date.now.bind(Date);window.__coffeeClockOffset=0;Date.now=()=>actual()+window.__coffeeClockOffset;if(localStorage.getItem("coffee-fixture-initialized"))return;localStorage.setItem("coffee-fixture-initialized","1");localStorage.setItem("y2-office-map-plugin","y2-office");
 const spot={x:3.45,y:0,z:-.15,yaw:Math.PI,action:"stand",dest:"coffee-front",status:"idle",walking:false};
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({viewMode:"god",viewVersion:3,controlledId:0,controlledManual:true,peopleById:{0:spot},god:{x:0,y:0,z:0,yaw:.85,el:.8,dist:20,focus:"0"}}));});
 await ctx.addInitScript(()=>{window.__noticeNavObserved=[];new MutationObserver(()=>{for(const n of document.querySelectorAll('[role="status"],[role="alert"]')){const t=n.textContent?.trim();if(t&&!window.__noticeNavObserved.includes(t))window.__noticeNavObserved.push(t);}}).observe(document,{childList:true,subtree:true,characterData:true});});
 page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(url+"/?y2Perf=1");await ready();
 assert.equal((await probe()).until,0);
 assert.equal((await probe()).visible,false);
 report("before dispenser no ownership",await probe());await snapshot("before");
 // Explicit product navigation via trusted native mouse/touch and actual machine triangle.
 const first=await nativeMachine();assert.equal(first.probe.bound,"R_Hand");assert.ok(first.probe.until>Date.now());
 await page.waitForFunction(()=>{const a=window.__y2Audit.coffeeProbe(0);return a.clip==="CoffeeStanding"&&a.scale.every(v=>v>.85)&&a.visible;},{},{timeout:15000});
 report("machine arrival, standing drink, real bone cup",await probe());await snapshot("drink");
 const until=first.probe.until;
 await page.waitForFunction(()=>window.__y2Audit.coffeeProbe(0).clip==="IdleCoffeeCarry",{},{timeout:25000});
 report("idle carries actual mug after sip",await probe());await snapshot("carry-idle");
 const repeat=await nativeMachine();assert.equal(repeat.probe.until,until);report("repeat pickup cannot extend deadline",repeat.probe);
 // Show the exact same walkable floor target in the portrait inspection camera.
 // Only the read-only fixture camera changes; ground selection still uses the
 // product's own castGround and native pointer event.
 if(mobile){
 const camera={position:[6.0,4.2,2.5],target:[3.6,.15,-.3],fov:58};
 await page.evaluate(camera=>window.__y2Audit.setFixedCamera(camera),camera);
 await page.waitForFunction(v=>{const q=window.__y2Audit.summary();return Math.hypot(...q.camera.position.map((x,i)=>x-v[i]))<.001;},camera.position,{timeout:30000});
 }
 const ground=await page.evaluate(()=>window.__y2Audit.groundPoint(3.25,0,.45,.25));assert.ok(ground,"same target must be visible on actual canvas");await tap(ground);
 await page.waitForFunction(()=>window.__y2Audit.coffeeProbe(0).clip==="WalkCoffeeCarry",{},{timeout:30000});
 await page.waitForFunction(()=>window.__y2Audit.summary().dataset.navigationMarkerVisible==="true",{},{timeout:15000});report("actual destination arrow visible",await page.evaluate(()=>window.__y2Audit.destinationMarker()));
 const walking=await probe();assert.equal(walking.visible,true);assert.equal(walking.bound,"R_Hand");assert.equal(walking.until,until);
 report("walk carries animated real hand mug",walking);await snapshot("carry-walk");
 await page.waitForFunction(()=>window.__y2Audit.summary().dataset.navigationState==="arrived",{},{timeout:30000});
 const statusTexts=await page.evaluate(()=>window.__noticeNavObserved);
 assert.ok(!statusTexts.some(t=>/^(已到达|已开始互动|已领取咖啡|已有咖啡|已安全下椅|正在安全下椅)/.test(t)),JSON.stringify(statusTexts));
 report("actual native coffee and ground movement produced no routine notice",statusTexts);
 await page.reload();await ready();assert.equal((await probe()).until,until);report("reload same absolute expiry",await probe());
 // Test clock only: advance wall-time, not the product's simulation,
 // ownership state or animation. No waiting 300 real seconds needed.
 await page.evaluate(()=>{window.__coffeeClockOffset=300001;});
 await page.waitForFunction(()=>window.__y2Audit.coffeeProbe(0).visible===false&&!window.__y2Audit.coffeeProbe(0).clip?.endsWith("CoffeeCarry"),{},{timeout:20000});
 report("300s expiry removes actual rendered cup",await probe());await snapshot("expired");
 assert.deepEqual(errors,[]);
}catch(e){errors.push(String(e));console.error(e);process.exitCode=1;}
finally{record();await browser?.close();await transport.close();}
