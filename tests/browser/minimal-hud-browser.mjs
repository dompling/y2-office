import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {PerspectiveCamera,Vector3} from "three";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";
import {sceneHud} from "./scene-hud-controls.mjs";

const out=path.resolve(process.argv[2]),form=process.argv[3]??"phone",phone=form==="phone",scope=process.argv[4]??"layout";
assert.ok(scope==="layout"||scope==="gym"||scope==="invite");
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const checks=[],images=[],errors=[],outside=[],rpcLog=[];
const proof={started:new Date().toISOString(),viewport,form,scope,checks,images,errors,outside,rpcLog};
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
await context.addInitScript(({scope})=>{
 window.testCardTouches=[];
 for(const e of ["pointerdown","pointerup","pointercancel","click"])document.addEventListener(e,x=>{
  if(window.testCardTouches.length>200)window.testCardTouches.shift();
  window.testCardTouches.push({event:e,at:performance.now(),eventTime:x.timeStamp,trusted:x.isTrusted,pointerType:x.pointerType,target:x.target?.tagName,text:x.target?.textContent?.slice(0,45),action:x.target?.getAttribute?.("data-action"),disabled:x.target?.disabled,clientX:x.clientX,clientY:x.clientY,time:Date.now()});
 },true);
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const west=scope==="gym",invite=scope==="invite";
 // Invite-only scenario uses the actual previously observed water-station save
 // (not a scripted action/teleport during runtime). Idle NPCs start on the free
 // gym aisle, standing and unassigned, to distinguish actual invite dispatch
 // from the previous 90s wall-clock expiry on software rendering.
 const spot={x:invite?-13.691846541985178:west?-7.075:0,y:0,z:invite?8.730826722937714:west?5.95:5.55,yaw:0,status:"idle",action:"stand",dest:invite?"annex-gym-gym-water":null,walking:false};
 if(!localStorage.getItem("y2-office-positions-v3-y2-office")){const peopleById={0:spot};for(let i=1;i<=6;i++)peopleById[i]={...spot,dest:null,x:invite?-9.65+(i%3-1)*.24:(i%3-1)*.65,z:invite?11.35+Math.floor(i/3)*.16:5.3-Math.floor(i/3)*.5};
  const saved={at:Date.now(),expansionRevision:4,viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,peopleById};if(west){const yaw=-.482,elevation=.70,distance=3.88,target=[-7.075,1.08,6.03],dir=[-Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),-Math.cos(yaw)*Math.cos(elevation)];saved.manualCamera={target,yaw,elevation,distance,zoomDistance:distance,position:target.map((v,i)=>v+dir[i]*distance)};}localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify(saved));}

},{scope});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",name);fs.writeFileSync(path.join(out,"minimal-"+scope+"-"+form+"-partial.json"),JSON.stringify(proof,null,2));assert.ok(ok,name);};
const canvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const readRound=async()=>JSON.parse((await rpc("readCardroom",{})).content||"null");
const capture=async(name)=>{const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(r.data,"base64"),p=path.join(out,"minimal-"+scope+"-"+form+"-"+name+".png");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});};
const act=async(locator)=>{await locator.waitFor({state:"visible",timeout:120000});if(phone)await locator.tap({timeout:120000});else await locator.click({timeout:120000});};
const waitCanvas=(expr,timeout=120000)=>page.waitForFunction(expr,undefined,{timeout});
const waitForRound=async(predicate)=>{for(let i=0;i<80;i++){const r=await readRound();if(predicate(r))return r;await new Promise(r=>setTimeout(r,250));}throw Error("server round wait expired");};

