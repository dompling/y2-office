import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {PerspectiveCamera,Vector3} from "three";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";
import {sceneHud} from "./scene-hud-controls.mjs";

const out=path.resolve(process.argv[2]),form=process.argv[3]??"phone",phone=form==="phone";
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const checks=[],images=[],errors=[],outside=[],rpcLog=[];
const proof={started:new Date().toISOString(),viewport,form,checks,images,errors,outside,rpcLog};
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
await context.addInitScript(()=>{
 window.testCardTouches=[];
 for(const e of ["pointerdown","pointerup","pointercancel","click"])document.addEventListener(e,x=>{
  if(window.testCardTouches.length>200)window.testCardTouches.shift();
  window.testCardTouches.push({event:e,target:x.target?.tagName,text:x.target?.textContent?.slice(0,45),action:x.target?.getAttribute?.("data-action"),disabled:x.target?.disabled,clientX:x.clientX,clientY:x.clientY,time:Date.now()});
 },true);
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot={x:0,y:0,z:5.55,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 if(!localStorage.getItem("y2-office-positions-v3-y2-office")){const peopleById={0:spot};for(let i=1;i<=6;i++)peopleById[i]={...spot,x:(i%3-1)*.65,z:5.3-Math.floor(i/3)*.5};localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,peopleById}));}
});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",name);fs.writeFileSync(path.join(out,"gym-live-"+form+"-partial.json"),JSON.stringify(proof,null,2));assert.ok(ok,name);};
const canvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const readRound=async()=>JSON.parse((await rpc("readCardroom",{})).content||"null");
const capture=async(name)=>{const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(r.data,"base64"),p=path.join(out,"gym-live-"+form+"-"+name+".png");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});};
const act=async(locator)=>{await locator.waitFor({state:"visible",timeout:120000});if(phone)await locator.tap({timeout:120000});else await locator.click({timeout:120000});};
const waitCanvas=(expr,timeout=120000)=>page.waitForFunction(expr,undefined,{timeout});
const waitForRound=async(predicate)=>{for(let i=0;i<80;i++){const r=await readRound();if(predicate(r))return r;await new Promise(r=>setTimeout(r,250));}throw Error("server round wait expired");};

const readDoors=async()=>JSON.parse((await canvas()).expansionDoors??"{}");
const observeDoors=async()=>page.evaluate(()=>{
 window.__doorTrace=[];
 window.__doorObserver?.disconnect();
 let last="";
 window.__doorObserver=new MutationObserver(()=>{
  const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"));
  const raw=c?.dataset.expansionDoors;
  if(!raw||raw===last)return;last=raw;
  const d=JSON.parse(raw);window.__doorTrace.push({time:Date.now(),...d});
  if(window.__doorTrace.length>1600)window.__doorTrace.shift();
 });
 window.__doorObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-expansion-doors"]});
});
let casts=0,recording=false;const frameDir=path.join(out,"door-recording-"+form);fs.mkdirSync(frameDir,{recursive:true});
cdp.on("Page.screencastFrame",async frame=>{try{
 if(recording&&casts<150){const name=String(casts++).padStart(4,"0")+".jpg";fs.writeFileSync(path.join(frameDir,name),Buffer.from(frame.data,"base64"));}
 await cdp.send("Page.screencastFrameAck",{sessionId:frame.sessionId});}catch{}});
