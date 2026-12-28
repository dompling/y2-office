import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {fixtureTransport} from "./fixture-transport.mjs";
const base=import.meta.dirname,out=path.join(base,process.env.AUDIT_OUT??"out"),site=path.join(out,"site"),ev=path.join(out,"evidence");
const pin=fs.readFileSync(path.join(ev,"product-sha.txt"),"utf8").trim();
assert.equal(pin,process.env.PRODUCT_SHA,"exact product pin required");
const kind=process.env.DEVICE??"desktop",mobile=kind==="mobile",baseline=process.env.EXPECT==="baseline";
const cfg={viewport:mobile?{width:390,height:844}:{width:1366,height:768},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile};
const results=[],errors=[],external=[],requests=[],transport=await fixtureTransport(site),browser=await chromium.launch({headless:true,args:transport.args});
const check=(label,ok,data={})=>{results.push({label,ok:!!ok,data});console.log(ok?"PASS":"FAIL",label,JSON.stringify(data).slice(0,2200));if(!ok)process.exitCode=1;};
const label=kind+"-"+(baseline?"baseline":"candidate")+(process.env.REPORT_SUFFIX?"-"+process.env.REPORT_SUFFIX:""),distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const role=(r,id=0)=>r.roles.find(a=>a.id===id),summary=p=>p.evaluate(()=>window.__y2Audit.summary());
const save=(name,body)=>fs.writeFileSync(path.join(ev,label+"-"+name+".json"),JSON.stringify(body,null,2));
const snap=(p,name)=>p.screenshot({path:path.join(ev,label+"-"+name+".png"),timeout:120000});
const nativeTap=(p,t)=>mobile?p.touchscreen.tap(t.x,t.y):p.mouse.click(t.x,t.y);
const gear=async(p,open)=>{const g=p.getByRole("button",{name:"场景设置",exact:true});if((await g.getAttribute("aria-expanded")==="true")!==open)await g.click();};
async function setFloor(p,f){
 await gear(p,true);const b=p.getByRole("button",{name:"全屋俯瞰（一次定位）"});await b.click();await gear(p,false);
 await gear(p,true);const prior=(await summary(p)).frame;
 await p.getByRole("button",{name:"只看"+f+"F"}).click();await gear(p,false);
 await p.waitForFunction(({f,prior})=>{const a=window.__y2Audit.summary();return a.frame>prior&&a.dataset.godFocus===String(f-1);},{f,prior},{timeout:30000});
}
async function open(mode,spot,other=null,idleOffice=false,safePersonal=false){
 const ctx=await browser.newContext({...cfg,reducedMotion:other?"no-preference":"reduce"}),p=await ctx.newPage();
 p.on("pageerror",e=>{errors.push(String(e));console.log("PAGEERROR",String(e))});p.on("console",m=>{if(["error","warning"].includes(m.type()))console.log("CONSOLE",m.type(),m.text().slice(0,600))});p.on("response",r=>{if(r.status()>=400)console.log("HTTP",r.status(),r.url())});p.on("crash",()=>errors.push("page crashed"));p.on("request",r=>requests.push(r.url()));
 await transport.route(ctx);
 await p.addInitScript(({mode,spot,other,idleOffice,safePersonal})=>{
   // Freeze actual runtime elapsed ticks until both restored actors and the
   // original input surface exist. This does not write simulation state or
   // bypass collision; later native inputs advance the original fixed ticks.
   let audit;Object.defineProperty(window,"__y2Audit",{configurable:true,get:()=>audit,set(v){audit=v;v.setClockReplay([]);}});
   window.__crossingEncounterCalls=[];window.__Y2_CROSSING=!!other;window.__Y2_CLEAR_STAIRS=!other;window.__Y2_STAIR_IDLE_OFFICE=idleOffice;
   if(sessionStorage.getItem("crossing-seeded")==="1")return;
   sessionStorage.setItem("crossing-seeded","1");
   const mk=(s)=>({x:s.x,y:s.y??0,z:s.z,yaw:s.yaw,action:"stand",status:"idle",walking:!!s.walking,dest:s.dest});
   const peopleById={0:mk(spot)};
   if(Array.isArray(other)){for(const member of other)peopleById[member.id]=mk(member);}else if(other)peopleById[1]=mk(other);
   localStorage.setItem("y2-office-map-plugin","y2-office");
   localStorage.setItem("y2-office-joystick-visible-v1","on");
   const saved={at:Date.now(),peopleById,controlledId:0,controlledManual:true,viewMode:mode,viewVersion:4,cam:{yaw:spot.yaw,el:.34,dist:4.15,zoomDistance:4.15},god:{x:0,y:0,z:0,yaw:.85,el:.8,dist:20,focus:"0"}};
   if(safePersonal){
     // CASE=dialogue only: the old z3.2 legacy camera was rejected by
     // the actual 349a initial camera safety gate, falling to God mode.
     // Reuse the measured safe saved personal entry. Real pick/near-range
     // and failure proof remain unchanged; no runtime camera override.
     localStorage.setItem("y2-office-camera-position-lock-v1","on");
     const yaw=spot.yaw,elevation=.45,distance=5.2,target=[spot.x,(spot.y??0)+.93,spot.z];
     saved.manualCamera={target,position:[target[0]-Math.sin(yaw)*Math.cos(elevation)*distance,target[1]+Math.sin(elevation)*distance,target[2]-Math.cos(yaw)*Math.cos(elevation)*distance],yaw,elevation,distance,zoomDistance:distance};
   }
   localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify(saved));
 },{mode,spot,other,idleOffice,safePersonal});
 await p.goto(transport.url+"/?y2Perf=1",{waitUntil:"domcontentloaded"});
 try{await p.waitForFunction(()=>{const a=window.__y2Audit?.summary();return a?.dataset?.mapPlugin==="y2-office"&&a.dataset.worldReady==="true"&&a.dataset.roleModels==="7"&&a.calls>0&&a.roles.every(x=>x.loaded)&&window.__crossingEncounterHookInstalled===true;},{},{timeout:process.env.SHORT_DIAG?25000:120000});}catch(e){const diag=await p.evaluate(()=>({installed:window.__crossingEncounterHookInstalled,audit:window.__y2Audit?.summary(),canvases:[...document.querySelectorAll("canvas")].map(c=>({...c.dataset})),text:document.body.innerText.slice(0,3000)})).catch(e=>({error:String(e)}));save("ready-diagnostic",diag);console.log("READY-DIAGNOSTIC",JSON.stringify(diag).slice(0,8000));await ctx.close();throw e;}
 const s=await summary(p);assert.ok(distance(role(s).position,[spot.x,spot.y??0,spot.z])<.08,"actual saved player start not restored");
 if(Array.isArray(other)){for(const member of other)assert.ok(distance(role(s,member.id).position,[member.x,member.y??0,member.z])<.08,"actual saved overlapping NPC start not restored");}else if(other)assert.ok(distance(role(s,1).position,[other.x,other.y??0,other.z])<.08,"actual saved NPC start not restored");
 return {ctx,p};
}
async function replay(p,n,ms=100){
 await p.evaluate(({n,ms})=>{window.__y2Audit.startManualTrace();window.__y2Audit.setClockReplay(Array(n).fill(ms));},{n,ms});
 await p.waitForFunction(()=>window.__y2Audit.clockReplayResult()?.done,undefined,{timeout:120000});
 const value=await p.evaluate(()=>({trace:window.__y2Audit.stopManualTrace().trace,ticks:window.__y2Audit.clockReplayResult().trace}));
 assert.ok(value.trace.length>2&&value.ticks.length===n,"real render/fixed tick evidence missing");return value;
}
async function nativeStick(ctx,p,axis={right:0,forward:1}){
 const j=p.getByTestId("virtual-joystick"),r=await j.boundingBox();assert.ok(r&&r.width>=88,"real joystick visible");
 const cx=r.x+r.width/2,cy=r.y+r.height/2,range=Math.min(r.width,r.height)*.31;
 const dx=range*1.1*axis.right,dy=-range*1.1*axis.forward;
 const cdp=mobile?await ctx.newCDPSession(p):null;
 await p.evaluate(()=>{window.__crossingNative=[];const j=document.querySelector('[data-testid="virtual-joystick"]');for(const event of ["pointerdown","pointermove","pointerup","pointercancel"])j.addEventListener(event,e=>window.__crossingNative.push({kind:e.type,trusted:e.isTrusted,pointerType:e.pointerType}));});
 if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx,y:cy,id:17}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx+dx,y:cy+dy,id:17}]});}
 else{await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+dx,cy+dy);}
 await p.waitForFunction(()=>document.querySelector('[data-testid="virtual-joystick"]')?.dataset.active==="true",{},{timeout:15000});
 return async()=>{if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();}else await p.mouse.up();const log=await p.evaluate(()=>window.__crossingNative);assert.ok(log.some(x=>x.kind==="pointerdown"&&x.trusted)&&log.some(x=>x.kind==="pointerup"&&x.trusted),"missing trusted native joystick lifecycle");return log;};
}
function crossingMetrics(trace,before,after){
 const samples=trace.map(t=>({player:role(t),npc:role(t,1),nav:t.nav,t:t.t})).filter(v=>v.player&&v.npc);
 const first=role(before),firstNpc=role(before,1),last=role(after),lastNpc=role(after,1);
 const minDistance=Math.min(...samples.map(t=>distance(t.player.position,t.npc.position)));
 const relative=samples.map(t=>t.player.position[2]-t.npc.position[2]);
 // Position ordering must genuinely reverse while same-level roots overlap.
 // A sidestep around the actor, or jumping through a floor, is not a pass.
 const overlapSamples=samples.filter(q=>distance(q.player.position,q.npc.position)<.25&&Math.abs(q.player.position[1]-q.npc.position[1])<.04);
 const peerReact=samples.filter(q=>(q.npc.reactRemainingMs??0)>0||/Wave|Talk|React/i.test(q.npc.clip??""));
 return {minDistance,overlapSamples:overlapSamples.length,relativeMin:Math.min(...relative),relativeMax:Math.max(...relative),playerStart:first.position,playerEnd:last.position,npcStart:firstNpc.position,npcEnd:lastNpc.position,npcAdvance:lastNpc.position[2]-firstNpc.position[2],playerAdvance:first.position[2]-last.position[2],minY:Math.min(...samples.flatMap(t=>[t.player.position[1],t.npc.position[1]])),maxY:Math.max(...samples.flatMap(t=>[t.player.position[1],t.npc.position[1]])),peerReactFrames:peerReact.length,blockedFrames:samples.filter(q=>q.nav==="blocked").length,sampleCount:samples.length};
}
async function noChat(p,trace){
 const info=await p.evaluate(()=>({calls:window.__crossingEncounterCalls,dialogue:!!document.querySelector('[aria-label="结束对话"]'),hits:window.__y2Audit.hits}));
 const peer=trace.filter(t=>role(t,1)?.reactRemainingMs>0||/Wave|Talk|React/i.test(role(t,1)?.clip??""));
 return {...info,automaticReactionFrames:peer.length};
}
async function crossing(mode){
 const {ctx,p}=await open(mode==="click"?"god":"boss",{x:.1,z:3.2,yaw:Math.PI,dest:"restored-0"},{x:.1,z:-1.4,yaw:0,dest:"boss-entry",walking:true});
 try{
   if(mode==="click"){
    await setFloor(p,1);
    const prior=(await summary(p)).frame;
    const inspection={position:[3.3,7,2.8],target:[.1,0,.5],fov:60};
    await p.evaluate(camera=>window.__y2Audit.setFixedCamera(camera),inspection);
    await p.waitForFunction(({position,prior})=>{const s=window.__y2Audit.summary();return s.frame>prior&&Math.hypot(...s.camera.position.map((v,i)=>v-position[i]))<.001;},{position:inspection.position,prior},{timeout:30000});
   }
   // Both actors remain at exact restored starting points until the native
   // movement action. No direct writes to paths, target or positions.
   const before=await summary(p),input=mode==="click"?await p.evaluate(()=>window.__y2Audit.groundPoint(.1,0,-1.9,.16)):null;
   let release;
   if(mode==="click"){
    assert.ok(input?.ground,"actual walkable target pixel absent");
    await nativeTap(p,input);
    await p.waitForFunction(()=>window.__y2Audit.summary().dataset.navigationState==="walking",{},{timeout:15000});
    const actual=JSON.parse((await summary(p)).dataset.navigationTarget??"null");
    assert.ok(actual&&Math.hypot(actual.x-input.ground.x,actual.z-input.ground.z,actual.y-input.ground.floor*3.8)<=.20,"actual native target must match the verified picked ground point within .2m: "+JSON.stringify({actual,input}));
   }
   else release=await nativeStick(ctx,p);
   const evidence=await replay(p,40,100);
   const native=release?await release():null;
   // Click finishes at requested point; stick releases immediately and must
   // remain physically still on additional ticks.
   const after=await summary(p),metrics=crossingMetrics(evidence.trace,before,after),chat=await noChat(p,evidence.trace);
   save("cross-"+mode+"-trace",{pin,input,native,metrics,chat,before,after,...evidence});
   check(mode+" both movers actually approach each other same-floor",metrics.relativeMax>1&&metrics.npcAdvance>.5&&metrics.playerAdvance>.8&&metrics.minY>-.01&&metrics.maxY<.04,metrics);
   const crossed=metrics.overlapSamples>0&&metrics.relativeMin<-.5&&metrics.relativeMax>.5;
   const target=mode==="click"?JSON.parse(after.dataset.navigationTarget??"null"):null;
   const goalReached=mode!=="click"||target&&after.dataset.navigationState==="arrived"&&distance(role(after).position,[target.x,target.y,target.z])<.09;
   if(baseline){
     check(mode+" legacy peer obstruction or automatic reaction reproduced, not claimed fixed",(!crossed||!goalReached||metrics.peerReactFrames>0)&&metrics.sampleCount>2,{metrics,goalReached});
   }else{
     check(mode+" actual same-lane mutual passage; no stop and no fake teleport",crossed&&goalReached&&metrics.blockedFrames===0&&metrics.playerAdvance>3&&metrics.npcAdvance>1.25&&evidence.trace.slice(1).every((t,i)=>distance(role(t).position,role(evidence.trace[i]).position)<.75),{metrics,goalReached});
     check(mode+" no unsolicited actor reaction/dialogue or AI callback",chat.calls.length===0&&chat.dialogue===false&&chat.automaticReactionFrames===0,chat);
   }
   if(mode==="stick"){
     const stop=await replay(p,12,1000/30),end=await summary(p);
     check("native stick release stops immediately and remains Idle",stop.ticks.every(t=>distance(t.position,role(after).position)<1e-7)&&end.roles[0].clip==="Idle",{native,position:role(end).position});
   }
   await snap(p,"cross-"+mode);
 }finally{await ctx.close();}
}
async function explicitDialogue(){
 const {ctx,p}=await open("boss",{x:.1,z:.35,yaw:Math.PI,dest:"restored-0"},{x:.85,z:-1.35,yaw:0,dest:"restored-1",walking:false},false,true);
 try{
   // Actual restored legal scene and personal camera; test does not set
   // any runtime character position or force dialogue state.
   const before=await summary(p),target=await p.evaluate(()=>window.__y2Audit.specificPick("p:1"));
   assert.equal(JSON.parse(before.dataset.manualCameraPose).mode,"boss","actual personal camera required; God fallback is not a dialogue test");
   assert.ok(target,"no actual NPC pixel on canvas");
   const distanceTo=distance(role(before).position,role(before,1).position);
   assert.ok(distanceTo>=1.5&&distanceTo<=2.0,"expected actual same-floor near role");
   await nativeTap(p,target);
   const dialog=p.getByRole("dialog",{name:"和多啦A对话",exact:true});
   await dialog.waitFor({state:"visible",timeout:15000});
   const beforeSend=await p.evaluate(()=>window.__crossingEncounterCalls);
   const nativeTrace=await p.evaluate(()=>window.__y2Audit.pointerTrace);
   assert.ok(nativeTrace.some(t=>t.what==="hit"&&t.id==="p:1"),"real native actor pick must hit the intended role");
   const initialDialog=await dialog.innerText();
   check("real nearby person click opens only the explicit matching dialogue; no auto send",beforeSend.length===0&&initialDialog.includes("你走到多啦A面前了，说点什么吧。"),{target,distance:distanceTo,dialog:initialDialog,callbackCount:beforeSend.length});
   await snap(p,"dialogue-open");
   const text="离线验收：请不要发送真实消息";
   await dialog.getByRole("textbox",{name:"对多啦A说的话"}).fill(text);
   await dialog.getByRole("button",{name:"发送对话",exact:true}).click();
   await dialog.getByText(/isolated crossing fixture callback called/).waitFor({state:"visible",timeout:15000});
   const called=await p.evaluate(()=>window.__crossingEncounterCalls),after=await dialog.innerText();
   check("explicit send invokes precisely one matching callback; failure shown without fake AI reply",called.length===1&&called[0][0]===1&&called[0][1]===text&&after.includes("isolated crossing fixture callback called")&&after.includes(text)&&!after.includes("已收到本人身份核验回复")&&!after.includes("主人，我在呢"),{called,dialogue:after,nativeTrace,scope:"test-only rejecting handler; no real Muse/AI response"});
   await snap(p,"dialogue-rejected");
   await dialog.getByRole("button",{name:"结束对话",exact:true}).click();await dialog.waitFor({state:"hidden",timeout:15000});
   check("explicit dialogue closes without repeating callback",(await p.evaluate(()=>window.__crossingEncounterCalls)).length===1,{});
 }finally{await ctx.close();}
}
async function samePoint(){
 const point={x:.1,y:0,z:1.1,yaw:Math.PI,dest:"restored-free"};
 const {ctx,p}=await open("god",point,[{...point,id:1},{...point,id:2},{...point,id:3}]);
 try{
  const first=await summary(p),coords=x=>[0,1,2,3].map(id=>role(x,id).position);
  check("four ordinary standing characters restored at the same physical point",coords(first).every(v=>Math.hypot(v[0]-.1,v[1],v[2]-1.1)<.04),{positions:coords(first)});
  const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem("y2-office-positions-v3-y2-office")??"null"));
  assert.ok(saved?.peopleById,"actual product persistence missing");
  await p.reload({waitUntil:"domcontentloaded"});
  await p.waitForFunction(()=>{const a=window.__y2Audit?.summary();return a?.dataset?.worldReady==="true"&&a.dataset.roleModels==="7"&&a.roles.every(x=>x.loaded)},{},{timeout:120000});
  const restored=await summary(p),storage=[0,1,2,3].map(id=>{const q=saved.peopleById[id];return q&&[q.x,q.y,q.z]});
  check("same-point ordinary actor positions survive actual product-save and reload",storage.every(v=>v&&Math.hypot(v[0]-.1,v[1],v[2]-1.1)<.04)&&coords(restored).every(v=>Math.hypot(v[0]-.1,v[1],v[2]-1.1)<.04),{storage,restored:coords(restored)});
  save("same-point",{pin,first,storage,restored});await snap(p,"same-point");
 }finally{await ctx.close();}
}

