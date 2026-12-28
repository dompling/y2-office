import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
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
 const spot={x:0,y:0,z:5.55,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"boss",viewVersion:4,controlledId:0,controlledManual:true,peopleById:{0:spot}}));
});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",name);assert.ok(ok,name);};
const canvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const readRound=async()=>JSON.parse((await rpc("readCardroom",{})).content||"null");
const capture=async(name)=>{const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(r.data,"base64"),p=path.join(out,"cardroom-"+form+"-"+name+".png");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});};
const act=async(locator)=>{await locator.waitFor({state:"visible",timeout:120000});if(phone)await locator.tap({timeout:120000});else await locator.click({timeout:120000});};
const waitCanvas=(expr,timeout=120000)=>page.waitForFunction(expr,undefined,{timeout});
const waitForRound=async(predicate)=>{for(let i=0;i<80;i++){const r=await readRound();if(predicate(r))return r;await new Promise(r=>setTimeout(r,250));}throw Error("server round wait expired");};
try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});const p=await tool("preview");
 await rpc("approveExpansionPreview",{kind:"commit",base:p.base,targetRevision:2,digest:p.digest});await tool("commit",{base:1,requestId:"commit",digest:p.digest});
 await page.goto("https://fixture.test/live.html?cardroom=1",{waitUntil:"domcontentloaded",timeout:60000});
 await waitCanvas(()=>Array.from(document.querySelectorAll("canvas")).some(c=>!c.closest('[aria-hidden="true"]')&&c.dataset.expansionRevision==="2"&&c.dataset.worldReady==="true"),180000);
 check("active expansion rendered on initial open",(await canvas()).expansionSeats==="10",(await canvas()).expansionRevision);await capture("initial-guide");
 await act(page.getByRole("button",{name:"查看全屋",exact:true}));
 await waitCanvas(()=>{const c=Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'));return JSON.parse(c?.dataset.manualCameraPose??"{}").mode==="god"&&c?.dataset.godFocus==="all";});
 await page.waitForTimeout(500);
 const overview=JSON.parse((await canvas()).manualCameraPose);check("explicit whole house camera",overview.mode==="god"&&overview.target[2]>3,overview);await capture("whole-house");
 await act(page.getByRole("button",{name:"走到入口",exact:true}));
 await waitCanvas(()=>JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.some(a=>a.id===0&&Math.abs(a.position[2]-8.15)<.15&&Math.abs(a.position[0])<.15));
 check("actual route crosses doorway",JSON.parse((await canvas()).npcMotion).actors.find(a=>a.id===0).position[2]>6.7);await capture("entrance");
 for(const game of [phone?"mahjong":"poker",phone?"poker":"mahjong"]){
  await act(page.getByRole("button",{name:game==="poker"?"去德州桌":"去川麻桌",exact:true}));
  const prepare=page.locator('[data-testid="cardroom-prepare"][data-seat^="'+game+'-"]');await prepare.waitFor({state:"visible",timeout:120000});
  const before=JSON.parse((await canvas()).manualCameraPose);await act(prepare);
  const seating=await waitForRound(r=>r?.phase==="seating");check(game+" reserve real seats before deal",seating.gameView===null&&seating.seats.length===(game==="poker"?6:4),seating.seats);
  await page.getByTestId("cardroom-start").waitFor({state:"visible",timeout:120000});
  await page.waitForFunction(()=>!document.querySelector('[data-testid="cardroom-start"]')?.disabled,undefined,{timeout:180000});
  const seated=JSON.parse((await canvas()).cardroomSeating);check(game+" all real actors reached seat",seated.every(s=>s.at&&s.available),seated);await capture(game+"-seating");
  await act(page.getByTestId("cardroom-start"));
  let r=await waitForRound(r=>r?.phase==="playing"||r?.phase==="finished");
  await waitCanvas(()=>{const c=Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'));return !!c?.dataset.cardroomCamera;});
  const fixed=(await canvas()).cardroomCamera;check(game+" server dealt private hand and fixed table",r.gameView.hand.length>=2&&r.gameView.legal.length>0&&!!fixed,{phase:r.gameView.phase,own:r.gameView.hand.length});await capture(game+"-playing");
  const drag=async()=>{
  // Real pointer input on canvas, not a helper setting dataset.
  const cx=Math.round(viewport.width*.5),cy=Math.round(viewport.height*.43);
  if(phone){await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx,y:cy,id:1}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx+65,y:cy+35,id:1}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:cx-22,y:cy,id:11},{x:cx+22,y:cy,id:12}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:cx-50,y:cy,id:11},{x:cx+50,y:cy,id:12}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
  else{await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+120,cy+65,{steps:5});await page.mouse.up();await page.mouse.wheel(0,320);}
  await page.waitForTimeout(400);check(game+" drag/zoom leaves camera exact",(await canvas()).cardroomCamera===fixed);
  };
  let actions=0,first=true;
  while(r.phase==="playing"&&actions++<110){
   const prior=r.version,legal=r.gameView.legal;await page.locator('[data-testid="cardroom-hud"][data-round-version="'+prior+'"]').waitFor({state:"visible",timeout:30000});
   const action=legal.find(x=>x.kind==="hu")??(game==="poker"?legal.find(x=>x.kind==="call")??legal.find(x=>x.kind==="check")??legal[0]:legal.find(x=>x.kind==="discard")??legal.find(x=>x.kind==="pass")??legal[0]);
   assert.ok(action);
   const btn=action.kind==="discard"?page.getByTestId("cardroom-discard").filter({hasText:action.label.slice(2)}).first():page.locator('[data-action="'+action.kind+'"]').filter({hasText:action.label}).first();
   await act(btn);r=await waitForRound(x=>x?.version>prior);
   if(first){first=false;check(game+" actual action processed by server",r.version===prior+1,{action,version:r.version});await capture(game+"-action");await drag();}
  }
  check(game+" complete free round settled",r.phase==="finished"&&r.gameView.done,{actions,summary:r.gameView.summary});await capture(game+"-settled");
  await act(page.getByTestId("cardroom-leave"));await waitForRound(x=>x?.phase==="closed");
  await waitCanvas(()=>!Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.cardroomCamera);
  const after=JSON.parse((await canvas()).manualCameraPose);
  check(game+" leave restores original manual pose",JSON.stringify([after.position,after.target,after.fov,after.mode])===JSON.stringify([before.position,before.target,before.fov,before.mode]),{before,after});
  await page.waitForTimeout(350);await capture(game+"-left");
 }
 check("one document and no external calls/errors",documentRequests===1&&!errors.length&&!outside.length,{errors,outside,documentRequests});proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;proof.last=await canvas();proof.round=await readRound();proof.touches=await page.evaluate(()=>window.testCardTouches);console.error(e);process.exitCode=1;try{await capture("failure");}catch{}}
finally{proof.ended=new Date().toISOString();fs.writeFileSync(path.join(out,"cardroom-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks,images,errors,outside,failure:proof.failure}).slice(0,7000));await browser.close();child.stdin.end();}
