import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import packaged from "@sparticuz/chromium";
const out=path.resolve(process.argv[2]),form=process.argv[3]??"phone",phone=form==="phone";
const viewport=phone?{width:390,height:844}:{width:1366,height:768};
const browser=await chromium.launch({headless:true,args:[...packaged.args,"--enable-unsafe-swiftshader"],executablePath:process.env.CHROMIUM_EXECUTABLE??await packaged.executablePath()});
const context=await browser.newContext({viewport,isMobile:phone,hasTouch:phone,deviceScaleFactor:1});
const errors=[],outside=[],images=[],results=[];
const proof={form,viewport,started:new Date().toISOString(),errors,outside,images,results};
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".glb":"application/octet-stream",".gz":"application/octet-stream",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp"};
await context.route("**/*",async r=>{const u=new URL(r.request().url());if(u.protocol==="data:"||u.protocol==="blob:")return r.continue();if(u.origin!=="https://fixture.test"){outside.push(u.href);return r.abort();}const f=path.resolve(out,"."+u.pathname);if(!f.startsWith(out+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){errors.push("404 "+u.pathname);return r.fulfill({status:404});}return r.fulfill({path:f,contentType:mime[path.extname(f)]??"application/octet-stream"});});
const page=await context.newPage(),cdp=await context.newCDPSession(page);
page.on("pageerror",e=>errors.push(String(e)));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
try{
 for(const view of ["whole","detail"]){
  await page.goto("https://fixture.test/gym-draft.html"+(view==="detail"?"?detail=1":""),{waitUntil:"domcontentloaded",timeout:60000});
  await page.waitForFunction(()=>window.__gymPreview||window.__gymError,undefined,{timeout:90000});
  const r=await page.evaluate(()=>window.__gymPreview??{error:window.__gymError});assert.equal(r.valid,true);assert.equal(r.stats.rooms,2);assert.equal(r.stats.seats,11);assert.equal(r.stats.activityStations,6);assert.equal(r.stats.reachable,17);
  assert.ok(r.proof.after.every(x=>x===0));assert.ok(r.gymProof.after.length===42&&r.gymProof.after.every(x=>x===0));assert.deepEqual(r.gymProof.outsideAfter,r.gymProof.outsideBefore);assert.ok(r.path.length&&r.path.every(([x,z])=>z<6.55||x<-5.5));results.push({view,...r});
  const s=await cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false});const b=Buffer.from(s.data,"base64"),f=path.join(out,"gym-draft-"+form+"-"+view+".png");
  assert.ok(b.length>5000);fs.writeFileSync(f,b);images.push({file:f,width:b.readUInt32BE(16),height:b.readUInt32BE(20),bytes:b.length});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);proof.passed=true;
}catch(e){proof.passed=false;proof.failure=String(e);console.error(e);process.exitCode=1;}
finally{proof.ended=new Date().toISOString();fs.writeFileSync(path.join(out,"gym-draft-"+form+".json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({form,passed:proof.passed,images,results:results.map(x=>({view:x.view,stats:x.stats,triangles:x.triangles,calls:x.calls})),errors,outside,failure:proof.failure}).slice(0,4000));await browser.close();}