async function walls(){
 const {ctx,p}=await open("boss",{x:.1,z:-2.75,yaw:Math.PI/2,dest:"restored-0"});
 try{
  const before=await summary(p),release=await nativeStick(ctx,p),evidence=await replay(p,30,100),native=await release(),after=await summary(p);
  const trace=evidence.trace.map(t=>role(t).position);
  // Authored island begins x=1.57. Original body radius is .20; never
  // allow crossing that solid footprint along z=-2.75 (margin 1cm).
  check("real native movement still blocked by solid cafe island",role(after).position[0]>.8&&role(after).position[0]<=1.381&&trace.every(pos=>pos[0]<=1.381&&Math.abs(pos[2]+2.75)<.12&&Math.abs(pos[1])<.035),{before:role(before),after:role(after),native,maxX:Math.max(...trace.map(p=>p[0])),samples:trace.length});
  save("wall-trace",{pin,before,after,native,...evidence});await snap(p,"wall-contact");
 }finally{await ctx.close();}
}
async function stair(){
 const {ctx,p}=await open("god",{x:6.69,z:5.33,yaw:Math.PI,dest:"stair-bottom"},{x:6.69,y:3.8,z:-3.95,yaw:0,dest:"stair-bottom",walking:true});
 try{
  for(const f of [2,1]){
   await setFloor(p,f);const goal=f===2?[6.69,3.8,-3.95,.65]:[6.69,0,5.28,.7];
   const target=await p.evaluate(v=>window.__y2Audit.groundPoint(...v),goal);assert.ok(target,"physical floor landing pixel unavailable");
   await p.evaluate(()=>window.__y2Audit.clearNav());await nativeTap(p,target);const evidence=await replay(p,90,100);
   const s=await summary(p),trace=await p.evaluate(()=>window.__y2Audit.navTrace),ramp=trace.filter(q=>q.p?.[2]>-3.05&&q.p?.[2]<4.54&&q.p?.[1]>.01&&q.p?.[1]<3.79);
   const maxMove=trace.slice(1).reduce((m,row,i)=>Math.max(m,distance(row.p,trace[i].p)),0);
   // Existing historical thresholds preserved exactly.
   check("actual native stair "+(f===2?"ascent":"descent")+" unchanged tread safety",s.dataset.navigationState==="arrived"&&(f===2?s.roles[0].position[1]>3.75:Math.abs(s.roles[0].position[1])<.05)&&ramp.length>=3&&ramp.every(q=>q.p[0]>=6.339&&q.p[0]<=7.041&&Math.abs(q.p[1]/.19-Math.round(q.p[1]/.19))<.002)&&maxMove<.75,{target,after:s.roles[0],rampSamples:ramp.length,maxMove});
   if(f===2){
    const samples=evidence.trace.map(t=>({a:role(t),b:role(t,1)})).filter(q=>q.a&&q.b);
    const lane=samples.filter(q=>q.a.position[1]>.01&&q.a.position[1]<3.79&&q.b.position[1]>.01&&q.b.position[1]<3.79);
    const gaps=lane.map(q=>Math.hypot(...q.a.position.map((v,i)=>v-q.b.position[i])));
    const peerTreads=samples.filter(q=>q.b.position[2]>-3.05&&q.b.position[2]<4.54&&q.b.position[1]>.01&&q.b.position[1]<3.79);
    const minGap=Math.min(...gaps),order=samples.map(q=>q.a.position[2]-q.b.position[2]);
    check("two actual opposite agents cross the same single-file staircase without bypassing treads",lane.length>=3&&minGap<.27&&Math.min(...order)<-.6&&Math.max(...order)>.6&&peerTreads.length>=3&&peerTreads.every(q=>q.b.position[0]>=6.339&&q.b.position[0]<=7.041&&Math.abs(q.b.position[1]/.19-Math.round(q.b.position[1]/.19))<.002)&&role(s,1).position[1]<.05,{laneSamples:lane.length,minGap,relativeMin:Math.min(...order),relativeMax:Math.max(...order),npcTreadSamples:peerTreads.length,npcEnd:role(s,1).position});
   }
   save("stair-"+f,{pin,target,after:s,trace,...evidence});await snap(p,"stair-"+f);
  }
 }finally{await ctx.close();}
}
// Real reversal on the authored staircase, not a fresh ascent/descent
// from the landings. Keep an original native input active while changing
// direction. Never write actor yaw/position/path from the observer.
async function stairReverse(){
 const initial={x:6.69,y:1.9,z:4.55-9.5*.3805,yaw:Math.PI,dest:"restored-0"};
 const {ctx,p}=await open("boss",initial,null,true);
 let cdp=null,cx=0,cy=0,range=0,keyboardKey=null;
 try{
  await p.evaluate(()=>{window.__stairNative=[];for(const type of ["pointerdown","pointermove","pointerup","keydown","keyup"])document.addEventListener(type,e=>{if(e.isTrusted)window.__stairNative.push({type,code:e.code??null,pointerType:e.pointerType??null,clientY:e.clientY??null});},true);});
  if(mobile){
   const stick=p.getByTestId("virtual-joystick"),box=await stick.boundingBox();
   assert.ok(box&&box.width>=88,"real visible mobile joystick");
   cx=box.x+box.width/2;cy=box.y+box.height/2;range=Math.min(box.width,box.height)*.31*1.1;
   cdp=await ctx.newCDPSession(p);
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx,y:cy,id:31}]});
  }
  async function direction(forward){
   if(cdp)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx,y:cy-range*forward,id:31}]});
   else{
    if(keyboardKey)await p.keyboard.up(keyboardKey);
    keyboardKey=forward>0?"w":"s";await p.keyboard.down(keyboardKey);
   }
  }
  // The normal fixture has a real pending meeting (attentionCount=1).
  // Keyboard release is allowed to show Wave during that meeting.
  // Here test a genuinely idle office, and let the real 4.2s welcome
  // gesture expire before asserting Idle after keyboard release.
  await p.waitForTimeout(4300);
  const unlocked=process.env.STAIR_UNLOCKED==="1";
  if(unlocked){
   await p.getByRole("button",{name:"解锁视角（人物位置跟随中）",exact:true}).click();
   await p.waitForFunction(()=>window.__y2Audit.summary().dataset.cameraLocked==="false",{},{timeout:15000});
  }
  const before=await summary(p),phases=[];
  const bossStatus=JSON.parse(before.dataset.npcMotion??"{}").actors?.find(a=>a.id===0)?.status;
  assert.equal(bossStatus,"idle","Idle release assertion requires a real idle-office fixture");
  assert.ok(Math.abs(role(before).position[1]-1.9)<.001&&Math.abs(role(before).position[2]-initial.z)<.03,"must start on the actual middle tread");
  const priorPose=await p.evaluate(()=>JSON.parse(window.__y2Audit.summary().dataset.manualCameraPose??"null"));
  for(const [name,forward,n] of [["up",1,18],["reverse-down",-1,16],["reverse-up",1,12]]){
   const start=role(await summary(p)).position;
   await direction(forward);
   const evidence=await replay(p,n,1000/30);
   const finish=role(await summary(p)).position;
   let prev=start,bad=0,visualBad=0,moving=0,maxMove=0;
   const points=evidence.ticks.map(t=>{
    const dz=t.position[2]-prev[2],d=Math.hypot(t.position[0]-prev[0],dz);
    maxMove=Math.max(maxMove,d);
    const along=Math.abs(dz)>.005;
    if(along){
     moving++;
     if(Math.cos(t.heading)*Math.sign(dz)<.95)bad++;
     if(!t.visual||Math.cos(t.visual.heading)*Math.sign(dz)<.95)visualBad++;
    }
    prev=t.position;return {position:t.position,heading:t.heading,visualHeading:t.visual?.heading,dz,along,clip:t.clip??null};
   });
   const result={name,start,finish,progress:(finish[2]-start[2])*(-forward),moving,bad,visualBad,maxMove,points};
   phases.push(result);
   check(name+" native accepted direction progress and 20-tread collision",result.progress>.65&&moving>=6&&maxMove<.15&&points.every(q=>q.position[0]>=6.339&&q.position[0]<=7.041&&q.position[2]>-3.06&&q.position[2]<4.55&&Math.abs(q.position[1]/.19-Math.round(q.position[1]/.19))<.002),{...result,points:undefined});
   // Same strict expectation against old and new source: old source is
   // intentionally allowed to fail. Any accepted longitudinal step must
   // look forward on the tread, including the first reversed step.
   check(name+" physical and visible heading follow longitudinal movement (not backwards sliding)",moving>=6&&bad===0&&visualBad===0,{...result,points:undefined});
   await snap(p,"stair-"+name);
  }
  if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();cdp=null;}
  else{await p.keyboard.up(keyboardKey);keyboardKey=null;}
  const stopped=role(await summary(p)).position,release=await replay(p,12,1000/30),end=await summary(p),native=await p.evaluate(()=>window.__stairNative);
  const afterPose=JSON.parse(end.dataset.manualCameraPose??"null");
  check("trusted continuous reversal and release leaves Idle, no extra slide",native.some(x=>x.type===(mobile?"pointerdown":"keydown"))&&native.some(x=>x.type===(mobile?"pointerup":"keyup"))&&release.ticks.every(t=>Math.hypot(...t.position.map((v,i)=>v-stopped[i]))<1e-7)&&end.roles[0].clip==="Idle",{native,stopped,end:role(end)});
  check("stair reversal never forcibly rotates camera or resets requested zoom",!!priorPose&&!!afterPose&&Math.abs(Math.sin(priorPose.yaw-afterPose.yaw))<1e-7&&Math.abs(Math.cos(priorPose.yaw-afterPose.yaw)-1)<1e-7&&Math.abs(priorPose.elevation-afterPose.elevation)<1e-7&&Math.abs(priorPose.zoomDistance-afterPose.zoomDistance)<1e-7,{priorPose,afterPose});
  if(unlocked)check("unlocked manual camera world transform is frozen through stair reverse",before.dataset.cameraLocked==="false"&&end.dataset.cameraLocked==="false"&&Math.hypot(...before.camera.position.map((v,i)=>v-end.camera.position[i]))<1e-6&&Math.hypot(...before.camera.q.map((v,i)=>v-end.camera.q[i]))<1e-6&&before.camera.fov===end.camera.fov,{before:before.camera,after:end.camera});
  save("stair-reverse-trace",{pin,initial,before,phases,release,end,native,priorPose,afterPose,unlocked});
 }finally{
  if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]}).catch(()=>{});await cdp.detach().catch(()=>{});}
  if(keyboardKey)await p.keyboard.up(keyboardKey).catch(()=>{});
  await ctx.close();
 }
}

