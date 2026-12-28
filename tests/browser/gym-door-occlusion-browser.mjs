import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {PerspectiveCamera,Vector3} from "three";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";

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
 const spot={x:-7.075,y:0,z:5.95,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 if(!localStorage.getItem("y2-office-positions-v3-y2-office")){const peopleById={0:spot};const yaw=-.482,elevation=.70,distance=3.88,target=[-7.075,1.08,6.03],dir=[-Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),-Math.cos(yaw)*Math.cos(elevation)];const manualCamera={target,yaw,elevation,distance,zoomDistance:distance,position:target.map((v,i)=>v+dir[i]*distance)};localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),expansionRevision:4,viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,manualCamera,peopleById}));}
});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",name);fs.writeFileSync(path.join(out,"gym-door-fade-"+form+"-partial.json"),JSON.stringify(proof,null,2));assert.ok(ok,name);};
const canvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const readRound=async()=>JSON.parse((await rpc("readCardroom",{})).content||"null");
const capture=async(name)=>{const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(r.data,"base64"),p=path.join(out,"gym-door-fade-"+form+"-"+name+".png");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});};
const act=async(locator)=>{await locator.waitFor({state:"visible",timeout:120000});if(phone)await locator.tap({timeout:120000});else await locator.click({timeout:120000});};
const waitCanvas=(expr,timeout=120000)=>page.waitForFunction(expr,undefined,{timeout});
const waitForRound=async(predicate)=>{for(let i=0;i<80;i++){const r=await readRound();if(predicate(r))return r;await new Promise(r=>setTimeout(r,250));}throw Error("server round wait expired");};

const readDoors=async()=>JSON.parse((await canvas()).expansionDoors??"{}");
const observeDoors=async()=>page.evaluate(()=>{
 window.__doorTrace=[];window.__doorDetectSamples=[];
 window.__doorObserver?.disconnect();
 let last="",lastSeq=-1;
 window.__doorObserver=new MutationObserver(()=>{
  const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"));
  const sample=JSON.parse(c?.dataset.doorDetectSample??"null");if(sample&&sample.seq>lastSeq&&sample.segments){lastSeq=sample.seq;window.__doorDetectSamples.push(sample);}
  const raw=c?.dataset.expansionDoors;
  if(!raw||raw===last)return;last=raw;
  const d=JSON.parse(raw);window.__doorTrace.push({time:Date.now(),...d});
  if(window.__doorTrace.length>1600)window.__doorTrace.shift();
 });
 window.__doorObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-expansion-doors","data-door-detect-sample"]});
});
let casts=0,recording=false;const frameDir=path.join(out,"gym-door-closeup-"+form);fs.mkdirSync(frameDir,{recursive:true});
cdp.on("Page.screencastFrame",async frame=>{try{
 if(recording&&casts<150){const name=String(casts++).padStart(4,"0")+".jpg";fs.writeFileSync(path.join(frameDir,name),Buffer.from(frame.data,"base64"));}
 await cdp.send("Page.screencastFrameAck",{sessionId:frame.sessionId});}catch{}});
const record=async start=>{if(start){recording=true;await cdp.send("Page.startScreencast",{format:"jpeg",quality:84,maxWidth:viewport.width,maxHeight:viewport.height,everyNthFrame:2});}else{recording=false;await cdp.send("Page.stopScreencast").catch(()=>{});}};
const actor=async()=>JSON.parse((await canvas()).npcMotion??"{}").actors?.find(a=>a.id===0);
const toggle=async()=>{const b=page.getByTestId("gym-toggle");if(await b.getAttribute("aria-expanded")!=="true")await act(b)};
const gym=async(id)=>{await toggle();await act(page.getByTestId("gym-"+id));};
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