try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});const p=await tool("preview");
 await rpc("approveExpansionPreview",{kind:"commit",base:p.base,targetRevision:2,digest:p.digest});await tool("commit",{base:1,requestId:"commit",digest:p.digest});
 await tool("draft_create",{base:2,requestId:"draft-gym",sample:"gym"});const g=await tool("preview");await rpc("approveExpansionPreview",{kind:"commit",base:g.base,targetRevision:4,digest:g.digest});await tool("commit",{base:3,requestId:"commit-gym",digest:g.digest});
 await page.goto(scope==="invite"?"https://fixture.test/live.html?cardroom=1":"https://fixture.test/live.html?gym=1",{waitUntil:"domcontentloaded",timeout:60000});
 await waitCanvas(()=>[...document.querySelectorAll("canvas")].some(c=>!c.closest("[aria-hidden=true]")&&c.dataset.expansionRevision==="4"&&c.dataset.worldReady==="true"),180000);
 await page.waitForTimeout(1000);
 const ui=sceneHud(page,phone,canvas,act);
 const absent=await page.evaluate(()=>({gym:!!document.querySelector('[data-testid="gym-toggle"]'),entry:!!document.querySelector('[data-testid="cardroom-entry"]'),joystick:!!document.querySelector('[data-testid="virtual-joystick"]'),toolbar:[...document.querySelectorAll('[data-testid="scene-hud-toolbar"] button')].map(b=>b.getAttribute('aria-label')),debug:document.querySelector('#bridge-version')?.checkVisibility()}));
 check("default scene has only gear; gym/cardroom shortcuts, joystick and debug overlay hidden",!absent.gym&&!absent.entry&&!absent.joystick&&!absent.debug&&absent.toolbar.length===1,absent);
 const waitActor=(expr,timeout=120000)=>page.waitForFunction(new Function("const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));const a=JSON.parse(c?.dataset.npcMotion??'{}').actors?.find(x=>x.id===0);return !!a&&("+expr+");"),undefined,{timeout});
 if(scope==="layout"){
 await ui.choose("显示虚拟摇杆");check("optional joystick appears only when chosen",await page.getByTestId("virtual-joystick").isVisible());
 await ui.choose("隐藏虚拟摇杆");check("optional joystick hides again",!await page.getByTestId("virtual-joystick").isVisible());
 await act(ui.btn("场景设置"));check("camera reset, lock and view controls retained",await ui.btn("重置视角到当前人物（仅一次）").isVisible()&&await page.getByTestId("camera-position-lock").isVisible()&&await ui.btn("全屋俯瞰（一次定位）").isVisible());await ui.gear(false);
 // First navigate from the real default office viewpoint by clicking the actual shut door.
 const d=await ui.point([0,1.75,6.615]);check("actual door clicked from office, not navigation shortcut",d.element==="CANVAS",d);

 await waitActor("a.position[2]>8&&!a.walking");check("owner walked through cardroom door without closed crossing",JSON.parse((await canvas()).expansionDoors).stats.closedCrossings===0,JSON.parse((await canvas()).expansionDoors).stats);
 await ui.god("all");check("God whole scene with HUD closed",(await canvas()).godFocus==="all"&&!await ui.btn("只看1F").isVisible());await capture("whole");
 await ui.gear(true);check("floor controls available only inside settings",await ui.btn("只看1F").isVisible()&&await ui.btn("只看2F").isVisible());await act(ui.btn("只看2F"));await ui.gear(false);await ui.settle();check("2F selected",(await canvas()).godFocus==="1");
 await ui.choose("只看1F");await ui.settle();check("1F selected",(await canvas()).godFocus==="0");
 // No remote action before seat; physical cardtable top requests real reachable seat.
 const t=await ui.point([-2.75,.76,10.9]);check("physical Texas table click",t.element==="CANVAS",t);
 await page.getByTestId("cardroom-prepare").waitFor({state:"visible",timeout:120000});check("only seat-context start appears after arrival",await page.getByTestId("cardroom-prepare").getAttribute("data-seat").then(v=>v.startsWith("poker-")),await canvas());await capture("table-context");
 await ui.point([-5.1,.03,8.35]);await waitActor("a.position[0]<-4.85&&!a.walking");check("walk away dismisses cardroom context",!await page.getByTestId("cardroom-prepare").isVisible());
 }else if(scope==="invite"){
 await waitActor("!a.walking&&a.gymClip==='GymDrink'&&a.gymActivity==='drink'",60000);
 await page.getByTestId("gym-invite").waitFor({state:"visible",timeout:60000});
 const readActors=async()=>JSON.parse((await canvas()).npcMotion).actors;
 proof.inviteBefore=(await readActors()).filter(a=>a.id>0).map(a=>({id:a.id,position:a.position,walking:a.walking,dest:a.dest,status:a.status,gymInvite:a.gymInvite}));
 check("actual restored device context; idle partners unassigned",proof.inviteBefore.every(a=>a.status==="idle"&&!a.gymInvite),proof.inviteBefore);
 await page.evaluate(()=>window.testCardTouches.length=0);await act(page.getByTestId("gym-invite"));
 await waitCanvas(()=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));return JSON.parse(c?.dataset.npcMotion??'{}').actors?.some(a=>a.id>0&&a.gymInvite);},30000);
 proof.invited=(await readActors()).filter(a=>a.id>0&&a.gymInvite).map(a=>({id:a.id,station:a.gymInvite,position:a.position}));proof.inviteInput=await page.evaluate(()=>window.testCardTouches);
 check("actual native invite produced real actor station assignments",proof.invited.length>0&&proof.inviteInput.some(e=>e.event==="pointerdown"&&e.trusted&&e.target==="BUTTON"),proof.invited);
 await page.waitForFunction(invited=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));return JSON.parse(c?.dataset.npcMotion??'{}').actors?.filter(a=>invited.some(i=>i.id===a.id&&i.station===a.dest&&i.station===a.gymInvite)&&!a.walking&&a.gymActivity&&["Run","GymLift","GymYoga"].includes(a.gymClip)).length>=1;},proof.invited,{timeout:120000});
 proof.inviteArrived=(await readActors()).filter(a=>proof.invited.some(i=>i.id===a.id&&i.station===a.dest&&i.station===a.gymInvite)&&!a.walking&&a.gymActivity);
 const moved=proof.inviteArrived.some(a=>{const b=proof.inviteBefore.find(b=>a.id===b.id);return b&&Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])>.15;});
 check("same invited NPC actually moved onto assigned device",moved,proof.inviteArrived);await capture("gym-partner");
 }else{
 // Preserve the physically verified west office-side position. Its old safe camera
 // can be too close to see the door (recorded red screenshot); use the actual user
 // setting, not a renderer override or a click through the controlled character.
 await waitActor("Math.hypot(a.position[0]+7.075,a.position[2]-5.95)<.15",60000);
 const near=await canvas(),actorBefore=JSON.parse(near.npcMotion).actors.find(a=>a.id===0).position;
 proof.nearRestore={before:JSON.parse(near.manualCameraPose),actorBefore};await capture("near-avatar-before");
 await ui.god("0");
 await waitCanvas(()=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));return c?.dataset.godFocus==='0'&&JSON.parse(c?.dataset.manualCameraPose??'{}').mode==='god'&&JSON.parse(c?.dataset.cameraTransition??'{}').kind==='none';},120000);
 const visible=await canvas(),actorAfter=JSON.parse(visible.npcMotion).actors.find(a=>a.id===0).position;
 proof.nearRestore.after=JSON.parse(visible.manualCameraPose);proof.nearRestore.actorAfter=actorAfter;
 check("real settings switch restores visible view without moving owner",Math.hypot(...actorAfter.map((v,i)=>v-actorBefore[i]))<.02&&proof.nearRestore.after.mode==="god",proof.nearRestore);
 await capture("visible-west-door");await page.evaluate(()=>window.testCardTouches.length=0);
 const door=await ui.point([-7.075,1.75,6.615]);
 proof.doorInput=await page.evaluate(()=>window.testCardTouches);check("actual visible west door upper panel clicked",door.element==="CANVAS"&&proof.doorInput.some(e=>e.event==="pointerdown"&&e.trusted),door);
 await waitActor("!a.walking&&Math.hypot(a.position[0]+7.075,a.position[2]-8.235)<.22");
 const westPass=JSON.parse((await canvas()).expansionDoors);check("owner passed west door while open",westPass.stats.closedCrossings===0&&westPass.stats.recent.some(r=>r.id==="gym"&&r.actor===0&&r.open),westPass.stats);
 const equipment=[
  ["run","Run",[-9.75,.13,9.55]], ["lift","GymLift",[-12.4,.035,12]],
  ["yoga","GymYoga",[-7.65,.035,13.25]], ["drink","GymDrink",[-13.7,.8,7.9]]
 ];
 for(const [kind,clip,target] of equipment){
  await page.evaluate(()=>window.testCardTouches.length=0);
  const hit=await ui.point(target),input=await page.evaluate(()=>window.testCardTouches);
  check("actual visible "+kind+" equipment native click",hit.element==="CANVAS"&&input.some(e=>e.event==="pointerdown"&&e.trusted),{hit,input});
  await waitActor("!a.walking&&a.gymClip==="+JSON.stringify(clip)+"&&a.gymActivity==="+JSON.stringify(kind),180000);
  const actor=JSON.parse((await canvas()).npcMotion).actors.find(a=>a.id===0);check(kind+" real clip on equipment, contextual invite",await page.getByTestId("gym-invite").isVisible()&&actor.position[0]<-5.5,{position:actor.position,clip:actor.gymClip,lift:actor.gymLift,weights:actor.gymWeights,bottle:actor.gymBottle});
  if(kind==="run"||kind==="lift")await capture("gym-"+kind);
 }
 await page.evaluate(()=>window.__fixtureGymIdle());await act(page.getByTestId("gym-invite"));await waitCanvas(()=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.closest('[aria-hidden=true]'));return JSON.parse(c?.dataset.npcMotion??'{}').actors?.some(a=>a.id>0&&a.gymInvite&&!a.walking&&a.gymActivity);},180000);check("context invite preserves actual NPC activity",JSON.parse((await canvas()).expansionDoors).stats.closedCrossings===0);await capture("gym-partner");
 }
 check("isolated only, no page or external requests",!errors.length&&!outside.length,{errors,outside,documentRequests});
 proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;proof.last=await canvas();proof.lastInput=await page.evaluate(()=>window.testCardTouches);console.error(e);process.exitCode=1;try{await capture("failure");}catch{}}
finally{proof.ended=new Date().toISOString();fs.writeFileSync(path.join(out,"minimal-"+scope+"-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks,images,errors,outside,failure:proof.failure}));await browser.close();child.stdin.end();}