// On ordinary unblocked ground retain gradual turns rather than reusing
// the staircase axis snap. Real keyboard or joystick, same camera frame.
async function flatReverse(){
 const {ctx,p}=await open("boss",{x:.1,y:0,z:3.2,yaw:Math.PI,dest:"restored-0"},null,true);
 try{
  await p.waitForTimeout(4300);
  const before=await summary(p),phases=[];
  for(const [name,forward] of [["forward",1],["reverse",-1]]){
   const start=role(await summary(p)),release=mobile?await nativeStick(ctx,p,{right:0,forward}):null,key=forward>0?"w":"s";
   if(!mobile)await p.keyboard.down(key);
   const evidence=await replay(p,21,1000/30);
   if(release)await release();else await p.keyboard.up(key);
   const end=role(await summary(p)),progress=(end.position[2]-start.position[2])*(-forward);
   let previous=start.heading,maxAngleStep=0;
   for(const sample of evidence.ticks){maxAngleStep=Math.max(maxAngleStep,Math.abs(Math.atan2(Math.sin(sample.heading-previous),Math.cos(sample.heading-previous))));previous=sample.heading;}
   check(name+" real flat motion remains smooth with actual destination and forward heading",progress>.9&&Math.cos(end.heading)*(-forward)>.95&&maxAngleStep<.95&&evidence.ticks.every(t=>Math.abs(t.position[0]-.1)<.07&&Math.abs(t.position[1])<.035),{start,end,progress,maxAngleStep});
   phases.push({name,start,end,progress,maxAngleStep,...evidence});await snap(p,"flat-"+name);
  }
  save("flat-reverse-trace",{pin,before,phases});
 }finally{await ctx.close();}
}

try{
 for(const [name,run] of [["click",()=>crossing("click")],["stick",()=>crossing("stick")],["same-point",samePoint],["solid-wall",walls],["stairs",stair],["stairs-reverse",stairReverse],["flat-reverse",flatReverse],["dialogue",explicitDialogue]])if(!process.env.CASE||process.env.CASE===name){try{await run()}catch(e){errors.push(name+": "+String(e));check(name+" completed",false,{error:String(e),stack:e.stack});}}
 // The actual fixture callback is instrumented and the context has no Muse
 // SDK. Never treat this as a production connection test.
 for(const u of requests)if(!u.startsWith(transport.url+"/")&&!u.startsWith("data:")&&!u.startsWith("blob:"))external.push(u);
 check("no browser page errors or nonfixture requests",errors.length===0&&external.length===0,{errors,external});
}finally{save("results",{pin,kind,baseline,transport:transport.kind,results,errors,external});await browser.close();await transport.close();console.log("RESULT",JSON.stringify({pin,kind,baseline,passed:results.filter(r=>r.ok).length,total:results.length,errors}));}
