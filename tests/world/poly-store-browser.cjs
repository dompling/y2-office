// Real Chromium, actual Workshop and server converter; provider responses are labelled test fixtures.
// Usage: Y2_CHROME=/usr/bin/chromium Y2_SCREEN_DIR=/tmp/evidence node tests/world/poly-store-browser.cjs
const {chromium}=require("playwright-core"),{build}=require("esbuild"),assert=require("node:assert/strict");
const {mkdirSync}=require("node:fs"),{join}=require("node:path"),stand=require("./stand.cjs");
const names=["折光陈设 · Amber","森林陈设 · Sage","珊瑚陈设 · Coral"];
function sample(index){
 const tint=[[.79,.42,.10,1],[.13,.44,.23,1],[.60,.15,.10,1]][index];
 return stand(d=>{
  d.nodes=[{children:[1,2,3]},{mesh:0,scale:[1.25,.18,1.25]},{mesh:1,translation:[.075,.075,.075],scale:[.9,1.1,.9]},
    {mesh:2,translation:[.125,.40,.125],scale:[.65,.86,.65]}];
  d.meshes=Array.from({length:3},(_,i)=>({primitives:[{indices:1,attributes:{POSITION:0},material:i}]}));
  d.materials=[{pbrMetallicRoughness:{baseColorFactor:[.16,.10,.055,1]}},{pbrMetallicRoughness:{baseColorFactor:tint}},{pbrMetallicRoughness:{baseColorFactor:[.85,.65,.34,1]}}];
 });
}
(async()=>{
 const {registerWorldImports}=await import("./maps.mjs"),hook=registerWorldImports();
 const {polyStore}=await import("../../server/src/world/polyStore.ts"),{convertPolyMesh}=await import("../../server/src/world/polyMesh.ts");
 hook.deregister();
 const dir=process.env.Y2_SCREEN_DIR;if(dir)mkdirSync(dir,{recursive:true});
 const compiled=await build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:
 'import {createRoot} from "react-dom/client";import {Workshop} from "./client/src/world/editor/Workshop";const api={searchPolyFurniture:window.searchPoly,previewPolyFurniture:window.previewPoly,importPolyFurniture:window.importPoly};createRoot(document.getElementById("root")).render(<Workshop api={api} onExit={()=>{}}/>);'},
   jsx:"automatic",bundle:true,write:false,loader:{".glb":"empty",".gz":"empty",".jpg":"empty",".png":"empty",".webp":"empty"},
   plugins:[{name:"isolated-sdk-fields",setup(b){b.onResolve({filter:/^@hatch\/space-sdk\/fields$/},()=>({path:"fields",namespace:"spec"}));
   b.onLoad({filter:/.*/,namespace:"spec"},()=>({contents:'export function actionFields(){return {readPrivateBlueprint:{version:{}}}}'}));}}]});
 const app=compiled.outputFiles[0].text;assert.ok(!app.includes("POLY_PIZZA_API_KEY")&&!app.includes("api.poly.pizza/v1.1"));
 const browser=await chromium.launch({executablePath:process.env.Y2_CHROME,headless:true});
 let fail=0;
 try{
 for(const mobile of [false,true]){
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},isMobile:mobile,hasTouch:mobile,locale:"zh-CN"});
 const page=await context.newPage();page.setDefaultTimeout(10000);page.on("pageerror",e=>{fail++;console.error(e);});
 const rendered=[];
 for(let i=0;i<3;i++){
  const mesh=convertPolyMesh(sample(i));
  const png=await page.evaluate(({mesh,size})=>{
   const c=document.createElement("canvas");c.width=384;c.height=220;const ctx=c.getContext("2d");
   ctx.fillStyle="#e8ede4";ctx.fillRect(0,0,384,220);ctx.fillStyle="#d3dacc";ctx.beginPath();ctx.ellipse(193,185,54,11,0,0,Math.PI*2);ctx.fill();
   const bytes=atob(mesh),pal=["#bf905e","#684637","#618553","#424c49","#ffdda0","#b96c50","#c8b597","#31383e"],faces=[];
   for(let at=0;at<bytes.length;at+=12){
    const pts=[0,1,2].map(k=>{let j=at+k*4,x=(bytes.charCodeAt(j)/255-.5)*size[0]/1000,y=bytes.charCodeAt(j+1)/255*size[1]/1000,z=(bytes.charCodeAt(j+2)/255-.5)*size[2]/1000;
     return [192+(x*.8-z*.6)*191,182-y*170+(x*.6+z*.8)*55,x*.6+z*.8+y*.4];});
    faces.push({pts,d:pts.reduce((s,p)=>s+p[2],0),col:pal[bytes.charCodeAt(at+3)]});
   }
   for(const f of faces.sort((a,b)=>a.d-b.d)){ctx.beginPath();f.pts.forEach(([x,y],k)=>k?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=f.col;ctx.fill();ctx.strokeStyle="rgba(43,57,47,.18)";ctx.lineWidth=1.3;ctx.stroke();}
   return c.toDataURL("image/png").split(",")[1];
  },mesh);rendered.push(Buffer.from(png,"base64"));
 }
 const rows=names.map((title,i)=>({ID:"Sample"+i,Title:title,Creator:{Username:"Y2 测试工坊"},Site:"pizza",Category:"Furniture & Decor",Licence:"CC0 1.0","Tri Count":12,Animated:false,
    Download:"https://static.poly.pizza/stand"+i+".glb",Thumbnail:"https://static.poly.pizza/stand"+i+".png"}));
 let enabled=false,imports=0;
 const backend=polyStore(()=>enabled?"fixture-not-a-live-key":"",async u=>{
   if(u.hostname==="api.poly.pizza"){
     if(u.pathname.includes("/search")){const term=decodeURIComponent(u.pathname.split("search")[1]).replace(/^\//,"");return Response.json({results:rows.filter(r=>r.Title.includes(term)),total:rows.filter(r=>r.Title.includes(term)).length});}
     return Response.json(rows.find(r=>u.pathname.endsWith("/"+r.ID)));
   }const i=Number(u.pathname.match(/stand(\d)/)[1]);return new Response(u.pathname.endsWith(".png")?rendered[i]:sample(i));
 });
 await page.exposeFunction("searchPoly",a=>backend.search(a.keyword,a.page));
 await page.exposeFunction("previewPoly",a=>backend.preview(a.id));
 await page.exposeFunction("importPoly",a=>{imports++;return backend.importModel(a.id);});
 await page.route("https://workshop.invalid/**",r=>r.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>'}));
 await page.goto("https://workshop.invalid/local");await page.addScriptTag({content:app});
 const press=async name=>{const b=page.getByRole("button",{name,exact:true});await (mobile?b.tap():b.click());};
 const shop=async()=>{await press("免费家具");await press("Poly Pizza 模型商店");};
 const capture=async suffix=>{if(!dir)return;await page.locator("dialog").evaluate((d,m)=>{
    let l=d.querySelector("[data-qa-mark]");if(!l){l=document.createElement("small");l.dataset.qaMark="";l.style.cssText="position:absolute;right:10px;bottom:3px;font:11px system-ui;color:#163b34;background:#faf9ef;padding:0 4px;border-radius:3px;pointer-events:none";d.append(l);}
    l.textContent=m;
  },suffix==="unconfigured"?"真实浏览器 · 无 Key 路径":"真实浏览器 · 合成模型夹具 · 非在线搜索");
  await page.screenshot({path:join(dir,"poly-"+(mobile?"phone":"pc")+"-"+suffix+".png")});};
 await shop();await page.getByRole("alert").filter({hasText:"未配置"}).waitFor();await capture("unconfigured");
 enabled=true;await press("搜索");await page.getByRole("img").waitFor();await page.waitForFunction(()=>{const i=document.querySelector(".shop-detail img");return i?.complete&&i.naturalWidth>0;});
 assert.ok(await page.locator("dialog").evaluate(d=>d.scrollWidth<=d.clientWidth+2));await capture("shop");
 await page.getByRole("searchbox").count();await page.getByLabel("搜索 Poly 模型").fill("nothing");await press("搜索");await page.getByText("本页没有符合条件", {exact:false}).waitFor();
 await page.getByLabel("搜索 Poly 模型").fill("Amber");await press("搜索");await page.getByRole("img").waitFor();await press("导入并摆放");
 const surface=page.getByLabel("建造平面图");await surface.waitFor();await surface.scrollIntoViewIfNeeded();
 const p=await surface.evaluate(svg=>{const p=new DOMPoint(2500,2500).matrixTransform(svg.getScreenCTM());return [p.x,p.y];});
 if(mobile)await page.touchscreen.tap(...p);else await page.mouse.click(...p);
 await surface.getByText(names[0]).waitFor();assert.equal(imports,1);
 await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
 enabled=false;await page.reload();await page.addScriptTag({content:app});await press("本机蓝图");await press("恢复版本 1");
 await page.getByLabel("建造平面图").getByText(names[0]).waitFor();await press("免费家具");await press(names[0]);await page.getByRole("link",{name:/Y2 测试工坊/}).waitFor();
 assert.equal(await page.getByRole("link",{name:/Y2 测试工坊/}).getAttribute("href"),"https://poly.pizza/m/Sample0");
 console.log((mobile?"390x844 touch":"1366x768 desktop")+" PASS unconfigured; browse/thumbnail; empty search; filtered search; import; place; IndexedDB save; offline reload/restore; attribution; no horizontal overflow; Chromium "+browser.version());
 await context.close();
 }}finally{await browser.close();}
 if(fail)throw Error("Browser page errors "+fail);
})().catch(e=>{console.error(e);process.exitCode=1;});
