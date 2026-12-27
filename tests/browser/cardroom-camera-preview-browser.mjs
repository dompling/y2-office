import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";
const out=path.resolve(process.argv[2]),form=process.argv[3]??"pc",phone=form==="phone";
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const started=new Date().toISOString(),errors=[],outside=[],checks=[],images=[];
const browser=await chromium.launch({headless:true,args:[...packagedChromium.args,"--disable-dev-shm-usage","--enable-unsafe-swiftshader"],executablePath:process.env.CHROMIUM_EXECUTABLE??await packagedChromium.executablePath()});
const ctx=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1});
const mime={".html":"text/html",".js":"text/javascript",".glb":"application/octet-stream"};
await ctx.route("**/*",async r=>{
 const u=new URL(r.request().url());if(u.protocol==="data:"||u.protocol==="blob:")return r.continue();
 if(u.origin!=="https://fixture.test"){outside.push(u.href);return r.abort();}
 const f=path.resolve(out,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));
 if(!f.startsWith(out+path.sep)||!fs.existsSync(f)){errors.push("404 "+u.pathname);return r.fulfill({status:404});}
 return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"});
});
const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const get=()=>page.evaluate(()=>window.__tableCameraProof);
const check=(name,passed,detail)=>{checks.push({name,passed:!!passed,detail});assert.ok(passed, name);};
const shot=async name=>{
 const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
 const p=path.join(out,"table-"+form+"-"+name+".png"),b=Buffer.from(r.data,"base64");assert.ok(b.length>5000);fs.writeFileSync(p,b);
 images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});
};
let prior,proof={};
try{
 await page.goto("https://fixture.test/",{waitUntil:"domcontentloaded",timeout:60000});
 await page.waitForFunction(()=>document.documentElement.dataset.ready==="true"||window.__tableError,undefined,{timeout:90000});
 prior=await get();check("actual rendered prior view",prior&&!prior.active,prior?.viewport);await shot("before");
 for(const [game,seatCount,privateCount,publicCount,button] of [["poker",6,2,5,"#poker"],["mahjong",4,14,6,"#mahjong"]]){
   await page.locator(button).click({timeout:30000});
   await page.waitForFunction(n=>window.__tableCameraProof?.active&&window.__tableCameraProof?.game===n,game,{timeout:60000});
   const fixed=await get();
   check(game+" actual seated rigs and readable card rows",fixed.actualSeated===seatCount&&fixed.privateFaces.length===privateCount&&fixed.publicFaces.length===publicCount,{seated:fixed.actualSeated,scale:fixed.pose.pixelsPerMetre,private:fixed.privateFaces,public:fixed.publicFaces});
   const cards=await page.evaluate(()=>Array.from(document.querySelectorAll("#panel .face")).map(n=>{const r=n.getBoundingClientRect();return {text:n.textContent,w:r.width,h:r.height,x:r.x,y:r.y,font:parseFloat(getComputedStyle(n).fontSize)};}));
   check(game+" card labels in viewport",cards.every(v=>v.x>=0&&v.y>=0&&v.x+v.w<=viewport.width+.1&&v.y+v.h<=viewport.height+.1&&v.font>=14),cards);
   await shot(game);
   if(phone){
     await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:120,y:300,id:1}]});
     await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:175,y:355,id:1}]});
     await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
     await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:105,y:310,id:1},{x:235,y:310,id:2}]});
     await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:70,y:310,id:1},{x:265,y:310,id:2}]});
     await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   }else{
     await page.mouse.move(450,320);await page.mouse.down();await page.mouse.move(560,390,{steps:2});await page.mouse.up();
     await page.mouse.wheel(0,300);
   }
   await page.evaluate(()=>{window.__tableBlockInput("follow");window.__tableBlockInput("walk");window.__tableBlockInput("reset");});
   const after=await get(),kind=phone?"pinch":"wheel";
   check(game+" actual drag and "+kind+" do not move rendered camera",JSON.stringify(after.cameraPosition)===JSON.stringify(fixed.cameraPosition)&&JSON.stringify(after.cameraQuaternion)===JSON.stringify(fixed.cameraQuaternion)&&JSON.stringify(after.pose)===JSON.stringify(fixed.pose)&&after.blocks.drag>(fixed.blocks.drag??0)&&after.blocks[kind]>(fixed.blocks[kind]??0),after.blocks);
   proof[game]={fixed,after,cards};
   await page.locator("#leave").click({timeout:30000});
   const restored=await get();
   check(game+" exit returns exact prior camera",!restored.active&&JSON.stringify(restored.cameraPosition)===JSON.stringify(prior.cameraPosition)&&JSON.stringify(restored.cameraQuaternion)===JSON.stringify(prior.cameraQuaternion)&&JSON.stringify(restored.restore)===JSON.stringify(prior.before),restored.restore);
 }
 await shot("restored");
 check("no runtime errors or external requests",!errors.length&&!outside.length,{errors,outside});
}catch(e){proof.failure=String(e);console.error(e);process.exitCode=1;}
finally{
 let result={form,viewport,started,ended:new Date().toISOString(),checks,images,errors,outside,proof,passed:!proof.failure};
 fs.writeFileSync(path.join(out,"table-"+form+".json"),JSON.stringify(result,null,2));console.log(JSON.stringify({form,passed:result.passed,checks:checks.map(x=>({name:x.name,passed:x.passed})),images,failure:proof.failure,errors,outside}).slice(0,4500));await browser.close();
}
