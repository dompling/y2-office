// Actual OfficeScene rendered, native input only. Restore a legal middle tread
// and freeze elapsed simulation ticks to isolate display/picking (no pose
// setters, no geometry edits). /fixture transport explicitly isolated.
import assert from "node:assert/strict";
import fs from "node:fs";import path from "node:path";
import {chromium} from "playwright";
import {fixtureTransport} from "./fixture-transport.mjs";
const out=path.join(import.meta.dirname,process.env.AUDIT_OUT||"out"),site=path.join(out,"site"),ev=path.join(out,"evidence");
const pin=fs.readFileSync(path.join(ev,"product-sha.txt"),"utf8").trim();assert.equal(pin,process.env.PRODUCT_SHA);
const kind=process.env.DEVICE||"desktop",mobile=kind!=="desktop",viewport=kind==="small"?{width:320,height:568}:mobile?{width:390,height:844}:{width:1366,height:768};
const baseline=process.env.EXPECT_BASELINE==="1",checks=[],errors=[],external=[],records={};
const transport=await fixtureTransport(site),browser=await chromium.launch({headless:true,args:transport.args,executablePath:process.env.CHROMIUM_EXECUTABLE});
const ctx=await browser.newContext({viewport,deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,reducedMotion:"no-preference"});
await transport.route(ctx);
await ctx.addInitScript(()=>{
 let audit;Object.defineProperty(window,"__y2Audit",{configurable:true,get:()=>audit,set(v){audit=v;v.setClockReplay([]);}});
 window.__crossingEncounterCalls=[];window.__Y2_CLEAR_STAIRS=true;window.__Y2_STAIR_IDLE_OFFICE=true;
 if(sessionStorage.getItem("god-floor-seeded"))return;sessionStorage.setItem("god-floor-seeded","1");
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot=(x,y,z,yaw)=>({x,y,z,yaw,status:"idle",action:"stand",dest:null,walking:false});
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"god",viewVersion:4,controlledId:0,controlledManual:true,god:{x:0,y:3.8,z:0,yaw:.687,el:.56,dist:25,focus:"all"},peopleById:{0:spot(6.69,1.9,.93525,Math.PI),2:spot(-3.46,3.8,-3.29,0)}}));
 localStorage.setItem("y2-office-positions-v3-qingyu-island",JSON.stringify({at:Date.now(),viewMode:"god",viewVersion:4,controlledId:2,controlledManual:true,god:{x:0,y:1.9,z:0,yaw:.687,el:.64,dist:35,focus:"all"},peopleById:{0:spot(-.1,0,-3,Math.PI),2:spot(-.1,0,-3,Math.PI)}}));
});
const page=await ctx.newPage();page.on("pageerror",e=>errors.push(String(e)));page.on("crash",()=>errors.push("crash"));
page.on("response",r=>{if(r.status()>=400)errors.push("HTTP "+r.status()+" "+r.url());});
page.on("request",r=>{if(!r.url().startsWith(transport.url))external.push(r.url());});
const click=l=>mobile?l.tap():l.click(),btn=n=>page.getByRole("button",{name:n,exact:true});
const summary=()=>page.evaluate(()=>window.__y2Audit.summary());
const pose=s=>JSON.parse(s.dataset.manualCameraPose);
const groups=s=>Object.fromEntries(JSON.parse(s.dataset.bundleVisibleGroups||"[]").map(x=>[x.id,x.visible]));
const person=(s,id=0)=>s.roles.find(a=>a.id===id);
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const check=(label,ok,detail={})=>{checks.push({label,ok:!!ok,detail});console.log(ok?"PASS":"FAIL",label,JSON.stringify(detail).slice(0,900));};
const screen=n=>page.screenshot({path:path.join(ev,kind+"-god-floor-"+(baseline?"baseline":"candidate")+"-"+n+".png"),timeout:120000});
async function ready(map){
 await page.waitForFunction(map=>{const a=window.__y2Audit?.summary();return a?.dataset?.mapPlugin===map&&a.dataset.worldReady==="true"&&a.dataset.roleModels==="7"&&a.calls>0&&a.roles.every(x=>x.loaded);},map,{timeout:120000});
}
async function gear(open){
 const b=btn("场景设置");
 if((await b.getAttribute("aria-expanded")==="true")!==open)await click(b);
}
async function settle(){
 await page.waitForFunction(()=>{const a=window.__y2Audit?.summary();const t=JSON.parse(a?.dataset.cameraTransition||"null");return a&&(!t||t.kind==="none");},undefined,{timeout:20000});
}
async function selectFloor(f){
 const b=btn(f==="all"?"显示双层全屋":"只看"+(Number(f)+1)+"F");
 if(!await b.isVisible())await gear(true);
 const before=await summary();
 await click(b);await settle();
 await page.waitForFunction(({f,frame})=>{const a=window.__y2Audit?.summary();return a&&a.dataset.godFocus===f&&a.frame>frame;},{f,frame:before.frame},{timeout:20000});
 await gear(false);
 return summary();
}
let code=0;
try{
 await page.goto(transport.url+"/?y2Perf=1",{waitUntil:"domcontentloaded"});await ready("y2-office");
 const initial=await summary();records.initial=initial;assert.equal(pose(initial).mode,"god");assert.ok(distance(person(initial).position,[6.69,1.9,.93525])<.08,"actual legal mid tread restore");
 check("all floors and actual independent stair root initially visible",groups(initial).ground>0&&groups(initial).upper>0&&groups(initial).stairs>0&&person(initial).visible,{groups:groups(initial),actor:person(initial)});
 await screen("all");
 check("floor controls hidden when gear closed",!await btn("只看1F").isVisible()&&!await btn("只看2F").isVisible(),{gear:await btn("场景设置").getAttribute("aria-expanded")});
 await gear(true);check("floor choices visible inside gear",await btn("只看1F").isVisible()&&await btn("只看2F").isVisible()&&await btn("显示双层全屋").isVisible());await gear(false);
 const one=await selectFloor("0");records.one=one;const G1=groups(one),p1=pose(one),p0=pose(initial);
 check("1F actual root isolation preserves stair root and hides upper floor",G1.ground>0&&G1.upper===0&&G1.stairs>0,{groups:G1});
 check("1F ordinary layer switch centers vertical target while retaining user yaw/pan/zoom",Math.abs(p1.target[1]-1.9)<.015&&Math.abs(p1.target[0]-p0.target[0])<1e-7&&Math.abs(p1.target[2]-p0.target[2])<1e-7&&Math.abs(angle(p1.yaw,p0.yaw))<1e-7&&p1.zoomDistance===p0.zoomDistance,{before:p0,after:p1});
 check("real character on middle tread is visibly rendered from lower-floor observation",person(one).visible&&distance(person(one).position,person(initial).position)<.04,{actor:person(one)});
 await screen("one");
 const two=await selectFloor("1");records.two=two;const G2=groups(two),p2=pose(two);
 check("2F actual root isolation preserves stairs and hides ground floor",G2.ground===0&&G2.upper>0&&G2.stairs>0,{groups:G2});
 check("2F ordinary layer switch centers vertical target while retaining original yaw/pan/zoom",Math.abs(p2.target[1]-5.7)<.015&&Math.abs(p2.target[0]-p0.target[0])<1e-7&&Math.abs(p2.target[2]-p0.target[2])<1e-7&&Math.abs(angle(p2.yaw,p0.yaw))<1e-7&&p2.zoomDistance===p0.zoomDistance,{before:p0,after:p2});
 check("same actual middle tread character remains visibly rendered from upper-floor observation",person(two).visible&&distance(person(two).position,person(initial).position)<.04,{actor:person(two)});
 await screen("two");
 const all=await selectFloor("all");records.all=all;const G=groups(all);
 check("all restores actual both floor roots and independent stairs",G.ground>0&&G.upper>0&&G.stairs>0&&person(all).visible,{groups:G,pose:pose(all)});
 if(!baseline){
  await gear(true);const dimensions=await Promise.all(["只看1F","只看2F","显示双层全屋","适配当前楼层","定位人物所在层"].map(async n=>({name:n,...await btn(n).boundingBox()})));
  check("all five direct floor controls retain 44px targets inside viewport",dimensions.every(r=>r.width>=43.9&&r.height>=43.9&&r.x>=0&&r.y>=0&&r.x+r.width<=viewport.width&&r.y+r.height<=viewport.height),{dimensions});
  const label=await page.getByTestId("actor-floor").evaluate(e=>({text:e.textContent,color:getComputedStyle(e).color,bg:getComputedStyle(e.parentElement).backgroundColor}));
  check("active floor and stair status are explicitly readable on dark HUD",label.text.includes("全屋")&&label.text.includes("楼梯中")&&label.color==="rgb(255, 245, 223)",label);
  await gear(false);
  // Retain actual off-centre pan and actual hand-chosen distance when
  // changing floors, not just an untouched default centre and distance.
  const gestureY=Math.floor(viewport.height*.43),gestureBefore=pose(await summary());
  if(mobile){
   const cdp=await ctx.newCDPSession(page);
   const start=[{x:56,y:gestureY,id:0},{x:120,y:gestureY,id:1}];
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:start});
   for(let j=1;j<=4;j++){await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:56+j*8,y:gestureY,id:0},{x:120+j*8,y:gestureY,id:1}]});await page.waitForTimeout(30);}
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:65,y:gestureY,id:0},{x:135,y:gestureY,id:1}]});
   for(let j=1;j<=4;j++){await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:65-j*5,y:gestureY,id:0},{x:135+j*5,y:gestureY,id:1}]});await page.waitForTimeout(30);}
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await cdp.detach();
  }else{
   await page.mouse.move(400,gestureY);await page.mouse.down({button:"right"});await page.mouse.move(440,gestureY,{steps:6});await page.mouse.up({button:"right"});
   await page.mouse.wheel(0,-130);
  }
  await page.waitForTimeout(180);
  const edited=pose(await summary()),editedOne=pose(await selectFloor("0")),editedTwo=pose(await selectFloor("1"));
  const sameXZ=p=>Math.hypot(p.target[0]-edited.target[0],p.target[2]-edited.target[2])<1e-8;
  check("native pan and zoom really change world pose and both layer switches retain user settings",Math.hypot(edited.target[0]-gestureBefore.target[0],edited.target[2]-gestureBefore.target[2])>.03&&Math.abs(edited.zoomDistance-gestureBefore.zoomDistance)>.05&&[editedOne,editedTwo].every(p=>sameXZ(p)&&p.zoomDistance===edited.zoomDistance&&p.distance===edited.distance&&p.yaw===edited.yaw&&p.elevation===edited.elevation),{before:gestureBefore,edited,one:editedOne,two:editedTwo});
  // Rapid requested layers must settle to the final state without stale
  // mask; physical meshes and saved displayed state agree after cut.
  for(let i=0;i<8;i++)await click(btn(i%2?"只看1F":"只看2F"));
  await settle();const rapid=await summary(),tr=JSON.parse(rapid.dataset.cameraTransition);
  check("rapid floor switching leaves exact final layer, no stale cover and real root agreement",rapid.dataset.godFocus==="0"&&rapid.dataset.godRequestedFocus==="0"&&tr.kind==="none"&&tr.opacity===0&&groups(rapid).ground>0&&groups(rapid).upper===0,{focus:rapid.dataset.godFocus,requested:rapid.dataset.godRequestedFocus,tr,groups:groups(rapid)});
  const rotation=async direction=>{
   let swept=0;const trace=[];
   const cdp=mobile?await ctx.newCDPSession(page):null;
   const travel=mobile?Math.min(140,viewport.width-156):Math.min(480,viewport.width-160);
   const x0=direction>0?travel+65:65,x1=direction>0?65:travel+65;
   const top=await page.evaluate(({x0,x1,mobile})=>{
    const canvas=document.querySelector("canvas");const h=innerHeight;
    for(const ratio of [.51,.56,.44,.37,.29,.65,.72]){
      const y=Math.round(h*ratio);
      if([x0,x1].every(x=>document.elementFromPoint(x,y)===canvas&&(!mobile||document.elementFromPoint(x,y+38)===canvas)))return y;
    }
    throw Error("no native unobstructed rotation path");
   },{x0,x1,mobile});
   const tries=Math.ceil(2*Math.PI/(travel*.0052))+4;
   for(let i=0;i<tries;i++){
    const a=pose(await summary());
    if(mobile){
     const points=x=>[{x,y:top,id:0}];
     await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(x0)});
     for(let j=1;j<=4;j++){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(x0+(x1-x0)*j/4)});await page.waitForTimeout(30);
     }
     await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }else{await page.mouse.move(x0,top);await page.mouse.down();await page.mouse.move(x1,top,{steps:8});await page.mouse.up();}
    // Read actual runtime pose after native events, not the input sum.
    await page.waitForTimeout(80);
    const b=pose(await summary());const delta=angle(a.yaw,b.yaw);swept+=delta;trace.push({from:a.yaw,to:b.yaw,delta,swept});
    if(Math.abs(swept)>=2*Math.PI-.02)break;
   }
   await cdp?.detach();return {swept,trace};
  };
  // Explicit fitting uses the currently selected layer and real rendered projection.
  const fitted=[];
  for(const f of ["0","1","all"]){
   await selectFloor(f);const before=pose(await summary());
   await gear(true);await click(btn("适配当前楼层"));await gear(false);await settle();
   const after=pose(await summary());
   const b={x0:-7.76,x1:7.76,z0:-6.5,z1:6.5,y0:f==="all"?0:Number(f)*3.8,y1:f==="all"?7.6:(Number(f)+1)*3.8};
   const points=await page.evaluate(b=>window.__y2Audit.projectBounds(b),b);
   fitted.push({f,before,after,points});
   check("explicit fit captures selected "+f+" bounds at unchanged yaw/elevation",points.every(p=>Math.abs(p[0])<1&&Math.abs(p[1])<1&&Math.abs(p[2])<1)&&Math.abs(angle(before.yaw,after.yaw))<1e-7&&before.elevation===after.elevation,{f,after,points});
   await screen("fit-"+f);
  }
  records.fitted=fitted;
  const rotations=[];
  for(const direction of [1,-1]){
   const r=await rotation(direction);rotations.push(r);
   check("native existing God gesture completes full revolution direction "+direction,Math.abs(r.swept)>=2*Math.PI-.02&&Math.sign(r.swept)===direction,{swept:r.swept,segments:r.trace.length,trace:r.trace});
   await screen("turn-"+direction);
  }
  records.rotations=rotations;
  await selectFloor("0");
  const beforeSelection=await summary();
  await click(btn("夹具切换Hana"));await page.waitForTimeout(450);await settle();
  const selected=await summary();records.selected=selected;
  check("switching controlled person in God does not change user layer or camera",selected.dataset.godFocus==="0"&&distance(pose(selected).target,pose(beforeSelection).target)<1e-8&&pose(selected).yaw===pose(beforeSelection).yaw&&pose(selected).zoomDistance===pose(beforeSelection).zoomDistance,{before:pose(beforeSelection),after:pose(selected),floor:selected.dataset.controlledFloor});
  const target=person(selected,2);
  await gear(true);await click(btn("定位人物所在层"));await gear(false);await settle();
  const focused=await summary();records.focused=focused;
  check("explicit actor-layer location centers actual upstairs person and preserves angle/zoom",focused.dataset.godFocus==="1"&&person(focused,2).visible&&Math.hypot(pose(focused).target[0]-target.position[0],pose(focused).target[2]-target.position[2])<.08&&pose(focused).zoomDistance===pose(selected).zoomDistance&&pose(focused).yaw===pose(selected).yaw,{target,after:pose(focused),floor:focused.dataset.controlledFloor});
  await screen("actor-focus");
  // Re-select a real lower level and reload with its actual saved view.
  await selectFloor("0");await page.waitForTimeout(1200);
  const saved=await summary();
  await page.reload({waitUntil:"domcontentloaded"});await ready("y2-office");await settle();
  const restored=await summary();records.restored=restored;
  check("layer and hand-set view are restored for this map after reload",restored.dataset.godFocus==="0"&&distance(pose(restored).target,pose(saved).target)<.01&&Math.abs(angle(pose(restored).yaw,pose(saved).yaw))<.001&&pose(restored).zoomDistance===pose(saved).zoomDistance,{before:pose(saved),after:pose(restored),floor:restored.dataset.godFocus});
  // Native click on genuine visible lower-landing geometry; the actor was
  // restored from the staircase and must walk down without a floor jump.
  await gear(true);await click(btn("适配当前楼层"));await gear(false);await settle();
  const down=await page.evaluate(()=>window.__y2Audit.groundPoint(6.69,0,5.28,.82));records.downClick=down;
  if(down){
   await (mobile?page.touchscreen.tap(down.x,down.y):page.mouse.click(down.x,down.y));
   await page.evaluate(()=>window.__y2Audit.setClockReplay(Array(115).fill(100)));
   await page.waitForFunction(()=>window.__y2Audit.clockReplayResult()?.done,undefined,{timeout:120000});
   const landed=await summary();records.landed=landed;
   const replay=await page.evaluate(()=>window.__y2Audit.clockReplayResult());records.downReplay=replay;
   const trace=replay.trace.map(x=>x.position).filter(Boolean);
   const maxStep=trace.length>1?Math.max(...trace.slice(1).map((p,i)=>Math.abs(p[1]-trace[i][1]))):Infinity;
   check("real ground click walks middle tread to the lower landing with bounded vertical steps",person(landed).position[1]<.06&&person(landed).position[2]>4.55&&trace.length>10&&maxStep<=.19001,{landed:person(landed),maxStep,samples:trace.length});
   const upper=await selectFloor("1");
   check("landed lower-floor actor now hidden from upper observation; stairs remain",!person(upper).visible&&groups(upper).stairs>0,{actor:person(upper),groups:groups(upper)});
   await screen("landed");
  }else check("actual lower landing is pickable",false);
  await gear(true);await click(btn("切换地图插件"));await click(btn("切换到地图晴屿度假岛"));await ready("qingyu-island");await settle();
  const island=await summary();records.island=island;
  check("single-floor island has no irrelevant layer controls",!await btn("只看1F").isVisible()&&!await btn("定位人物所在层").isVisible(),{pose:pose(island)});
  const scan=await page.evaluate(()=>window.__y2Audit.islandGroundScan());records.islandScan=scan;
  const g=scan?.usable?.[0];if(g){
   const before=person(island).position;
   await (mobile?page.touchscreen.tap(g.x,g.y):page.mouse.click(g.x,g.y));
   await page.evaluate(()=>window.__y2Audit.setClockReplay(Array(45).fill(100)));
   await page.waitForFunction(()=>window.__y2Audit.clockReplayResult()?.done,undefined,{timeout:120000});
   const moved=await summary();records.islandMoved=moved;
   check("actual island God ground click moves actor on single-floor map",distance(before,person(moved).position)>.15,{before,after:person(moved).position,ground:g});
  }else check("actual island visible walkable pixel",false);
  await screen("island");
 }
 if(baseline){assert.ok(checks.some(c=>!c.ok),"expected genuine baseline regression");code=1;}
 else if(checks.some(c=>!c.ok))code=1;
 check("no browser crash/JS errors/nonfixture requests",errors.length===0&&external.length===0,{errors,external});
 if(!baseline&&checks.some(c=>!c.ok))code=1;
}catch(e){errors.push(String(e));check("execution",false,{e:String(e)});code=1;try{await screen("failure")}catch{}}
finally{fs.writeFileSync(path.join(ev,kind+"-god-floor-"+(baseline?"baseline":"candidate")+"-result.json"),JSON.stringify({pin,kind,viewport,baseline,checks,errors,external,records,transport:transport.kind},null,2));await ctx.close();await browser.close();await transport.close();}
process.exitCode=code;
