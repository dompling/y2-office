import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";
import {sceneHud} from "./scene-hud-controls.mjs";

const out=path.resolve(process.argv[2]),form=process.argv[3]??"phone",phone=form==="phone";
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const entrySmoke=process.env.CARDROOM_ENTRY_SMOKE==="1";
const prefix=entrySmoke?"cardroom-entry-smoke-":"cardroom-";
const checks=[],images=[],errors=[],outside=[],rpcLog=[];
const proof={started:new Date().toISOString(),viewport,form,entrySmoke,checks,images,errors,outside,rpcLog};
const child=spawn(process.env.BUN_EXECUTABLE??"bun",["tests/server/expansion-action-fixture.mjs","--stdio"],{cwd:path.resolve(import.meta.dirname,"../.."),stdio:["pipe","pipe","pipe"]});
let n=0,live=false;const pending=new Map();
createInterface({input:child.stdout}).on("line",text=>{
 try{const d=JSON.parse(text);if(d.ready){live=true;return;}const p=pending.get(d.id);if(!p)return;pending.delete(d.id);if(d.error)p.reject(Error(d.error));else p.resolve(d.result);}catch(e){errors.push(String(e));}
});
child.stderr.on("data",b=>errors.push("Bun fixture: "+String(b)));
const rpc=(action,args,role="owner")=>new Promise((resolve,reject)=>{const id=++n;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,action,args,role})+"\n");});
for(let i=0;i<100&&!live;i++)await new Promise(r=>setTimeout(r,100));assert.ok(live);
const tool=async(tool,args={})=>JSON.parse((await rpc("expansionTool",{tool,argumentsJson:JSON.stringify({mapId:"y2-office",...args})})).resultJson);
const browser=await chromium.launch({headless:true,args:[...packagedChromium.args,"--enable-unsafe-swiftshader"],executablePath:process.env.CHROMIUM_EXECUTABLE??await packagedChromium.executablePath()});
const context=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:1});
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".gz":"application/octet-stream",".glb":"application/octet-stream",".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp"};
let documentRequests=0;
await context.route("**/*",async r=>{
 const u=new URL(r.request().url());if(u.protocol==="data:"||u.protocol==="blob:")return r.continue();
 if(u.origin!=="https://fixture.test"){outside.push(u.href);return r.abort();}
 if(u.pathname==="/fixture-read-active"){
  try{return r.fulfill({json:await rpc("readActiveExpansion",r.request().postDataJSON(),"peer")});}
  catch(e){return r.fulfill({status:400,body:String(e)});}
 }
 if(u.pathname==="/fixture-cardroom"){
  const q=r.request().postDataJSON();
  if(!["readCardroom","prepareCardroom","startCardroomRound","playCardroom","leaveCardroom"].includes(q.action))throw Error("not whitelisted");
  try{const res=await rpc(q.action,q.args);const v=JSON.parse(res.content||"null");rpcLog.push({action:q.action,at:new Date().toISOString(),version:v?.version,phase:v?.phase,game:v?.game,kind:q.args.kind});return r.fulfill({json:res});}
  catch(e){rpcLog.push({action:q.action,error:String(e)});return r.fulfill({status:400,body:String(e)});}
 }
 const f=path.resolve(out,"."+u.pathname);if(!f.startsWith(out+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){errors.push("404 "+u.pathname);return r.fulfill({status:404});}
 if(u.pathname==="/live.html")documentRequests++;
 return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"});
});
await context.addInitScript(({entrySmoke})=>{
 window.testCardTouches=[];window.testMusic=[];
 // Observe actual native graph operations; no replacement audio or simulated server state.
 const a=AudioBufferSourceNode.prototype,start=a.start,stop=a.stop,resume=AudioContext.prototype.resume,close=AudioContext.prototype.close;
 a.start=function(...args){const result=start.apply(this,args),b=this.buffer,x=b?.getChannelData(0);let peak=0,energy=0,n=0;for(let i=0;x&&i<x.length;i+=16){peak=Math.max(peak,Math.abs(x[i]));energy+=x[i]**2;n++;}window.testMusic.push({event:"start",state:this.context.state,loop:this.loop,duration:b?.duration,peak,rms:Math.sqrt(energy/Math.max(n,1))});return result;};
 a.stop=function(...args){const result=stop.apply(this,args);window.testMusic.push({event:"stop"});return result;};
 AudioContext.prototype.resume=function(...args){return resume.apply(this,args).then(r=>{window.testMusic.push({event:"resume",state:this.state});return r;});};
 AudioContext.prototype.close=function(...args){return close.apply(this,args).then(r=>{window.testMusic.push({event:"close",state:this.state});return r;});};

 for(const e of ["pointerdown","pointerup","pointercancel","click"])document.addEventListener(e,x=>{
  if(window.testCardTouches.length>200)window.testCardTouches.shift();
  window.testCardTouches.push({event:e,target:x.target?.tagName,text:x.target?.textContent?.slice(0,45),action:x.target?.getAttribute?.("data-action"),disabled:x.target?.disabled,clientX:x.clientX,clientY:x.clientY,time:Date.now()});
 },true);
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot={x:0,y:0,z:entrySmoke?8.235:5.55,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 const peopleById={0:spot};
 // Entry smoke starts from a legitimate saved standing position in the already
 // active cardroom. Other actors also begin standing in the free central aisle;
 // no one is pre-seated: actual navigation and occupancy must reach every seat.
 if(entrySmoke)for(let i=1;i<=6;i++)peopleById[i]={...spot,x:(i%3-1)*.35,z:8.5+Math.floor(i/3)*.23};
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),...(entrySmoke?{expansionRevision:4}:{}),viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,peopleById}));
},{entrySmoke});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",name);assert.ok(ok,name);};
const canvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const readRound=async()=>JSON.parse((await rpc("readCardroom",{})).content||"null");
const capture=async(name)=>{const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(r.data,"base64"),p=path.join(out,prefix+form+"-"+name+".png");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});};
const act=async(locator)=>{await locator.waitFor({state:"visible",timeout:120000});if(phone)await locator.tap({timeout:120000});else await locator.click({timeout:120000});};
const waitCanvas=(expr,timeout=120000)=>page.waitForFunction(expr,undefined,{timeout});
const waitForRound=async(predicate)=>{for(let i=0;i<80;i++){const r=await readRound();if(predicate(r))return r;await new Promise(r=>setTimeout(r,250));}throw Error("server round wait expired");};
try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});const p=await tool("preview");
 await rpc("approveExpansionPreview",{kind:"commit",base:p.base,targetRevision:2,digest:p.digest});await tool("commit",{base:1,requestId:"commit",digest:p.digest});
 if(entrySmoke){await tool("draft_create",{base:2,requestId:"smoke-gym-draft",sample:"gym"});const g=await tool("preview");await rpc("approveExpansionPreview",{kind:"commit",base:g.base,targetRevision:4,digest:g.digest});await tool("commit",{base:3,requestId:"smoke-gym-commit",digest:g.digest});}
 await page.goto("https://fixture.test/live.html?cardroom=1",{waitUntil:"domcontentloaded",timeout:60000});
 await page.waitForFunction(revision=>Array.from(document.querySelectorAll("canvas")).some(c=>!c.closest('[aria-hidden="true"]')&&c.dataset.expansionRevision===revision&&c.dataset.worldReady==="true"),entrySmoke?"4":"2",{timeout:180000});
 const ui=sceneHud(page,phone,canvas,act);
 check("active expansion rendered on initial open",(await canvas()).expansionSeats===(entrySmoke?"11":"10"),(await canvas()).expansionRevision);if(!entrySmoke)await capture("initial-guide");
 check("no idle cardroom shortcuts",!await page.getByTestId("cardroom-entry").isVisible());
 if(!entrySmoke){await ui.point([0,1.75,6.615]);
 await waitCanvas(()=>JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.some(a=>a.id===0&&a.position[2]>8&&Math.abs(a.position[0])<.15&&!a.walking));
 check("actual route crosses physical doorway",JSON.parse((await canvas()).npcMotion).actors.find(a=>a.id===0).position[2]>6.7);await capture("entrance");}else check("saved owner begins standing in cardroom",JSON.parse((await canvas()).npcMotion).actors.find(a=>a.id===0).position[2]>8);
 await ui.god("all");const overview=JSON.parse((await canvas()).manualCameraPose);check("explicit whole house camera",overview.mode==="god"&&overview.target[2]>3,overview);if(!entrySmoke)await capture("whole-house");
 await ui.choose("只看1F");await ui.settle();
 await waitCanvas(()=>{const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest('[aria-hidden="true"]'));return c?.dataset.godFocus==="0"&&JSON.parse(c?.dataset.manualCameraPose??"{}").mode==="god"&&JSON.parse(c?.dataset.cameraTransition??"{}").kind==="none";});
 let gameIndex=0;
 for(const game of [phone?"mahjong":"poker",phone?"poker":"mahjong"]){
  const table=await ui.point([game==="poker"?-2.75:2.75,.76,10.9]);check(game+" actual physical table click",table.element==="CANVAS",table);
  const prepare=page.locator('[data-testid="cardroom-prepare"][data-seat^="'+game+'-"]');await prepare.waitFor({state:"visible",timeout:120000});
  const before=JSON.parse((await canvas()).manualCameraPose);await act(prepare);
  const seating=await waitForRound(r=>r?.phase==="seating");check(game+" reserve real seats before deal",seating.gameView===null&&seating.seats.length===(game==="poker"?6:4),seating.seats);
  await page.getByTestId("cardroom-start").waitFor({state:"visible",timeout:120000});
  await page.waitForFunction(()=>!document.querySelector('[data-testid="cardroom-start"]')?.disabled,undefined,{timeout:180000});
  const seated=JSON.parse((await canvas()).cardroomSeating);check(game+" all real actors reached seat",seated.every(s=>s.at&&s.available),seated);if(!entrySmoke)await capture(game+"-seating");
  await act(page.getByTestId("cardroom-start"));
  let r=await waitForRound(r=>r?.phase==="playing"||r?.phase==="finished");
  await waitCanvas(()=>{const c=Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'));return !!c?.dataset.cardroomCamera;});
  const fixed=(await canvas()).cardroomCamera;check(game+" server dealt private hand and fixed table",r.gameView.hand.length>=2&&r.gameView.legal.length>0&&!!fixed,{phase:r.gameView.phase,own:r.gameView.hand.length});await capture(game+"-playing");
  const art=await page.getByTestId("cardroom-hand").evaluate(el=>[...el.children].map(card=>{const s=getComputedStyle(card),b=card.getBoundingClientRect();return {text:card.textContent,w:b.width,h:b.height,radius:parseFloat(s.borderRadius),gradient:s.backgroundImage,shadow:s.boxShadow,face:card.querySelector("[data-card-face]")?.getAttribute("data-card-face"),inside:b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight};}));
  check(game+" rounded textured own cards visible and touch-sized",art.length===r.gameView.hand.length&&art.every(x=>x.w>=36&&x.h>=40&&x.radius>=6&&x.gradient.includes("gradient")&&x.shadow!=="none"&&x.face===game&&x.inside)&&art.map(x=>x.text).join("|")===r.gameView.hand.join("|"),art);
  const music=page.getByTestId("cardroom-music"),audio=()=>page.evaluate(()=>window.testMusic),count=(es,event)=>es.filter(e=>e.event===event).length;
  if(entrySmoke){
  if(gameIndex===0){await page.locator('[data-testid="cardroom-music"][data-audio-state="playing"]').waitFor({state:"visible",timeout:60000});const events=await audio();check(game+" actual gesture starts one native original loop after playing",count(events,"start")===1&&events.some(e=>e.event==="start"&&e.loop&&e.state==="running"&&e.duration>=10&&e.duration<=20&&e.rms>.035&&e.peak<=.7),events);}
  else{await page.locator('[data-testid="cardroom-music"][data-audio-state="muted"]').waitFor({state:"visible",timeout:60000});const events=await audio();check(game+" muted preference persists on next round, no autoplay",count(events,"start")===1&&await page.evaluate(()=>localStorage.getItem("y2-cardroom-music-v1"))==="off",events);await act(music);await page.locator('[data-testid="cardroom-music"][data-audio-state="playing"]').waitFor({state:"visible",timeout:60000});check(game+" actual tap resumes original loop once",count(await audio(),"start")===2);}
  }
  const drag=async()=>{
  // Real pointer input on canvas, not a helper setting dataset.
  const cx=Math.round(viewport.width*.5),cy=Math.round(viewport.height*.43);
  check(game+" fixed-camera gesture begins on actual canvas",await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName==="CANVAS",[cx,cy]),{cx,cy});
  if(phone){await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx,y:cy,id:1}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx+65,y:cy+35,id:1}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx-22,y:cy,id:11},{x:cx+22,y:cy,id:12}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx-50,y:cy,id:11},{x:cx+50,y:cy,id:12}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
  else{await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+120,cy+65,{steps:5});await page.mouse.up();await page.mouse.wheel(0,320);}
  await page.waitForTimeout(400);check(game+" drag/zoom leaves camera exact",(await canvas()).cardroomCamera===fixed);
  };
  let actions=0,first=true;
  while(r.phase==="playing"&&actions++<(entrySmoke?1:110)){
   const prior=r.version,legal=r.gameView.legal;await page.locator('[data-testid="cardroom-hud"][data-round-version="'+prior+'"]').waitFor({state:"visible",timeout:30000});
   const action=legal.find(x=>x.kind==="hu")??(game==="poker"?legal.find(x=>x.kind==="call")??legal.find(x=>x.kind==="check")??legal[0]:legal.find(x=>x.kind==="discard")??legal.find(x=>x.kind==="pass")??legal[0]);
   assert.ok(action);
   const btn=action.kind==="discard"?page.getByTestId("cardroom-discard").filter({hasText:action.label.slice(2)}).first():page.locator('[data-action="'+action.kind+'"]').filter({hasText:action.label}).first();
   await act(btn);r=await waitForRound(x=>x?.version>prior);
   if(first){first=false;check(game+" actual action processed by server",r.version===prior+1,{action,version:r.version});await capture(game+"-action");await drag();}
  }
  if(entrySmoke){check(game+" one actual legal operation before leaving",!first&&r.version>0,{version:r.version,phase:r.phase});}else{check(game+" complete free round settled",r.phase==="finished"&&r.gameView.done,{actions,summary:r.gameView.summary});await capture(game+"-settled");}
  if(entrySmoke){
  if(gameIndex===0){await act(music);await page.locator('[data-testid="cardroom-music"][data-audio-state="muted"]').waitFor({state:"visible",timeout:60000});check(game+" actual mute stops native source and persists preference",count(await audio(),"stop")===1&&await page.evaluate(()=>localStorage.getItem("y2-cardroom-music-v1"))==="off",await audio());}
  else check(game+" polling and game operations do not duplicate music",count(await audio(),"start")===2);
  }
  await act(page.getByTestId("cardroom-leave"));await waitForRound(x=>x?.phase==="closed");
  await waitCanvas(()=>!Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.cardroomCamera);
  const after=JSON.parse((await canvas()).manualCameraPose);
  check(game+" leave restores original manual pose",JSON.stringify([after.position,after.target,after.fov,after.mode])===JSON.stringify([before.position,before.target,before.fov,before.mode]),{before,after});
  await page.waitForTimeout(350);if(!entrySmoke)await capture(game+"-left");
  if(entrySmoke&&gameIndex===1){await page.waitForFunction(()=>window.testMusic.filter(e=>e.event==="close").length===2,undefined,{timeout:60000});check(game+" leaving ends and closes both native graphs",count(await audio(),"stop")===2&&count(await audio(),"close")===2,await audio());}
  gameIndex++;

 }
 check("one document and no external calls/errors",documentRequests===1&&!errors.length&&!outside.length,{errors,outside,documentRequests});proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;proof.last=await canvas();proof.round=await readRound();proof.touches=await page.evaluate(()=>window.testCardTouches);console.error(e);process.exitCode=1;try{await capture("failure");}catch{}}
finally{proof.audio=await page.evaluate(()=>window.testMusic).catch(()=>[]);proof.ended=new Date().toISOString();fs.writeFileSync(path.join(out,prefix+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks,images,errors,outside,failure:proof.failure}).slice(0,7000));await browser.close();child.stdin.end();}