const record=async start=>{if(start){recording=true;await cdp.send("Page.startScreencast",{format:"jpeg",quality:84,maxWidth:viewport.width,maxHeight:viewport.height,everyNthFrame:2});}else{recording=false;await cdp.send("Page.stopScreencast").catch(()=>{});}};
const actor=async()=>JSON.parse((await canvas()).npcMotion??"{}").actors?.find(a=>a.id===0);
const ui=sceneHud(page,phone,canvas,act);
const waitActor=async(expr,timeout=180000)=>page.waitForFunction(new Function("const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));const a=JSON.parse(c?.dataset.npcMotion??'{}').actors?.find(x=>x.id===0);return !!a&&("+expr+");"),undefined,{timeout});
const clickGround=async(target,kind="ground")=>{
 const d=await canvas(),pose=JSON.parse(d.manualCameraPose),rect=await page.locator("canvas").first().boundingBox();
 const cam=new PerspectiveCamera(pose.fov,rect.width/rect.height,.05,1000);cam.position.set(...pose.position);if(pose.up)cam.up.set(...pose.up);cam.lookAt(new Vector3(...pose.target));cam.updateMatrixWorld(true);
 const v=new Vector3(...target).project(cam),x=rect.x+(v.x+1)*rect.width/2,y=rect.y+(1-v.y)*rect.height/2;
 proof.clickGround={target,x,y,pose,element:await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName,[x,y])};
 check(kind+" target actual canvas",proof.clickGround.element==="CANVAS"&&x>0&&x<viewport.width&&y>0&&y<viewport.height,proof.clickGround);
 if(phone)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
 await page.waitForTimeout(300);console.log("CLICK",kind,JSON.stringify({target,nav:(await canvas()).navigationTarget,state:(await canvas()).navigationState,hit:(await canvas()).expansionGroundHit}));
};
const monitor=setInterval(async()=>{try{
 const d=await canvas();if(!d?.npcMotion)return;
 const a=JSON.parse(d.npcMotion).actors?.find(a=>a.id===0);
 const q={at:new Date().toISOString(),actor:a,navigationState:d.navigationState,navigationTarget:d.navigationTarget,doors:d.expansionDoors};
 fs.writeFileSync(path.join(out,"gym-live-"+form+"-current.json"),JSON.stringify(q,null,2));
 }catch{}},3000);
