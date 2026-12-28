// Real native input against the actual OfficeScene renderer in the isolated
// fixture. Fixed simulation clock during camera-only tests, not fixed pose.
import assert from "node:assert/strict";
import fs from "node:fs";import path from "node:path";
import {chromium} from "playwright";
import {fixtureTransport} from "./fixture-transport.mjs";
const root=path.join(import.meta.dirname,process.env.AUDIT_OUT||"out"),ev=path.join(root,"evidence");
const sha=fs.readFileSync(path.join(ev,"product-sha.txt"),"utf8").trim();
assert.equal(sha,process.env.PRODUCT_SHA);
const mobile=process.env.DEVICE==="phone",device=mobile?"phone":"desktop",viewport=mobile?{width:390,height:844}:{width:1366,height:768},checks=[],trace=[],errors=[];
const baseline=process.env.EXPECT_BASELINE==="1";
const transport=await fixtureTransport(path.join(root,"site")),browser=await chromium.launch({headless:true,args:transport.args,executablePath:process.env.CHROMIUM_EXECUTABLE});
const ctx=await browser.newContext({viewport,deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile});
await transport.route(ctx);
await ctx.addInitScript(()=>{
 window.__crossingEncounterCalls=[];window.__Y2_CLEAR_STAIRS=true;window.__Y2_STAIR_IDLE_OFFICE=true;
 let audit;Object.defineProperty(window,"__y2Audit",{configurable:true,get:()=>audit,set(v){audit=v;v.setClockReplay([]);}});
 if(sessionStorage.getItem("full-orbit-seeded"))return;
 sessionStorage.setItem("full-orbit-seeded","1");
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot=(x,y,z,yaw)=>({x,y,z,yaw,status:"idle",action:"stand",dest:null,walking:false});
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"god",viewVersion:4,controlledId:0,controlledManual:true,god:{x:0,y:3.8,z:0,yaw:.687,el:.56,dist:25,focus:"all"},peopleById:{0:spot(.1,0,4.3,Math.PI),2:spot(-3.46,3.8,-3.29,0)}}));
});
const page=await ctx.newPage(),cdp=mobile?await ctx.newCDPSession(page):null;
page.on("pageerror",e=>errors.push(String(e)));page.on("crash",()=>errors.push("crash"));
const summary=()=>page.evaluate(()=>window.__y2Audit.summary());
const pose=s=>JSON.parse(s.dataset.manualCameraPose),angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a)),distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const check=(name,ok,details={})=>{checks.push({name,ok:!!ok,details});console.log(ok?"PASS":"FAIL",name,JSON.stringify(details).slice(0,1000));};
async function ready(){
 await page.waitForFunction(()=>{const a=window.__y2Audit?.summary();return a?.dataset.worldReady==="true"&&a.dataset.roleModels==="7"&&a.calls>0},undefined,{timeout:180000});
}
async function nextFrame(old){await page.waitForFunction(n=>(window.__y2Audit?.summary()?.frame??0)>n,old,{timeout:45000});}
const show=async name=>{
 // Keep key compositor captures; no oversampling slow software GL.
 if(["start","top","bottom","return","bottom-restored","floor"].includes(name))
   await page.screenshot({path:path.join(ev,device+"-god-orbit-"+name+".png"),timeout:120000});
};
async function grabDirection(dx,dy){
 const mark=await page.evaluate(()=>window.__y2Audit.godGrabLandmark());assert.ok(mark,"real static landmark in front of pivot");
 const next=await drag(dx,dy);
 const after=await page.evaluate(point=>window.__y2Audit.godGrabProjection(point),mark.point);
 const sx=after.x-mark.screen.x,sy=after.y-mark.screen.y;
 const delta=dx?sx:sy,want=dx||dy;
 check("native grab direction "+(dx>0?"right":dx<0?"left":dy>0?"down":"up"),delta*want>0&&Math.abs(delta)>.15,{mark,dx,dy,after,sx,sy,pose:pose(next)});
 return next;
}
async function drag(dx,dy,pan=false,pinch=false){
 const before=await summary();
 const point=await page.evaluate(({dx,dy,pan,pinch,mobile})=>{
   const canvas=document.querySelector("canvas");
   const w=innerWidth,h=innerHeight,spacing=mobile&&(pan||pinch)?56:0;
   const lx=Math.max(15,-dx+15),hx=Math.min(w-15-spacing,w-dx-15-spacing);
   const ly=Math.max(20,-dy+20),hy=Math.min(h-20,h-dy-20);
   for(let y=ly;y<=hy;y+=12)for(let x=lx;x<=hx;x+=12){
     if([0,.5,1].every(t=>[0,spacing].every(off=>document.elementFromPoint(x+dx*t+off,y+dy*t)===canvas)))return{x,y};
   }return null;
 },{dx,dy,pan,pinch,mobile});
 assert.ok(point,"unobstructed native drag");
 const {x,y}=point;
 if(mobile){
   const points=(t)=>pinch?[{x:x-dx*t,y,id:0},{x:x+56+dx*t,y,id:1}]:pan?[{x:x+dx*t,y:y+dy*t,id:0},{x:x+56+dx*t,y:y+dy*t,id:1}]:[{x:x+dx*t,y:y+dy*t,id:0}];
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(0)});
   // Single full movement: no initial slop lost to multiple tiny events.
   await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(1)});
   await page.waitForTimeout(60);
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
 }else{
   await page.mouse.move(x,y);await page.mouse.down({button:pan?"right":"left"});
   await page.mouse.move(x+dx,y+dy);await page.mouse.up({button:pan?"right":"left"});
 }
 await nextFrame(before.frame);return summary();
}
let code=0;
try{
 await page.goto(transport.url+"/?y2Perf=1",{waitUntil:"domcontentloaded"});await ready();
 let s=await summary(),initial=pose(s);
 assert.equal(initial.mode,"god");await show("start");
 const a=await drag(100,0);check("primary drag rotates without pan",Math.abs(angle(initial.yaw,pose(a).yaw))>.25&&distance(initial.target,pose(a).target)<1e-8,{before:initial,after:pose(a)});
 if(baseline){assert.ok(checks.every(x=>x.ok));}
 s=a;
 // A real world point, not just the model's yaw/pitch counter, must move
 // with the finger in each screen direction. Opposite input pairs cancel.
 for(const [dx,dy] of [[28,0],[-28,0],[0,28],[0,-28]])s=await grabDirection(dx,dy);
 let yaw=angle(initial.yaw,pose(s).yaw);
 for(let i=0;i<18&&Math.abs(yaw)<Math.PI*2-.015;i++){
   const prev=s;const dx=Math.min(mobile?240:420,Math.ceil((Math.PI*2-Math.abs(yaw))/.0052));
   s=await drag(Math.max(8,dx),0);
   yaw+=angle(pose(prev).yaw,pose(s).yaw);
 }
 check("native complete horizontal 360",Math.abs(yaw)>=Math.PI*2-.015,{degrees:yaw*180/Math.PI});
 const upright=pose(s);let pitch=0,minY=Infinity,maxY=-Infinity,minDot=1;
 const stage=[{label:"top",delta:Math.PI/2-upright.elevation},{label:"inverted",delta:Math.PI-upright.elevation},{label:"bottom",delta:3*Math.PI/2-upright.elevation},{label:"return",delta:2*Math.PI}];
 for(const target of stage){
   let tries=0;
   while(pitch<target.delta-.028&&tries++<18){
     const prev=s,b=pose(prev);const dy=Math.min(280,Math.max(8,Math.round((target.delta-pitch)/.0038)));
     s=await drag(0,dy);const p=pose(s);
     pitch+=angle(b.elevation,p.elevation);
     minY=Math.min(minY,s.camera.position[1]);maxY=Math.max(maxY,s.camera.position[1]);
     const qdot=Math.abs(prev.camera.q.reduce((v,x,i)=>v+x*s.camera.q[i],0));
     minDot=Math.min(minDot,qdot);trace.push({stage:target.label,pitch,p,camera:s.camera,qdot});
     assert.ok(distance(p.target,upright.target)<1e-8&&p.distance===upright.distance&&p.zoomDistance===upright.zoomDistance&&p.fov===upright.fov);
   }
   check("vertical "+target.label+" native input reaches angle",Math.abs(pitch-target.delta)<.045,{pitch,desired:target.delta,position:s.camera.position,under:s.dataset.godUnderView});
   await show(target.label);
   if(target.label==="inverted"){
     for(const [dx,dy] of [[22,0],[-22,0],[0,22],[0,-22]])s=await grabDirection(dx,dy);
   }
   if(target.label==="bottom")check("underneath actual camera without changing fixed zoom",s.camera.position[1]<-15&&s.dataset.godUnderView==="true",{camera:s.camera});
 }
 check("pitch completes full 360 at fixed target/FOV/distance",Math.abs(pitch-2*Math.PI)<.05&&minY<-15&&maxY>25&&s.dataset.godUnderView==="false",{degrees:pitch*180/Math.PI,minY,maxY,minDot});
 const p0=pose(s),afterPan=pose(await drag(40,24,true));check("native pan changes target only",distance(p0.target,afterPan.target)>.05&&p0.yaw===afterPan.yaw&&p0.elevation===afterPan.elevation&&p0.distance===afterPan.distance,{before:p0,after:afterPan});
 let z;
 if(mobile)z=pose(await drag(22,0,false,true));
 else{const before=await summary();await page.mouse.wheel(0,-160);await nextFrame(before.frame);z=pose(await summary());}
 check("wheel/pinch changes zoom without orbit",z.zoomDistance<afterPan.zoomDistance&&distance(z.target,afterPan.target)<1e-8&&z.elevation===afterPan.elevation&&z.yaw===afterPan.yaw,{before:afterPan,after:z});
 const floorBtn=page.getByRole("button",{name:"只看1F",exact:true});
 const settings=page.getByRole("button",{name:"场景设置",exact:true});
 if(mobile){await settings.tap();await floorBtn.tap();await settings.tap();}else{await settings.click();await floorBtn.click();await settings.click();}
 await page.waitForFunction(()=>window.__y2Audit?.summary()?.dataset.godFocus==="0",{},{timeout:30000});
 const floor=await summary();
 check("1F control remains usable",Math.abs(angle(z.yaw,pose(floor).yaw))<1e-7&&z.elevation===pose(floor).elevation&&z.zoomDistance===pose(floor).zoomDistance,{after:pose(floor),focus:floor.dataset.godFocus});
 await show("floor");
 // Perform the persistence gate independently after the full orbit.
 // The original 30s DOMContentLoaded deadline failed on old software GL;
 // measure actual reload and wait for real world-ready, not a mocked mark.
 const saved=pose(await summary()),t=Date.now();
 await page.reload({waitUntil:"commit",timeout:180000});await ready();s=await summary();
 const reloadMs=Date.now()-t;
 check("camera and selected floor survive real reload",distance(pose(s).target,saved.target)<.001&&Math.abs(angle(saved.elevation,pose(s).elevation))<.005&&Math.abs(angle(saved.yaw,pose(s).yaw))<.005&&pose(s).zoomDistance===saved.zoomDistance&&s.dataset.godFocus==="0",{saved,restored:pose(s),reloadMs,focus:s.dataset.godFocus});
 await show("bottom-restored");
 check("no browser errors/no real employee RPC",errors.length===0&&(await page.evaluate(()=>window.__crossingEncounterCalls.length))===0,{errors});
 if(checks.some(x=>!x.ok))code=1;
}catch(e){code=1;errors.push(e.stack);console.error(e);}
finally{fs.writeFileSync(path.join(ev,device+"-god-orbit.json"),JSON.stringify({sha,device,transport:transport.kind,checks,trace,errors,code},null,2));await cdp?.detach();await browser.close();await transport.close();process.exitCode=code;}
