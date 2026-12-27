import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {chromium} from "playwright";
import packagedChromium from "@sparticuz/chromium";
import {PerspectiveCamera,Vector3} from "three";
const out=path.resolve(process.argv[2]),form=process.argv[3]??"pc",phone=form==="phone";
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const errors=[],outside=[],checks=[],images=[],calls=[],polls=[],proof={form,viewport,started:new Date().toISOString(),checks,images,errors,outside,calls,polls};
const child=spawn(process.env.BUN_EXECUTABLE??"bun",["tests/server/expansion-action-fixture.mjs","--stdio"],{cwd:path.resolve(import.meta.dirname,"../.."),stdio:["pipe","pipe","pipe"]});
let n=0,live=false;const pending=new Map();
const line=createInterface({input:child.stdout});line.on("line",text=>{
 try{const d=JSON.parse(text);if(d.ready){live=true;return;}const p=pending.get(d.id);if(!p)return;pending.delete(d.id);if(d.error)p.reject(Error(d.error));else p.resolve(d.result);}catch(e){errors.push(String(e));}
});
child.stderr.on("data",b=>errors.push("Bun fixture: "+String(b)));
const rpc=(action,args,role="owner")=>new Promise((resolve,reject)=>{
 const id=++n;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,action,args,role})+"\n");
});
for(let i=0;i<100&&!live;i++)await new Promise(r=>setTimeout(r,100));assert.ok(live,"actual Bun fixture process ready");
const call=async(action,args,role="owner")=>{const result=await rpc(action,args,role);calls.push({action,role,at:new Date().toISOString(),args,result});return result;};
const tool=async(tool,args={})=>JSON.parse((await call("expansionTool",{tool,argumentsJson:JSON.stringify({mapId:"y2-office",...args})})).resultJson);
const approve=(kind,p,targetRevision)=>call("approveExpansionPreview",{kind,base:p.base,targetRevision,digest:p.digest});
const browser=await chromium.launch({headless:true,args:[...packagedChromium.args,"--enable-unsafe-swiftshader"],executablePath:process.env.CHROMIUM_EXECUTABLE??await packagedChromium.executablePath()});
const ctx=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:phone?2:1});
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".gz":"application/octet-stream",".glb":"application/octet-stream",".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp"};
let documentRequests=0;
await ctx.route("**/*",async r=>{
 const u=new URL(r.request().url());if(u.protocol==="data:"||u.protocol==="blob:")return r.continue();
 if(u.origin!=="https://fixture.test"){outside.push(u.href);return r.abort();}
 if(u.pathname==="/fixture-read-active"){
  try{
   const args=r.request().postDataJSON(),res=await rpc("readActiveExpansion",args,"peer");
   polls.push({at:new Date().toISOString(),knownRevision:args.knownRevision,revision:res.revision,changed:res.changed,bytes:res.content.length});
   return r.fulfill({json:res});
  }catch(e){errors.push(String(e));return r.fulfill({status:400,body:String(e)});}
 }
 const f=path.resolve(out,"."+u.pathname);
 if(!f.startsWith(out+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){errors.push("404 "+u.pathname);return r.fulfill({status:404});}
 if(u.pathname==="/live.html")documentRequests++;
 return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"});
});
await ctx.addInitScript(()=>{
 localStorage.setItem("y2-office-map-plugin","y2-office");
 localStorage.setItem("y2-office-camera-position-lock-v1","off");
 const spot={x:0,y:0,z:5.55,yaw:0,status:"idle",action:"stand",dest:null,walking:false};
 localStorage.setItem("y2-office-positions-v3-y2-office",JSON.stringify({at:Date.now(),viewMode:"god",viewVersion:4,controlledId:0,controlledManual:true,god:{x:0,y:0,z:8,yaw:0,el:1.05,dist:24,focus:"0"},peopleById:{0:spot}}));
});
const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const check=(name,passed,detail)=>{checks.push({name,passed:!!passed,detail});console.log(passed?"PASS":"FAIL",name);assert.ok(passed,name);};
const capture=async(name)=>{
 const r=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});
 const p=path.join(out,"live-"+form+"-"+name+".png"),b=Buffer.from(r.data,"base64");assert.ok(b.length>5000);fs.writeFileSync(p,b);images.push({file:p,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});return p;
};
const readCanvas=()=>page.evaluate(()=>Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset??null);
const boss=async()=>JSON.parse((await readCanvas())?.npcMotion??"{}").actors?.find(a=>a.id===0);
async function waitRevision(rev){
 await page.waitForFunction(n=>Array.from(document.querySelectorAll("canvas")).some(c=>!c.closest('[aria-hidden="true"]')&&c.dataset.expansionRevision===String(n)&&c.dataset.worldReady==="true"),rev,{timeout:180000});
 return readCanvas();
}
try{
 await tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await tool("preview");check("draft validated without activation",p.valid&&p.stats.reachable===10,p.stats);
 await page.goto("https://fixture.test/live.html",{waitUntil:"domcontentloaded",timeout:60000});
 const base=await waitRevision(0);check("original map still live before approval",!base.expansionSeats,base.expansionRevision);
 await approve("commit",p,2);await tool("commit",{base:1,requestId:"commit",digest:p.digest});
 const expanded=await waitRevision(2);check("same page active delivery renders all ten seats",expanded.expansionSeats==="10"&&documentRequests===1,expanded.expansionDoor);
 proof.expanded=expanded;await capture("expanded");
 if(phone){
  const pose=JSON.parse(expanded.manualCameraPose),rect=await page.locator("canvas:visible").first().boundingBox();
  const cam=new PerspectiveCamera(pose.fov,rect.width/rect.height,.05,1000);cam.position.set(...pose.position);cam.lookAt(new Vector3(...pose.target));cam.updateMatrixWorld(true);
  const xy=p=>{const v=new Vector3(...p).project(cam);return {x:rect.x+(v.x+1)*rect.width/2,y:rect.y+(1-v.y)*rect.height/2};};
  const before=await boss(),goal=xy([0,.02,8.7]);await page.touchscreen.tap(goal.x,goal.y);
  await page.waitForFunction(()=>{const a=JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.find(a=>a.id===0);return a&&Math.abs(a.position[2]-8.7)<.4&&Math.abs(a.position[0])<.4;},undefined,{timeout:90000});
  const walked=await boss();proof.walk={before,after:walked};check("native touch walks through certified doorway",walked.position[2]>6.7,walked.position);await capture("walked");
  const st=xy([1.5,.40,10.9]);await page.touchscreen.tap(st.x,st.y);
  await page.waitForFunction(()=>{const a=JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.find(a=>a.id===0);return a?.dest==="annex-seat-mahjong-w"&&a.action==="rest"&&!a.walking;},undefined,{timeout:90000});
  const seated=await boss();check("native touch reaches actual seat and SitDown",seated.dest==="annex-seat-mahjong-w"&&seated.coffeeClip==="SitDown",seated);proof.seated=seated;await capture("seated");
 }else{
  await tool("furniture_move",{base:2,requestId:"move",id:"poker-table",at:[2750,4150],yaw:0});
  const q=await tool("preview");check("draft move does not change active epoch",q.valid&&(await tool("map_status")).activeRevision===2,q.stats);
  await approve("commit",q,4);await tool("commit",{base:3,requestId:"commitmove",digest:q.digest});
  const moved=await waitRevision(4);check("new revision renders without rebuild or document reload",moved.expansionSeats==="10"&&documentRequests===1,moved.expansionRevision);
  const table=d=>JSON.parse(d.expansionFurniture).find(o=>o.id==="annex-furniture-poker-table").position;
  const beforeTable=table(expanded),afterTable=table(moved);
  check("physical poker table moves exactly 5cm in world coordinates",Math.abs(afterTable[2]-beforeTable[2]+.05)<1e-5&&Math.abs(afterTable[0]-beforeTable[0])<1e-5,{beforeTable,afterTable});
  proof.furniturePositions={beforeTable,afterTable};proof.moved=moved;await capture("moved");
 }
 const latest=await tool("map_status"),rb=await tool("blueprint_get",{layer:"rollback",targetRevision:0});
 await approve("rollback",rb,0);await tool("rollback",{base:latest.revision,requestId:"rollback",targetRevision:0,digest:rb.digest});
 const rolled=await waitRevision(latest.revision+1);check("rollback original floor/colliders and no document reload",rolled.expansionSeats===undefined&&documentRequests===1,rolled.expansionRevision);proof.rolled=rolled;
 // Active world already published; ensure the old annex-saved actor does not
 // persist outside the original office volume.
 await page.waitForFunction(()=>{const a=JSON.parse(Array.from(document.querySelectorAll("canvas")).find(c=>!c.closest('[aria-hidden="true"]'))?.dataset.npcMotion??"{}").actors?.find(a=>a.id===0);return a&&a.position[2]<6.5&&a.position[2]>-6.5;},undefined,{timeout:60000});
 check("rollback actor is safe in original office volume",(await boss()).position[2]<6.5,await boss());await capture("rollback");
 check("active-only version polling and no external calls",polls.some(p=>p.changed&&p.revision===2)&&polls.some(p=>!p.changed&&p.bytes===0)&&errors.length===0&&outside.length===0,{pollCount:polls.length,documentRequests,errors,outside});
 proof.passed=true;
}catch(e){proof.failure=String(e);proof.passed=false;try{proof.last=await readCanvas();}catch{}console.error(e);process.exitCode=1;}
finally{proof.ended=new Date().toISOString();proof.documentRequests=documentRequests;fs.writeFileSync(path.join(out,"live-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,checks:checks.map(c=>({name:c.name,passed:c.passed})),images,documentRequests,errors,outside,polls:polls.length,failure:proof.failure}).slice(0,4500));await browser.close();child.stdin.end();}