try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});const p=await tool("preview");
 await rpc("approveExpansionPreview",{kind:"commit",base:p.base,targetRevision:2,digest:p.digest});await tool("commit",{base:1,requestId:"commit",digest:p.digest});
 await page.goto("https://fixture.test/live.html?gym=1",{waitUntil:"domcontentloaded",timeout:60000});
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="2"&&c.dataset.worldReady==="true"),180000);
 const old=await canvas();check("old active revision2 renders original 10 seats",old.expansionSeats==="10"&&!old.expansionGym,old.expansionSeats);
 await observeDoors();await record(true);await capture("cardroom-closed");
 await clickGround([0,1.75,6.615],"physical cardroom door entry");
 await waitActor("Math.abs(a.position[2]-8.235)<.15&&Math.abs(a.position[0])<.15",180000);
 await waitCanvas(()=>{const d=JSON.parse([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.expansionDoors??"{}");return d.doors?.find(x=>x.id==="cardroom")?.phase==="closed";},60000);
 await record(false);proof.oldDoorTrace=await page.evaluate(()=>window.__doorTrace);
 const oldDoor=await readDoors();check("old cardroom actual owner opens and crosses only while open",oldDoor.stats.passes>=1&&oldDoor.stats.closedCrossings===0&&proof.oldDoorTrace.some(x=>x.gesturing.some(a=>a.id===0&&a.clip==="DoorOpen"))&&proof.oldDoorTrace.some(x=>x.doors.some(d=>d.id==="cardroom"&&d.progress>0&&d.progress<1)),oldDoor);
 await capture("cardroom-closed-after");
 await observeDoors();await clickGround([0,1.75,6.615],"physical cardroom door");
 await waitActor("Math.abs(a.position[2]-5.675)<.22&&Math.abs(a.position[0])<.22",120000);
 const cardBack=await readDoors();check("actual physical cardroom door click returns through safe sweep",cardBack.stats.recent.some(r=>r.id==="cardroom"&&r.actor===0&&r.open&&r.toZ<r.fromZ)&&cardBack.stats.closedCrossings===0,cardBack);
 await tool("draft_create",{base:2,requestId:"gym-draft",sample:"gym"});const g=await tool("preview");proof.approval={base:g.base,digest:g.digest,stats:g.stats,scope:"isolated not production"};
 check("valid draft keeps old room active",g.valid&&g.stats.reachable===17&&(await rpc("readActiveExpansion",{knownRevision:2},"peer")).changed===false);
 await rpc("approveExpansionPreview",{kind:"commit",base:g.base,targetRevision:4,digest:g.digest});await tool("commit",{base:3,requestId:"gym-commit",digest:g.digest});
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="4"&&c.dataset.worldReady==="true"&&c.dataset.expansionGym==="true"),180000);
 const next=await canvas();check("isolated hot revision4 adds gym and keeps 10 old seats",next.expansionSeats==="11"&&next.gymStationCount==="6"&&documentRequests===1,{seats:next.expansionSeats,station:next.gymStationCount,bounds:next.gymBounds});await capture("mounted");
 await observeDoors();await ui.god("all");
 await waitCanvas(()=>{const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"));return JSON.parse(c?.dataset.manualCameraPose??"{}").mode==="god"&&c?.dataset.godFocus==="all";});await page.waitForTimeout(2000);await capture("whole");
 await ui.choose("只看1F");
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.godFocus==="0");await page.waitForTimeout(1500);
 const before=await actor();await clickGround([-5.5,.03,5.5],"office ground");
 await waitActor("Math.hypot(a.position[0]+5.5,a.position[2]-5.5)<.20",120000);
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.navigationState==="arrived",60000);
 check("real visible office ground click arrives safely",(await actor()).position[0]<-5.3&&before.position[0]>-5,{before:before.position,after:(await actor()).position,hit:(await canvas()).expansionGroundHit});
 const focus=async()=>{await ui.choose("重置视角到当前人物（仅一次）");await waitCanvas(()=>JSON.parse([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.manualCameraPose??"{}").mode==="boss");await page.waitForTimeout(1500);};
 await capture("gym-closed");await record(true);
 await clickGround([-9,.03,11.35],"physical gym floor via independent west door");await waitActor("!a.walking&&Math.hypot(a.position[0]+9,a.position[2]-11.35)<.25",150000);
 await waitCanvas(()=>{const d=JSON.parse([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.expansionDoors??"{}");return d.doors?.find(x=>x.id==="gym")?.phase==="closed";},60000);await record(false);
 proof.gymEntranceTrace=await page.evaluate(()=>window.__doorTrace);
 const doors=await readDoors();check("actual independent gym entrance arrives from office",(await actor()).position[0]<-6.5&&(await actor()).position[2]>8.05,{before:before.position,after:(await actor()).position});
 check("both doors physically gate route, gym actual gesture and closure",doors.stats.closedCrossings===0&&doors.stats.recent.some(r=>r.id==="gym"&&r.actor===0&&r.open)&&proof.gymEntranceTrace.some(x=>x.gesturing.some(a=>a.id===0&&a.clip==="DoorOpen"))&&proof.gymEntranceTrace.some(x=>x.doors.some(d=>d.id==="gym"&&d.progress>0&&d.progress<1)),doors);await capture("arrived");
 await ui.god("0");await page.waitForTimeout(1800);await clickGround([-10,.03,11.35],"gym ground");
 await waitActor("Math.hypot(a.position[0]+10,a.position[2]-11.35)<.25",120000);
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.navigationState==="arrived",60000);
 check("actual visible gym floor click navigates",(await actor()).position[0]<-8.75,{actor:await actor(),hit:(await canvas()).expansionGroundHit});
 await ui.god("0");await page.waitForTimeout(1800);await capture("room");
 const phases=[];
 for(const [id,clip,prop,bone] of [["run","Run",null,"gymRightLeg"],["lift","GymLift","weight","gymLeftArm"],["yoga","GymYoga",null,"gymLeftArm"],["drink","GymDrink","bottle","gymRightArm"]]){
  await ui.god("0");
  await clickGround(({run:[-9.75,.13,9.55],lift:[-12.4,.035,12],yoga:[-7.65,.035,13.25],drink:[-13.7,.8,7.9]})[id],"physical gym "+id);
  await waitActor("!a.walking&&a.gymActivity==="+JSON.stringify(id)+"&&a.gymClip==="+JSON.stringify(clip),240000);
  const a=await actor();check(id+" real clip at station",a.position[0]<-5.5&&a.gymClip===clip,{position:a.position,clip:a.gymClip,phase:a.gymPhase,lift:a.gymLift,props:a.gymWeights,bottle:a.gymBottle});
  if(prop==="weight")check("lift props are hand-bound",a.gymWeights?.every(p=>p.visible&&["L_Hand","R_Hand"].includes(p.parent)),a.gymWeights);
  if(prop==="bottle")check("bottle is right-hand-bound",a.gymBottle?.visible&&a.gymBottle?.parent==="R_Hand",a.gymBottle);
  if(id==="run"){await waitActor("Math.abs(a.gymLift-.13)<.02",30000);check("treadmill supported deck",Math.abs((await actor()).gymLift-.13)<.02,(await actor()).gymLift);}
  await focus();await capture(id+"-phase-a");
  const x=await actor();await waitActor("a.gymClip==="+JSON.stringify(clip)+"&&Math.abs(a.gymPhase-"+x.gymPhase+")>.15"+"&&JSON.stringify(a."+bone+")!=="+JSON.stringify(JSON.stringify(x[bone])),60000);
  const y=await actor();check(id+" real animation advances",x.gymPhase!==y.gymPhase&&JSON.stringify(x[bone])!==JSON.stringify(y[bone]),{a:x.gymPhase,b:y.gymPhase});
  phases.push({id,a:x,b:y});await capture(id+"-phase-b");
 }
 proof.phases=phases;
 await ui.god("0");await clickGround([-7.4,.45,10.45],"physical gym bench");await waitActor("!a.walking&&a.dest==='annex-seat-gym-bench'&&a.action==='rest'",240000);
 check("actual bench seat, props stowed",(await actor()).gymWeights?.every(p=>!p.visible)&&!(await actor()).gymBottle?.visible,await actor());await capture("bench");
 await ui.god("0");await page.evaluate(()=>window.__fixtureGymIdle());await page.waitForTimeout(500);await act(page.getByTestId("gym-invite"));
 await waitCanvas(()=>{const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"));const a=JSON.parse(c?.dataset.npcMotion??"{}").actors??[];return a.filter(a=>a.id!==0&&a.gymInvite&&!a.walking&&a.position[0]<-5.5&&["Run","GymLift","GymYoga"].includes(a.gymClip)).length>=2;},240000);
 const npcs=JSON.parse((await canvas()).npcMotion).actors.filter(a=>a.id!==0&&a.gymInvite&&!a.walking&&a.position[0]<-5.5&&["Run","GymLift","GymYoga"].includes(a.gymClip));
 check("NPCs physically enter for distinct scene exercises",npcs.length>=2&&new Set(npcs.map(a=>a.gymClip)).size>=2,npcs);
 const npcd=await readDoors();check("NPC west door crossing only while open",npcd.stats.closedCrossings===0&&npcd.stats.recent.filter(r=>r.id==="gym"&&r.actor!==0&&r.open).length>=2,npcd);await capture("partners");
 await ui.god("0");await clickGround([-13.7,.8,7.9],"physical water dispenser");await waitActor("!a.walking&&a.gymClip==='GymDrink'",180000);
 const save=await actor();await page.waitForFunction(()=>{const s=JSON.parse(localStorage.getItem("y2-office-positions-v3-y2-office")??"{}");return s.expansionRevision===4&&s.peopleById?.[0]?.dest?.startsWith("annex-gym-gym-water");},undefined,{timeout:120000});
 await page.reload({waitUntil:"domcontentloaded",timeout:60000});await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="4"&&c.dataset.worldReady==="true"),180000);
 await waitActor("!a.walking&&a.gymClip==='GymDrink'",180000);
 check("refresh restores gym location and activity",Math.hypot((await actor()).position[0]-save.position[0],(await actor()).position[2]-save.position[2])<.15,{before:save.position,after:(await actor()).position});await capture("restored");
 const rb=await tool("blueprint_get",{layer:"rollback",targetRevision:2});await rpc("approveExpansionPreview",{kind:"rollback",base:rb.base,targetRevision:2,digest:rb.digest});await tool("rollback",{base:4,requestId:"rollback-gym",targetRevision:2,digest:rb.digest});
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="5"&&c.dataset.worldReady==="true"),180000);
 check("rollback removes gym restores 10 original seats safely",(await canvas()).expansionSeats==="10"&&!(await canvas()).expansionGym&&(await actor()).position[2]<14.9&&(await actor()).position[0]>-7.76,{actor:await actor(),seats:(await canvas()).expansionSeats});await capture("rollback");
 check("no external calls or errors and exactly one deliberate reload",documentRequests===2&&!errors.length&&!outside.length,{errors,outside,documentRequests});proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;proof.last=await canvas();console.error(e);process.exitCode=1;try{await capture("failure");}catch{}}
finally{clearInterval(monitor);proof.ended=new Date().toISOString();proof.screencastFrames=casts;proof.doorTraceLast=await page.evaluate(()=>window.__doorTrace??[]).catch(()=>[]);fs.writeFileSync(path.join(out,"gym-live-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks,images,errors,outside,failure:proof.failure}).slice(0,5000));await browser.close();child.stdin.end();}
