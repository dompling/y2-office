import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {PerspectiveCamera,Vector3} from "three";
const out=path.resolve(process.argv[2]??"/tmp/y2-expansion-preview"),kind=process.argv[3]??"draft",form=process.argv[4]??"pc";
const viewport=form==="phone"?{width:390,height:844}:{width:1366,height:768};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const ctx=await browser.newContext({viewport,isMobile:form==="phone",hasTouch:form==="phone",deviceScaleFactor:form==="phone"?2:1});
const errors=[],outside=[],records=[],proof={kind,form,started:new Date().toISOString(),viewport,errors,outside,records};
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".glb":"application/octet-stream",".gz":"application/octet-stream",".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp"};
await ctx.route("**/*",async r=>{
 const u=new URL(r.request().url());if(u.protocol==="data:"||u.protocol==="blob:")return r.continue();
 if(u.origin!=="https://fixture.test"){outside.push(u.href);return r.abort();}
 const f=path.resolve(out,"."+decodeURIComponent(u.pathname));
 if(!f.startsWith(out+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){errors.push("404 "+u.pathname);return r.fulfill({status:404});}
 records.push({path:u.pathname,bytes:fs.statSync(f).size});return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"});
});
if(kind==="runtime")await ctx.addInitScript(()=>{
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot={x:0,y:0,z:5.55,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"god",viewVersion:4,controlledId:0,controlledManual:true,god:{x:0,y:0,z:8,yaw:0,el:1.05,dist:24,focus:"0"},peopleById:{0:spot}}));
});
const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const capture=async(label)=>{
 const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
 const p=path.join(out,kind+"-"+form+"-"+label+".png"),b=Buffer.from(r.data,"base64");assert.ok(b.length>5000);
 fs.writeFileSync(p,b);return {file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length};
};
const active=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
async function waitRevision(rev){
 await page.waitForFunction(n=>Array.from(document.querySelectorAll("canvas")).some(c=>!c.closest('[aria-hidden="true"]')&&c.dataset.expansionRevision===String(n)&&c.dataset.worldReady==="true"),rev,{timeout:180000});
 return active();
}
try{
 await page.goto("https://fixture.test/"+kind+".html",{waitUntil:"domcontentloaded",timeout:60000});
 if(kind==="draft"){
   await page.waitForFunction(()=>window.__expansionPreview||window.__expansionError,undefined,{timeout:90000});
   proof.data=await page.evaluate(()=>window.__expansionPreview??{error:window.__expansionError});
   assert.equal(proof.data.valid,true);assert.equal(proof.data.stats.reachable,10);assert.ok(proof.data.proof.after.every(n=>n===0));
   proof.screenshot=await capture("actual");
 }else{
   proof.base=await waitRevision(1);assert.equal(proof.base.expansionSeats,"10");
   proof.screenshot=await capture("staged-active");
   if(process.env.EXPANSION_WALK==="1"){
     const boss=async()=>{const d=await active();return JSON.parse(d.npcMotion??"{}").actors?.find(a=>a.id===0);};
     const pose=JSON.parse(proof.base.manualCameraPose),rect=await page.locator("canvas:visible").first().boundingBox();
     const cam=new PerspectiveCamera(pose.fov,rect.width/rect.height,.05,1000);cam.position.set(...pose.position);cam.lookAt(new Vector3(...pose.target));cam.updateMatrixWorld(true);
     const xy=(p)=>{const v=new Vector3(...p).project(cam);return {x:rect.x+(v.x+1)*rect.width/2,y:rect.y+(1-v.y)*rect.height/2};};
     const tap=async p=>{if(form==="phone")await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);};
     const target=xy([0,.02,8.7]);proof.walk={before:await boss(),screen:target,goal:[0,0,8.7]};
     await tap(target);
     await page.waitForFunction(()=>{const a=JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.find(a=>a.id===0);return a&&Math.abs(a.position[2]-8.7)<.4&&Math.abs(a.position[0])<.4;},undefined,{timeout:60000});
     proof.walk.after=await boss();proof.walk.screenshot=await capture("walked-through-door");
     const st=xy([1.5,.40,10.9]);proof.seat={screen:st};await tap(st);
     await page.waitForFunction(()=>{const a=JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.find(a=>a.id===0);return a?.dest==="annex-seat-mahjong-w"&&a.action==="rest"&&!a.walking;},undefined,{timeout:60000});
     proof.seat.after=await boss();proof.seat.screenshot=await capture("sat-at-table");
   }
   if(process.env.EXPANSION_RELOAD==="1"){
     await page.evaluate(()=>window.__expansionFixture(2));proof.moved=await waitRevision(2);proof.movedScreenshot=await capture("new-revision");
     await page.evaluate(()=>window.__expansionFixture(3));proof.rolledBack=await waitRevision(3);assert.equal(proof.rolledBack.expansionSeats,undefined);proof.rollbackScreenshot=await capture("rolled-back");
   }
 }
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 proof.passed=true;
}catch(e){proof.passed=false;proof.failure=String(e);try{proof.last=await active();proof.body=await page.locator("body").innerText({timeout:2000});}catch{}console.error(e);process.exitCode=1;}
finally{
 proof.ended=new Date().toISOString();fs.writeFileSync(path.join(out,kind+"-"+form+".json"),JSON.stringify(proof,null,2));
 console.log(JSON.stringify({passed:proof.passed,kind,form,started:proof.started,ended:proof.ended,data:proof.data??proof.base,errors,screenshot:proof.screenshot,failure:proof.failure},null,2).slice(0,6000));
 await browser.close();
}
