// Real Chromium/IndexedDB regression, no application data or provider access.
// Optional audit dependencies are supplied externally; no production dependency is added.
// Y2_TEST_MODULES=/path/to/audit/node_modules BUN_BIN=/path/to/bun node tests/browser/persistent-cache-lru.mjs
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../..");
const require=createRequire(join(resolve(process.env.Y2_TEST_MODULES||join(root,"node_modules")),"audit.cjs"));
const {chromium}=require("playwright");
const temp=await mkdtemp(join(tmpdir(),"y2-cache-lru-"));
let browser;
const results=[];
try{
 const source=join(temp,"fixture.ts"),built=join(temp,"fixture.js");
 await writeFile(source,`import {readPersistentAsset as read,writePersistentAsset as write,removePersistentAsset as remove,clearPersistentAssetCache as clear} from ${JSON.stringify(join(root,"client/src/plugins/persistentAssetCache.ts"))};
 Object.assign(window,{cache:{read,write,remove,clear}});`);
 execFileSync(process.env.BUN_BIN||"bun",["build",source,"--target=browser","--format=esm","--outfile="+built],{stdio:"inherit"});
 const js=await readFile(built);
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 for(const mobile of [false,true]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1});
  const page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  // Real browser IDB storage on a test-only secure origin. The module body is
  // served by the controlled route, not public Muse or the user's profile.
  await ctx.route("https://y2-lru-regression.test/**",route=>route.fulfill(route.request().url().endsWith("fixture.js")?{status:200,contentType:"text/javascript",body:js}:{status:200,contentType:"text/html",body:'<!doctype html><script type="module" src="/fixture.js"></script>'}));
  await page.goto("https://y2-lru-regression.test/");
  await page.waitForFunction(()=>!!window.cache);
  const report=await page.evaluate(async()=>{
   const {read,write,remove,clear}=window.cache;
   const MiB=1024*1024,size=24*MiB,keys=["a","b","c"].map(x=>x.repeat(64));
   const [a,b,c]=keys,buffer=new ArrayBuffer(size),pause=ms=>new Promise(r=>setTimeout(r,ms));
   const checks=[];
   const check=(label,ok,detail)=>{checks.push({label,ok,detail});};
   const database=()=>new Promise((resolve,reject)=>{const q=indexedDB.open("y2-office-verified-assets-v1",1);q.onerror=()=>reject(q.error);q.onsuccess=()=>resolve(q.result);});
   const rows=async()=>{const db=await database();return new Promise((res,rej)=>{const t=db.transaction("meta","readonly"),r=t.objectStore("meta").getAll();t.oncomplete=()=>{db.close();res(r.result);};t.onabort=()=>{db.close();rej(t.error);};});};
   const value=async key=>(await rows()).find(x=>x.key===key);
   const retained=async()=>{const m=await rows();return keys.map(k=>m.find(x=>x.key===k)?.size||0);};
   const allGood=r=>r[0]===size&&r[1]===0&&r[2]===size;
   await clear();await write(a,buffer);await pause(8);await write(b,buffer);await pause(8);
   const hit=await read(a,size);await write(c,buffer);
   const r=await retained();
   check("Y2-ASSET-003/LRU-IMMEDIATE-TOUCH",hit?.byteLength===size&&allGood(r),{touch:hit?.byteLength,retained:r});
   await pause(180);
   // Keep a real writer lock active, queue C before the deferred touch starts,
   // wait for the touch transaction to be in-flight behind C, then release.
   await clear();await write(a,buffer);await pause(8);await write(b,buffer);await pause(8);const hit2=await read(a,size);
   const db=await database();let hold=true,begin;const started=new Promise(res=>begin=res);
   const lock=db.transaction(["meta","bytes"],"readwrite");
   const end=new Promise(res=>{lock.oncomplete=()=>{db.close();res();};lock.onabort=()=>{db.close();res();};});
   const spin=()=>{const q=lock.objectStore("meta").get(a);q.onsuccess=()=>{begin();if(hold)spin();};};spin();await started;
   const seen=[];const native=IDBDatabase.prototype.transaction;
   IDBDatabase.prototype.transaction=function(...args){const t=native.apply(this,args);if(t.mode==="readwrite")seen.push(performance.now());return t;};
   const queued=write(c,buffer);await pause(180);hold=false;await end;await queued;IDBDatabase.prototype.transaction=native;
   const r2=await retained();
   check("Y2-ASSET-003/LRU-INFLIGHT-TOUCH",hit2?.byteLength===size&&seen.length>=2&&allGood(r2),{queuedWriters:seen.length,retained:r2});
   await pause(200);
   // Fix wall-clock values only for this race: old read's timestamp exceeds
   // the replacement write's timestamp. IDB transactions and storage are real.
   await clear();const nativeNow=Date.now;const base=nativeNow();let now=base;Date.now=()=>now;
   try{
    const old=new Uint8Array([1,2,3,4]).buffer,replacement=new Uint8Array([5,6,7,8]).buffer;
    await write(a,old);const former=await value(a);now=base+500;const got=await read(a,4);now=base;await remove(a);await write(a,replacement);const newMeta=await value(a);
    await pause(220);const after=await value(a),newBytes=await read(a,4);
    check("Y2-ASSET-003/LRU-REPLACED-KEY",new Uint8Array(got)[0]===1&&new Uint8Array(newBytes)[0]===5&&after?.used===newMeta?.used&&former.used===newMeta.used&&former.size===newMeta.size&&former.generation!==newMeta.generation,{sameWriteTimestamp:former.used===newMeta.used,sameSize:former.size===newMeta.size,distinctGeneration:former.generation!==newMeta.generation,before:newMeta?.used,after:after?.used});
    now=base+1000;await clear();await pause(210);check("Y2-ASSET-003/LRU-NO-REVIVAL",!(await value(a)),{remaining:(await rows()).length});
   }finally{Date.now=nativeNow;}
   // Old builds stored only key,size,used. A real preexisting entry must
   // still be readable and retain its correct LRU recency without migration.
   await clear();await write(a,new Uint8Array([1,2,3,4]).buffer);
   const legacyDb=await database(),legacy=await value(a);
   await new Promise((res,rej)=>{const t=legacyDb.transaction("meta","readwrite");t.objectStore("meta").put({key:a,size:legacy.size,used:legacy.used});t.oncomplete=()=>{legacyDb.close();res();};t.onabort=()=>{legacyDb.close();rej(t.error);};});
   await pause(12);const legacyBytes=await read(a,4);await pause(180);const legacyTouched=await value(a);
   check("Y2-ASSET-003/LRU-LEGACY-RECORD",legacyBytes?.byteLength===4&&legacyTouched.generation===undefined&&legacyTouched.used>legacy.used,{readBytes:legacyBytes?.byteLength,legacyKeys:Object.keys(legacyTouched),advanced:legacyTouched.used>legacy.used});
   // Observe actual readonly mode and per-transaction wall times; no mandatory
   // LRU write may be inserted into the 10 concurrent cache-hit reads.
   await clear();await write(a,new Uint8Array([1,2,3,4]).buffer);await write(b,new Uint8Array([9,8,7,6]).buffer);
   const txs=[];const start=performance.now();IDBDatabase.prototype.transaction=function(...args){const t=native.apply(this,args);const item={mode:t.mode,ms:0,completed:false};txs.push(item);const ts=performance.now();t.addEventListener("complete",()=>{item.ms=performance.now()-ts;item.completed=true;},{once:true});return t;};
   const hits=await Promise.all(Array.from({length:10},(_,i)=>read(i%2?b:a,4)));const elapsed=performance.now()-start;IDBDatabase.prototype.transaction=native;
   check("Y2-ASSET-003/LRU-READONLY",hits.every(x=>x?.byteLength===4)&&txs.length===10&&txs.every(x=>x.mode==="readonly"&&x.completed),{elapsed,txs});
   await clear();await pause(180);
   return checks;
  });
  const label=mobile?"mobile":"desktop";results.push({device:label,checks:report,errors});
  for(const row of report)console.log(row.ok?"PASS":"FAIL",label,row.label,JSON.stringify(row.detail));
  await ctx.close();
 }
 console.log(JSON.stringify({scope:"real Chromium IndexedDB on isolated secure origin; deterministic stale-clock subcase",results},null,2));
 assert.ok(results.every(x=>!x.errors.length&&x.checks.every(c=>c.ok)),"LRU historical regression");
}finally{
 await browser?.close();await rm(temp,{recursive:true,force:true});
}
