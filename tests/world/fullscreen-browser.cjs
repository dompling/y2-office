const assert=require("node:assert/strict"),fs=require("node:fs"),{execFileSync}=require("node:child_process");
const {build}=require("esbuild"),{chromium}=require("playwright-core");
const baseline=process.env.Y2_FULLSCREEN_BASELINE;
(async()=>{
  const result=await build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {WorkshopButton,WorkshopEntry,canBuildHere} from "./client/src/world/editor/entry";
    function Host(){const [open,setOpen]=useState(false),[switching,setSwitching]=useState(false);
      window.switchMap=setSwitching;
      const allowed=canBuildHere({owner:true,active:true,switching,playable:true,paused:false,dialogue:false,webglError:false});
      return <><div data-testid="old-scene" style={{height:"100dvh",background:"#a8c0b7"}}>原地图 · 保留</div>
      <WorkshopButton allowed={allowed} onOpen={()=>setOpen(true)}/>
      <WorkshopEntry allowed={allowed} open={open} setOpen={setOpen}/></>;
    }
    createRoot(document.getElementById("root")).render(<Host/>);
  `},jsx:"automatic",bundle:true,write:false,plugins:[
    // The official macro is only available inside Muse. This fixture supplies
    // the pre-rendered metadata for the unrelated local UI; no shop is opened.
    {name:"offline-fields",setup(b){b.onResolve({filter:/^@hatch\/space-sdk\/fields$/},()=>({path:"fields",namespace:"fixture-fields"}));
      b.onLoad({filter:/.*/,namespace:"fixture-fields"},()=>({contents:"export function actionFields(){return {readPrivateBlueprint:{version:{min:0,step:1}},searchPolyFurniture:{keyword:{}}}}",loader:"js"}));}},
    ...(baseline?[{name:"baseline-workshop",setup(b){b.onLoad({filter:/\/world\/editor\/Workshop\.tsx$/},({path})=>({contents:execFileSync("git",["show",baseline+":client/src/world/editor/Workshop.tsx"],{encoding:"utf8"}),loader:"tsx",resolveDir:require("node:path").dirname(path)}));}}]:[])
  ]});
  const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  console.log("Chromium",browser.version());
  const out=process.env.Y2_FULLSCREEN_OUT||"/tmp/y2-fullscreen-proof";
  fs.mkdirSync(out,{recursive:true});
  const reports=[];
  try{
    for(const mobile of process.env.Y2_ONLY_MOBILE==="1"?[true]:[false,true]){
      const name=mobile?"phone":"pc",viewport=mobile?{width:390,height:844}:{width:1366,height:768};
      const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1});
      const errors=[],requests=[],start=Date.now();
      page.setDefaultTimeout(20000);page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>requests.push(r.url()));
      await page.route("https://workshop.invalid/**",r=>r.fulfill({contentType:"text/html",body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}button{border:0;font:inherit;cursor:pointer}</style><div id="root"></div>'}));
      await page.goto("https://workshop.invalid/local");await page.addScriptTag({content:result.outputFiles[0].text});
      const press=async title=>{
        const b=page.getByRole("button",{name:title,exact:true});await (mobile?b.tap():b.click());
        if(mobile)await page.waitForTimeout(90);
      };
      await page.getByRole("button",{name:"自由建造 · 试验",exact:true}).scrollIntoViewIfNeeded();await press("自由建造 · 试验");
      assert.equal(await page.locator("dialog[open]").count(),0,"construction must not use a popup dialog");
      const screen=page.getByTestId("world-build-screen"),canvas=page.getByTestId("world-build-canvas");
      await canvas.waitFor();await page.waitForFunction(()=>document.querySelector('[data-testid="world-build-canvas"]')?.dataset.projection);
      const bounds=await canvas.boundingBox();
      assert.deepEqual(bounds,{x:0,y:0,...viewport});assert.equal(await page.locator("#root").evaluate(e=>e.inert),true);
      assert.equal(await page.locator('[data-testid="old-scene"]').count(),1);
      const matrix=()=>canvas.getAttribute("data-projection"),rev=async()=>+(await canvas.getAttribute("data-revision"));
      const rooms=async()=>+(await canvas.getAttribute("data-room-count"));
      const world=async(x,z,y=0)=>canvas.evaluate((c,[x,y,z])=>{
        const m=JSON.parse(c.dataset.projection),r=c.getBoundingClientRect();
        const a=m[0]*x+m[4]*y+m[8]*z+m[12],b=m[1]*x+m[5]*y+m[9]*z+m[13];
        return {x:r.left+r.width*(1+a)/2,y:r.top+r.height*(1-b)/2};
      },[x,y,z]);
      const hit=async(p)=>assert.equal(await page.evaluate(p=>document.elementFromPoint(p.x,p.y)?.getAttribute("data-testid"),p),"world-build-canvas","visible plot must be directly touchable");
      const cdp=mobile?await page.context().newCDPSession(page):null;
      const tap=async(p)=>{await hit(p);if(mobile)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);};
      const drag=async(a,b,capture)=>{
        await hit(a);await hit(b);
        if(mobile){await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[a]});
          for(let i=1;i<=5;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:a.x+(b.x-a.x)*i/5,y:a.y+(b.y-a.y)*i/5}]});
          if(capture)await capture();
          await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
        }else{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:5});if(capture)await capture();await page.mouse.up();}
      };
      const next=async(n)=>{
        try{await page.waitForFunction(n=>Number(document.querySelector('[data-testid="world-build-canvas"]')?.dataset.revision)===n,n);}
        catch(e){console.error("revision",n,"actual",await rev(),await screen.innerText());await page.screenshot({path:out+"/"+name+"-failure.png"});throw e;}
      };
      await page.screenshot({path:out+"/"+name+"-empty.png"});
      await drag(await world(1,1),await world(4,4),()=>page.screenshot({path:out+"/"+name+"-room-drag.png"}));
      await next(1);assert.equal(await rooms(),1);
      await press("矩形房间");
      await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent==="矩形房间"&&b.getAttribute("aria-pressed")==="true"));
      await drag(await world(4,1),await world(7,4));await next(2);
      if(await rooms()!==2){console.error("second room",await screen.innerText());await page.screenshot({path:out+"/"+name+"-failure.png"});}
      assert.equal(await rooms(),2);
      await page.evaluate(()=>{
        window.touchEvents=[];for(const type of ["pointerdown","pointerup","pointercancel","touchstart","touchend","click"])
          document.addEventListener(type,e=>window.touchEvents.push({type,tag:e.target.tagName,text:e.target.textContent?.slice(0,30),at:performance.now()}),true);
      });
      await press("放椅");
      try{await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent==="放椅"&&b.getAttribute("aria-pressed")==="true"),undefined,{timeout:3000});}
      catch(e){console.log("Failed toolbar events",await page.evaluate(()=>window.touchEvents));throw e;}
      console.log(name,"chair mode click",await page.evaluate(()=>window.touchEvents));await tap(await world(2.5,2));await next(3);
      await press("调整");await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent==="调整"&&b.getAttribute("aria-pressed")==="true"));
      await tap(await world(2.5,2,.65));
      await press("原地转 90°");await next(4);
      await drag(await world(2.5,2,.65),await world(2,2.5,.65));await next(5);
      await press("开窗");await tap(await world(5.5,1,.2));await next(6);
      await press("家具");await press("琴叶盆栽");await tap(await world(5.5,2.5));await next(7);
      await page.getByLabel("切换地板材质").selectOption("walnut");await next(8);
      await press("撤销");await next(9);assert.equal(await page.getByLabel("切换地板材质").inputValue(),"oak");
      await press("重做");await next(10);assert.equal(await page.getByLabel("切换地板材质").inputValue(),"walnut");
      await press("矩形房间");
      const old=await matrix(),oldRev=await rev();
      if(mobile){
        const p=await world(4,2),points=d=>[{id:1,x:p.x-d,y:p.y},{id:2,x:p.x+d,y:p.y}];
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points(24)});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:points(45)});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      }else{
        const p=await world(4,2);await page.mouse.move(p.x,p.y);await page.mouse.wheel(0,-200);
      }
      await page.waitForFunction(m=>document.querySelector('[data-testid="world-build-canvas"]').dataset.projection!==m,old);
      assert.equal(await rev(),oldRev);
      await page.screenshot({path:out+"/"+name+"-zoomed.png"});
      if(mobile){
        const a=await world(6,5),b=await world(7.5,6.5);
        await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[a]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[b]});
        await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
        assert.equal(await rev(),oldRev);
      }
      await press("取消操作");await press("复位建造镜头");await page.waitForTimeout(350);
      const idleFrame=await canvas.getAttribute("data-render-count"),drawCalls=Number(await canvas.getAttribute("data-draw-calls"));
      await page.waitForTimeout(350);assert.equal(await canvas.getAttribute("data-render-count"),idleFrame,"idle must not render continuously");
      await page.screenshot({path:out+"/"+name+"-two-rooms.png"});
      await press("进屋体验");await page.getByLabel("第一人称漫游").waitFor();
      await page.screenshot({path:out+"/"+name+"-walk.png"});
      await press("返回编辑");await canvas.waitFor();assert.equal(await rooms(),2);
      await press("二维平面图");await page.getByLabel("建造平面图").waitFor();await press("三维建造");await canvas.waitFor();
      await press("退出");await press("继续建造");await canvas.waitFor();
      await press("退出");await press("清空并退出");await screen.waitFor({state:"detached"});
      assert.equal(await page.locator("#root").evaluate(e=>e.inert),false);
      assert.equal(await page.locator('[data-testid="old-scene"]').count(),1);
      await press("自由建造 · 试验");await canvas.waitFor();await page.evaluate(()=>window.switchMap(true));await screen.waitFor({state:"detached"});
      assert.deepEqual(errors,[]);assert.ok(requests.every(r=>r==="https://workshop.invalid/local"),"unexpected remote request");
      const report={name,viewport,bounds,roomCount:2,finalRevision:oldRev,zoomChanged:true,hostPreserved:true,drawCalls,idleAdditionalFrames:0,durationMs:Date.now()-start,errors,requests};
      reports.push(report);console.log(JSON.stringify(report));await page.close();
    }
  }finally{await browser.close();}
  fs.writeFileSync(out+"/report.json",JSON.stringify(reports,null,2));console.log("FULLSCREEN "+reports.map(r=>r.name).join(" + ")+" PASS");
})().catch(e=>{console.error(e);process.exitCode=1});