try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});const old=await tool("preview");
 await rpc("approveExpansionPreview",{kind:"commit",base:old.base,targetRevision:2,digest:old.digest});await tool("commit",{base:1,requestId:"commit",digest:old.digest});
 await tool("draft_create",{base:2,requestId:"gym-draft",sample:"gym"});const g=await tool("preview");await rpc("approveExpansionPreview",{kind:"commit",base:g.base,targetRevision:4,digest:g.digest});await tool("commit",{base:3,requestId:"gym-commit",digest:g.digest});
 await page.goto("https://fixture.test/live.html?gym=1&doorAudit=1",{waitUntil:"domcontentloaded",timeout:60000});
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="4"&&c.dataset.worldReady==="true"),180000);
 await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-5.95)<.15",60000);
 const before=JSON.parse((await canvas()).manualCameraPose);check("restored actual near door fixed camera",before.mode==="boss",{before,actor:await actor()});
 await observeDoors();await record(true);await capture("closed-before");await gym("enter");
 await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-8.25)<.15",120000);
 await waitCanvas(()=>{const d=JSON.parse([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.expansionDoors??"{}");return d.doors?.find(x=>x.id==="gym")?.phase==="closed";},60000);
 await waitCanvas(()=>(()=>{const c=[...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"));return Number(c?.dataset.doorFadedMeshes)>=4&&Number(c?.dataset.doorFadeMaxAlpha)<.38;})(),30000);
 await record(false);proof.doorTrace=await page.evaluate(()=>window.__doorTrace);const after=JSON.parse((await canvas()).manualCameraPose),d=await readDoors();
 check("closed gym door fades only visual leaf, real crossing remains gated",Number((await canvas()).doorFadedMeshes)>=4&&Number((await canvas()).doorFadeMaxAlpha)<.38&&d.stats.closedCrossings===0&&d.stats.recent.some(r=>r.id==="gym"&&r.actor===0&&r.open)&&proof.doorTrace.some(s=>s.gesturing.some(x=>x.id===0&&x.clip==="DoorOpen")),{faded:(await canvas()).doorFadedMeshes,maxAlpha:(await canvas()).doorFadeMaxAlpha,doors:d});
 check("fixed camera never changes FOV/distance/position",JSON.stringify([before.position,before.target,before.distance,before.fov])===JSON.stringify([after.position,after.target,after.distance,after.fov]),{before,after});
 await capture("closed-faded-after");
 // User clicks actual visible leaf through the transparent appearance. Its
 // geometry remains pick priority and physics still waits for full opening.
 await clickGround([-7.075,.65,6.615],"faded physical gym door");
 await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-5.675)<.25",120000);
 const d2=await readDoors();check("faded door still picks and gates exit",d2.stats.closedCrossings===0&&d2.stats.recent.some(r=>r.id==="gym"&&r.actor===0&&r.open&&r.toZ<r.fromZ),d2);
 if(process.env.DOOR_STRESS==="1"){
  for(let i=0;i<4;i++){
   await gym("enter");await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-8.25)<.15",120000);
   await waitCanvas(()=>{const d=JSON.parse([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.expansionDoors??"{}");return d.doors?.find(x=>x.id==="gym")?.phase==="closed";},60000);
   await clickGround([-7.075,.65,6.615],"stress faded physical door");
   await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-5.675)<.25",120000);
   const r=await readDoors();check("sustained repeat "+(i+1)+" safe actual crossing",r.stats.closedCrossings===0&&r.stats.passes>=4+i*2,r.stats);
  }
 }
 proof.detectionSamples=await page.evaluate(()=>window.__doorDetectSamples);
 const sample=JSON.parse((await canvas()).doorDetectSample??"null");
 const intervalMin=proof.detectionSamples.slice(1).reduce((min,s,i)=>Math.min(min,s.time-proof.detectionSamples[i].time),Infinity);
 proof.performance={sampleCount:sample?.sampleCount??0,p95:sample?.p95??null,intervalMin,reportedSamples:proof.detectionSamples.length};
 if(process.env.DOOR_STRESS==="1"){
  check("sustained sample count and mobile throttle",proof.performance.sampleCount>=80&&(!phone||intervalMin>=124.9),proof.performance);
  check("actual existing PC p95 gate <= 1.25ms",phone||proof.performance.p95<=1.25,proof.performance);
 }
 await gym("view");await waitCanvas(()=>Number([...document.querySelectorAll("canvas")].find(c=>!c.closest("[aria-hidden=true]"))?.dataset.doorFadedMeshes)===0,30000);
 check("God view restores door source material",Number((await canvas()).doorFadedMeshes)===0,{faded:(await canvas()).doorFadedMeshes,p95:(await canvas()).occlusionDetectP95Ms});
 check("no JS/external or production RPC",!errors.length&&!outside.length,{errors,outside,documentRequests});proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;proof.last=await canvas();console.error(e);process.exitCode=1;try{await capture("failure");}catch{}}
finally{proof.ended=new Date().toISOString();proof.screencastFrames=casts;proof.doorTraceLast=await page.evaluate(()=>window.__doorTrace??[]).catch(()=>[]);fs.writeFileSync(path.join(out,"gym-door-fade-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks,images,errors,outside,failure:proof.failure}).slice(0,5000));await browser.close();child.stdin.end();}
