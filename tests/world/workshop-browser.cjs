const {chromium}=require('playwright-core'), assert=require('node:assert/strict');
const {build}=require('esbuild');
// Run in a scratch checkout with React, Three.js, esbuild and playwright-core.
// The test shell supplies only host state. Button, gate and fullscreen mode are production code.
const options={stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
import {createRoot} from "react-dom/client";
import {useState} from "react";
import {GuestView} from "./client/src/world/editor/Sharing";
import {WorkshopButton,WorkshopEntry,canBuildHere} from "./client/src/world/editor/entry";
function Host(){
  const [open,setOpen]=useState(false);
  const [owner,setOwner]=useState(false);
  const [switching,setSwitching]=useState(false);
  window.switchMap=setSwitching;
  const allowed=canBuildHere({owner,active:true,switching,playable:true,paused:false,dialogue:false,webglError:false});
  const api=window.localWorldRead?{readPrivateBlueprint:window.localWorldRead,appendPrivateBlueprint:window.localWorldWrite,inspectWorldAccess:window.inspectAccess,setWorldAccess:window.changeAccess,visitWorld:window.visit}:undefined;
  return <><button onClick={()=>setOwner(true)}>主人</button>
    {api&&!open&&<GuestView api={api}/>}
    <WorkshopButton allowed={allowed} onOpen={()=>setOpen(true)}/>
    <WorkshopEntry api={api} allowed={allowed} open={open} setOpen={setOpen}/></>;
}
createRoot(document.getElementById("root")).render(<Host/>);
`},jsx:'automatic',jsxImportSource:'react',bundle:true,write:false,plugins:[require("./browser-fields.cjs")]};
(async()=>{
if(process.env.Y2_PERF_ONLY==="1")return require("./workshop-perf.cjs").run(chromium,options);
const app=(await build(options)).outputFiles[0].text;
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME,args:["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}:{channel:"chrome"}),headless:process.env.Y2_HEADED!=="1"});
try{
console.log(browser.version());
for(const mobile of [false,true]){
const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:850},isMobile:mobile,hasTouch:mobile});
page.setDefaultTimeout(6000);
page.on('pageerror',e=>{console.log("ERROR",e.message);process.exitCode=1});
await page.route("https://workshop.invalid/**",route=>route.fulfill({
  contentType:"text/html",body:'<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>'
}));
await page.goto("https://workshop.invalid/local");
if(process.env.Y2_SYNC_ONLY==="1"){
  const hooks=require("node:module").registerHooks({resolve(spec,ctx,next){
    const resolved=next(ctx.parentURL?.includes("/server/src/world/")&&spec.startsWith(".")&&!spec.endsWith(".ts")?spec+".ts":spec,ctx);
    return resolved.url.includes("/server/src/world/")?{...resolved,format:"module-typescript"}:resolved;
  }});
  const {saveWorld,readWorld}=await import("../../server/src/world/revisions.ts");
  const {visit,changeAccess}=await import("../../server/src/world/sharing.ts");
  hooks.deregister();
  const rows=new Map();
  const db={get:async k=>rows.get(k),latest:async()=>[...rows.values()].at(-1),
    insert:async(k,v)=>{if(rows.has(k))return false;rows.set(k,v);return true;}};
  await page.exposeFunction("localWorldRead",r=>readWorld(db,r.version));
  let grant={epoch:0,version:0};
  const access={current:async()=>grant,append:async g=>{grant=g;return true;},read:async v=>(await readWorld(db,v)).content};
  await page.exposeFunction("inspectAccess",access.current);
  await page.exposeFunction("changeAccess",r=>changeAccess(access,{isOwner:true},r.base,r.version));
  await page.exposeFunction("visit",async()=>({drawing:await visit(access)}));
  let race=true,dropAck=true;
  await page.exposeFunction("revisionCount",()=>rows.size);
  await page.exposeFunction("localWorldWrite",async r=>{
    if(race){
      race=false;
      const rival=JSON.parse(r.content),floor=rival.levels[0];
      floor.wallpaper={pattern:"panel",color:"#5184ae"};
      floor.floorFinish="slate";
      floor.items[0].tint="#b4513c";
      await saveWorld(db,{...r,content:JSON.stringify(rival),requestId:"0:writer-2"});
    }
    const result=await saveWorld(db,r);
    if(dropAck&&result.status==="saved"){dropAck=false;throw Error("模拟响应中断");}
    return result;
  });
}
await page.addScriptTag({content:app});
const press=async name=>{
  const b=page.getByRole("button",{name,exact:true});await (mobile?b.tap():b.click());
  if(mobile)await page.waitForTimeout(90);
  if(name==="自由建造 · 试验"){
    const plan=page.getByRole("button",{name:"二维平面图",exact:true});await (mobile?plan.tap():plan.click());
    await page.getByRole("button",{name:"三维建造",exact:true}).waitFor();if(mobile)await page.waitForTimeout(90);
  }
};
async function grid(x,y){
const p=await page.locator('svg').evaluate((svg,[x,y])=>{const p=new DOMPoint(x*500,y*500).matrixTransform(svg.getScreenCTM());return [p.x,p.y]},[x,y]);
if(mobile) await page.touchscreen.tap(...p);else await page.mouse.click(...p);
}
await page.getByText("主人").waitFor();
const label='自由建造 · 试验';
assert.equal(await page.getByText(label).count(),0);
await press("主人");await press(label);
await page.locator("svg").waitFor();
await page.evaluate(()=>window.switchMap(true));
await page.getByTestId("world-build-screen").waitFor({state:"detached"});
assert.equal(await page.getByText(label).count(),0);
await page.evaluate(()=>window.switchMap(false));
await press(label);
await page.locator("svg").waitFor();
console.log(mobile?'mobile':'pc',await page.getByTestId('world-build-screen').evaluate(d=>[d.clientWidth,d.scrollWidth,d.clientHeight,d.scrollHeight]));
if(process.env.Y2_GROUP_ONLY==="1"){
  page.setDefaultTimeout(18000);
  const svg=page.getByLabel("建造平面图");
  const chairs=svg.locator('rect[rx="70"]');
  await press("示例书房");await press("放椅");await grid(10,5);
  assert.equal(await chairs.count(),2);
  await press("多选家具");await grid(8,5);
  await page.getByText("已选 1 件").waitFor();
  await svg.scrollIntoViewIfNeeded();
  const [a,b]=await svg.evaluate(s=>[[7,4],[11,6]].map(([x,z])=>{
    const p=new DOMPoint(x*500,z*500).matrixTransform(s.getScreenCTM());return {x:p.x,y:p.y};
  }));
  if(mobile){
    const cdp=await page.context().newCDPSession(page);
    for(const [type,p] of [["touchStart",a],["touchMove",b],["touchEnd",null]])
      await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:p?[p]:[]});
  }else{
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:4});await page.mouse.up();
  }
  await page.getByText("已选 2 件").waitFor();
  await press("复制布局");await grid(10,5);
  await page.getByRole("alert").filter({hasText:"重叠"}).waitFor();
  assert.ok(await page.getByRole("button",{name:"确认复制"}).isDisabled());
  assert.equal(await chairs.count(),2);
  await press("重置偏移");
  assert.equal(await page.getByRole("alert").count(),0);
  assert.ok(await page.getByRole("button",{name:"确认复制"}).isDisabled());
  await grid(4,5);
  if(mobile)await press("向右微调");else await page.keyboard.press("ArrowRight");
  await page.getByText(/左1.75 米/).waitFor();
  await press("向左微调");await page.getByText(/左2 米/).waitFor();
  await page.screenshot({path:mobile?"group-mobile.png":"group-desktop.png"});
  await press("确认复制");assert.equal(await chairs.count(),4);
  await press("整组移动");
  await press("向下微调");await press("向上微调");
  assert.ok(await page.getByRole("button",{name:"确认移动"}).isDisabled());
  assert.equal(await page.getByRole("alert").count(),0);
  await grid(4,7);await press("确认移动");
  await press("选整间");await grid(8,7);await page.getByText("已选 4 件").waitFor();
  await press("家具改色");await press("陶红");await press("应用颜色");await press("完成多选");
  assert.equal(await svg.locator('rect[fill="#b4513c"]').count(),4);
  await press("撤销");assert.equal(await svg.locator('rect[fill="#b4513c"]').count(),0);
  await press("重做");
  await press("三维装修");await press("青石砖");await press("应用装修");
  await press("墙纸与配色");await press("雾蓝");await press("护墙板");await press("预览材质");
  await page.getByText("本层墙面 · 护墙板").waitFor();
  await press("放弃预览");
  for(const name of ["雾蓝","护墙板"])assert.equal(await page.getByRole("button",{name,exact:true}).getAttribute("aria-pressed"),"true");
  await press("预览材质");await press("应用装修");
  const c=page.getByLabel("拖动家具");await c.scrollIntoViewIfNeeded();
  const rect=await c.boundingBox(),unit=Math.min(rect.width/9,rect.height/8);
  const args=[rect.x+rect.width/2,rect.y+rect.height/2-unit*(.9285+.45*.3714)];
  if(mobile)await page.touchscreen.tap(...args);else await page.mouse.click(...args);
  await press("墙纸与配色");await press("蜂蜜");await press("预览材质");
  await page.getByText(/测试椅 · 家具改色/).waitFor();
  await page.screenshot({path:mobile?"palette-mobile.png":"palette-desktop.png"});
  await press("应用装修");await press("返回建造");
  async function check(){
    assert.equal(await svg.locator('line[stroke="#5184ae"]').count(),4);
    assert.equal(await svg.locator('rect[fill="#e3a344"]').count(),1);
    assert.equal(await svg.locator('rect[fill="#b4513c"]').count(),3);
  }
  await check();await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
  await page.reload();await page.addScriptTag({content:app});await press("主人");await press(label);
  await press("本机蓝图");await press("恢复版本 1");await svg.waitFor();await check();
  console.log("selection, marquee, blocked copy, move, room tint, undo, wallpaper, per-chair preview, reload PASS");
  await page.close();continue;
}
if(process.env.Y2_CONSTRUCT_ONLY==="1"){
  page.setDefaultTimeout(18000);
  const svg=page.getByLabel("建造平面图");
  const box=()=>svg.evaluate(s=>[s.viewBox.baseVal.x,s.viewBox.baseVal.width]);
  await press("示例书房");await press("调整");
  await press("免费家具");await press("琴叶盆栽");await press("选好去摆放");
  await svg.scrollIntoViewIfNeeded();
  const r=await svg.boundingBox(),cx=r.x+r.width/2,cy=r.y+r.height/2;
  if(mobile){
    const session=await page.context().newCDPSession(page);
    const send=(type,touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
    const points=d=>[{id:1,x:cx-d,y:cy},{id:2,x:cx+d,y:cy}];
    await send("touchStart",points(38));await send("touchMove",points(77));await send("touchEnd",[]);
  }else{
    await page.mouse.move(cx,cy);await page.mouse.wheel(0,-90);
  }
  await page.waitForFunction(()=>document.querySelector("svg").viewBox.baseVal.width<8399);
  const zoomed=await box();
  assert.equal(await svg.getByText("琴叶盆栽").count(),0);
  await press("平移");
  await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+34,cy,{steps:4});await page.mouse.up();
  assert.ok((await box())[0]<zoomed[0]);
  await press("视图复位");assert.deepEqual(await box(),[-200,8400]);
  await press("取消操作");
  await page.evaluate(()=>{
    const listen=HTMLCanvasElement.prototype.addEventListener;
    window.rendererStarts=0;
    HTMLCanvasElement.prototype.addEventListener=function(type,...args){
      if(type==="webglcontextlost"&&this.getAttribute("aria-label")==="拖动家具")window.rendererStarts++;
      return listen.call(this,type,...args);
    };
  });
  await press("三维装修");
  const c=page.getByLabel("拖动家具");
  async function ground(x,z){
    await c.scrollIntoViewIfNeeded();
    const b=await c.boundingBox(),unit=Math.min(b.width/9,b.height/8);
    const coords=[b.x+b.width/2+(x-4)*unit,b.y+b.height/2+(z-3.5)*unit*.928477];
    await (mobile?page.touchscreen.tap(...coords):page.mouse.click(...coords));
  }
  await press("建隔墙");await ground(5.5,1);await page.getByText(/橙点为起点/).waitFor();
  await ground(5.5,5);await page.getByText("待建 · 带门隔墙").waitFor();
  await page.screenshot({path:mobile?"divider-mobile.png":"divider-desktop.png"});
  await press("放弃预览");
  await ground(5.5,1);await ground(5.5,5);await press("应用装修");
  await press("拆隔墙");await ground(5.5,2);await press("应用装修");
  await press("撤销装修");
  assert.equal(await page.evaluate(()=>window.rendererStarts),1);
  await press("添加家具");await press("琴叶盆栽");await press("选好去摆放");
  await ground(2,2);await press("应用装修");await press("返回建造");
  await page.getByText(/2 间 · 24/).waitFor();
  await svg.getByText("琴叶盆栽").waitFor();
  await press("撤销");assert.equal(await svg.getByText("琴叶盆栽").count(),0);
  console.log("zoom, pan, no phantom placement, divider preview, removal, undo, 3D placement PASS");
  await page.close();continue;
}
if(process.env.Y2_BUILD_ONLY==="1"){
  page.setDefaultTimeout(15000);
  const svg=page.getByLabel("建造平面图"),touch=mobile?await page.context().newCDPSession(page):null;
  const plants=svg.getByText("琴叶盆栽",{exact:true});
  const at=()=>plants.first().evaluate(n=>n.parentElement.getAttribute("transform"));
  async function drag(from,to,expected,cancel=false){
    await svg.scrollIntoViewIfNeeded();
    const [a,b]=await svg.evaluate((s,points)=>points.map(([x,y])=>{
      const p=new DOMPoint(x*500,y*500).matrixTransform(s.getScreenCTM());return {x:p.x,y:p.y};
    }),[from,to]);
    if(touch){
      for(const [type,p] of [["touchStart",a],["touchMove",b]])
        await touch.send("Input.dispatchTouchEvent",{type,touchPoints:[p]});
    }else{
      await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:6});
    }
    await svg.locator('[data-preview="'+expected+'"]').waitFor();
    if(expected==="blocked")await page.screenshot({path:mobile?"blocked-mobile.png":"blocked-desktop.png"});
    if(touch)await touch.send("Input.dispatchTouchEvent",{type:cancel?"touchCancel":"touchEnd",touchPoints:[]});
    else{
      if(cancel)await svg.evaluate(s=>s.dispatchEvent(new PointerEvent("pointercancel",{pointerId:1,bubbles:true})));
      await page.mouse.up();
    }
    await svg.locator("[data-preview]").waitFor({state:"detached"});
  }
  await press("矩形房间");await drag([14,10],[2,2],"ready");
  await page.getByText(/24 m²/).waitFor();
  await press("撤销");assert.equal(await svg.locator("line").count(),0);
  await press("重做");await press("装门");await grid(8,10);
  await press("免费家具");await press("琴叶盆栽");await press("选好去摆放");
  await grid(4,4);await plants.waitFor();
  await drag([4,4],[6.5,5],"ready",true);assert.equal(await at(),"translate(2000 2000)");
  await drag([4,4],[6.5,5],"ready");assert.equal(await at(),"translate(3250 2500)");
  await drag([6.5,5],[2,5],"blocked");
  await page.getByRole("alert").waitFor();assert.equal(await at(),"translate(3250 2500)");
  await press("取消操作");await grid(6.5,5);await press("原地转 90°");
  await grid(6.5,5);await press("朝向 → ↻");await press("复制家具");
  await press("连续摆放");await press("吸附 25 厘米");
  await grid(9,5);await grid(11,5);assert.equal(await plants.count(),3);
  await grid(9,5);await page.getByText("家具占地重叠").waitFor();assert.equal(await plants.count(),3);
  await press("取消操作");await page.keyboard.press("Control+z");await plants.nth(2).waitFor({state:"detached"});assert.equal(await plants.count(),2);
  await page.keyboard.press("Control+Shift+z");await plants.nth(2).waitFor();assert.equal(await plants.count(),3);
  await grid(9,5);await page.keyboard.press("Escape");await svg.waitFor();
  await press("画墙");await drag([8,2],[8.8,8],"ready");
  await svg.locator('line[x1="4000"][x2="4000"][y2="4000"]').waitFor({state:"attached"});
  await press("取消操作");await press("撤销");
  await page.screenshot({path:mobile?"build-mobile.png":"build-desktop.png"});
  console.log("rectangle, drag, cancel, collision, rotate, copy, repeat, shortcuts and wall snap PASS");
  await page.close();continue;
}
if(process.env.Y2_DECOR_ONLY==="1"){
  await press("森间模板");await press("免费家具");await press("单人床");await press("选好去摆放");
  await grid(4,20);await press("三维装修");
  const c=page.getByLabel("拖动家具");await c.waitFor();
  const rect=await c.boundingBox(),unit=Math.min(rect.width/17,rect.height/15);
  const x=rect.x+rect.width/2-4*unit,y=rect.y+rect.height/2-4.5*unit*.9285-.75*unit*.3714;
  if(mobile){
    const session=await page.context().newCDPSession(page);
    for(const [type,dx] of [["touchStart",0],["touchMove",-.5],["touchEnd",0]])
      await session.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x+dx*unit,y}]});
  }else{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-unit*.5,y,{steps:5});await page.mouse.up();
  }
  await press("应用装修");await press("撤销装修");await press("浅石灰");await press("放弃预览");await press("胡桃木");await press("应用装修");
  await press("撤销装修");await press("浅石灰");await press("应用装修");await press("返回建造");
  await press("居民生活");await press("暂停");await press("小睡");await press("4×");
  await page.locator('div[aria-live="off"]').filter({hasText:/安静 · 睡眠 · 上床睡觉/}).waitFor({timeout:24000});
  await press("暂停");
  const clock=await page.locator("header strong").textContent();
  await press("暂停装修");await press("浅橡木");await press("应用装修");
  await press("撤销装修");await press("胡桃木");await press("应用装修");
  await press("返回生活");
  await page.locator('div[aria-live="off"]').filter({hasText:/安静 · 睡眠 · 上床睡觉/}).waitFor();
  assert.equal(await page.locator("header strong").textContent(),clock);
  assert.equal(await page.getByRole("button",{name:"暂停",exact:true}).getAttribute("aria-pressed"),"true");
  console.log("sleep, clock and pause survive renovation and undo PASS");
  await press("街区全景");await page.locator('canvas[data-scene="community"]').waitFor();
  await page.getByText(/社区 · 40/).click();await press("参观研究所");await press("4×");
  await page.getByText(/安静 · 研究所 · 参观/).waitFor({timeout:24000});await press("暂停");
  await page.getByText(/社区 · 40/).click();
  await press("观察住宅");await page.locator('canvas[data-scene="home"]').waitFor();
  await page.getByText("居民活动建议").click();await press("获取建议");
  await page.getByText(/本地规则 · 补充|设备模型 · 补充/).waitFor({timeout:9000});console.log(await page.getByText(/本地规则 · 补充|设备模型 · 补充/).textContent());await press("忽略建议");
  console.log("drag, cancel, finish, undo, sleep, district, advice PASS");await page.close();continue;
}
if(process.env.Y2_SYNC_ONLY==="1"){
  await press("示例书房");await press("本机蓝图");await press("刷新云端基线");await press("保存到云端");
  await page.getByText(/云端已更新到 v1/).waitFor();
  const diff=page.getByRole("region",{name:"云档差异"});
  for(const text of ["1 层墙纸不同","1 层地板不同",/颜色不同/])await diff.getByText(text).waitFor();
  assert.equal(await page.evaluate(()=>window.revisionCount()),1);
  await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
  await press("对比最新云档");await page.getByText(/云档 v1 · 仅本机 0 件/).waitFor();
  assert.equal(await page.getByRole("button",{name:"保存到云端"}).count(),0);
  await press("刷新云端基线");await press("保存到云端");
  await page.getByRole("button",{name:"重试原请求"}).waitFor();
  assert.equal(await page.evaluate(()=>window.revisionCount()),2);
  await press("重试原请求");
  await page.getByText(/原请求保存为 v2，未重复写入/).waitFor();
  assert.equal(await page.evaluate(()=>window.revisionCount()),2);
  await press("对比最新云档");await diff.getByText("布局与装修一致").waitFor();
  await press("刷新云端基线");
  await page.getByLabel("云端修订").fill("1");await press("将旧版另存为最新");
  await page.getByText(/云端已保存 v3/).waitFor();
  const [download]=await Promise.all([page.waitForEvent("download"),press("导出 JSON")]);
  const file=await download.path();
  const kept=JSON.parse(require("node:fs").readFileSync(file,"utf8")).levels[0];
  assert.equal(kept.walls.length,4);
  assert.equal(kept.wallpaper,undefined);assert.equal(kept.items[0].tint,undefined);
  assert.equal(await page.evaluate(()=>window.revisionCount()),3);
  await press("载入到画布");await page.getByText(/24 m²/).waitFor();
  await press("本机蓝图");await page.getByLabel("导入蓝图文件").setInputFiles({name:"bad.json",mimeType:"application/json",buffer:Buffer.from("{}")});
  await page.getByText(/当前草稿保留/).waitFor();
  await page.getByLabel("导入蓝图文件").setInputFiles(file);await page.getByText(/24 m²/).waitFor();
  await press("本机蓝图");await press("刷新云端基线");
  await page.getByText(/私有分享 ·/).click();await press("查询权限");await press("确认分享 v3 给多啦A");
  await page.getByText("已授权 v3").waitFor();
  await page.evaluate(()=>window.switchMap(true));await press("查看受邀平面图");
  await page.getByLabel("1F 只读平面图").waitFor();await press("关闭平面图");
  await page.evaluate(()=>window.switchMap(false));await press(label);
  await press("本机蓝图");await press("刷新云端基线");
  await page.getByText(/私有分享 ·/).click();await press("查询权限");await press("撤销访问");
  await page.getByText("未授权").waitFor();
  await page.evaluate(()=>window.switchMap(true));await press("查看受邀平面图");
  await page.getByText(/暂无可用的共享/).waitFor();
  console.log("conflict diff + local backup + lost ACK + replay + restore + JSON + visit + revoke PASS");await page.close();continue;
}
if(process.env.Y2_WORLDS_ONLY==="1"){
  await press("示例书房");await press("本机蓝图");
  await page.getByLabel("蓝图名").fill("松林");await press("保存新版本");
  await page.getByText("已保存版本 1").waitFor();
  await page.getByText("切换本机世界").click();await press("新建空地");
  await press("本机蓝图");await page.getByLabel("蓝图名").fill("海边");await press("保存新版本");
  await page.getByText("已保存版本 2").waitFor();
  await page.getByText("切换本机世界").click();await press("打开 松林 #1");
  await page.getByText(/24 m²/).waitFor();
  await press("本机蓝图");await page.getByText("切换本机世界").click();await press("复制建筑到新世界");
  await press("本机蓝图");await page.getByLabel("蓝图名").fill("林间");await press("保存新版本");
  await page.getByText("已保存版本 3").waitFor();await page.getByText("切换本机世界").click();
  assert.equal(await page.getByRole("button",{name:/打开 .* #/}).count(),3);
  console.log("create + switch + copy PASS");await page.close();continue;
}
if(process.env.Y2_PROPOSE_ONLY==="1"){
  await press("示例书房");await press("摆放提案");await press("预览提案");
  await page.getByText(/新增 2 件琴叶盆栽/).waitFor();await press("取消");
  assert.equal(await page.getByText("琴叶盆栽",{exact:true}).count(),0);
  await press("摆放提案");await press("预览提案");await press("确认整组摆放");
  assert.equal(await page.getByText("琴叶盆栽",{exact:true}).count(),2);
  await press("撤销");assert.equal(await page.getByText("琴叶盆栽",{exact:true}).count(),0);
  await press("重做");await press("进屋体验");await page.locator("canvas[data-floor='1']").waitFor();
  console.log("propose + cancel + confirm + history PASS");await page.close();continue;
}
if(process.env.Y2_COMMUNITY_ONLY==="1"){
  await press("森间模板");await press("居民生活");await press("暂停");
  await page.getByText(/社区 · 40/).click();await press("购买餐食");await press("购买餐食");
  await page.getByText(/社区 · 32/).waitFor();await press("出门值班");await press("12×");
  await page.getByText(/社区 · 62/).waitFor({timeout:28000});
  await page.getByText(/安静 · 本地/).waitFor({timeout:10000});
  await press("出门值班");await page.getByText(/今天已值班/).waitFor();
  console.log("commute, wages, meal, dedup PASS");await page.close();continue;
}
if(process.env.Y2_THREE_ONLY==="1"){
  await press("森间模板");await press("居民生活");await press("暂停");
  const view=page.locator("canvas[data-floor]");
  await view.waitFor({timeout:20000});
  assert.equal(await view.getAttribute("data-visible"),"7");
  assert.ok(Number(await view.getAttribute("data-calls"))>0);
  await press("Hana");await press("跟近");
  await page.locator('canvas[data-focus="Hana"]').waitFor();
  const snapshot=()=>view.screenshot({timeout:20000});
  const original=await snapshot();
  await page.getByText(/Hana 的游戏档案/).click();
  await page.getByLabel("衣色",{exact:true}).selectOption("4");
  
  await page.getByText(/Hana 的游戏档案/).click();
  assert.ok(!original.equals(await snapshot()),"paused wardrobe should redraw");
  await press("接管");await press("平面图");await page.getByLabel("居民平面图").waitFor();
  await press("三维观察");await view.waitFor();
  await page.locator('div[aria-live="off"]').filter({hasText:/Hana · 接管/}).waitFor();
  await press("恢复自主");await press("全景");await press("2F");
  await page.locator('canvas[data-floor="2"]').waitFor();
  await press("1F");await press("4×");
  await page.getByText(/生活记录 · [1-9]/).waitFor({timeout:25000});
  await press("暂停");
  console.log("3D calls",await view.getAttribute("data-calls"));
  await view.screenshot({path:mobile?"life-m.png":"life-d.png"});
  await view.evaluate(c=>c.dispatchEvent(new Event("webglcontextlost")));
  await page.getByText(/三维显示不可用/).waitFor();
  await page.getByLabel("居民平面图").waitFor();
  await press("返回建造");await press("居民生活");await view.waitFor();
  await press("暂停");await press("小睡");await press("跟近");await press("4×");
  await page.locator('div[aria-live="off"]').filter({hasText:/安静 · 睡眠/}).waitFor({timeout:28000});
  await press("暂停");await page.locator('canvas[data-floor="2"]').waitFor();
  await view.screenshot({path:mobile?"life-sleep-m.png":"life-sleep-d.png"});
  await press("接管");
  await page.locator('div[aria-live="off"]').filter({hasText:/安静 · 接管/}).waitFor();
  console.log("3D, floor, takeover, context fallback, reopen and sleep PASS");await page.close();continue;
}
if(process.env.Y2_ENV_ONLY==="1"){
  await press("森间模板");await press("居民生活");await press("暂停");
  await press("关闭环境效果");await press("接管");await press("陪小橘玩球");await press("陪小橘玩球");
  await page.getByText(/亲密 5 · 小橘在休息/).waitFor();
  await press("返回建造");await press("居民生活");await press("开启环境效果");
  await page.getByText(/亲密 5/).waitFor();
  console.log("weather, play cooldown, reopen PASS");await page.close();continue;
}
if(process.env.Y2_LIFE_ONLY==="1"){
  await press("森间模板");await press("居民生活");
  await press("平面图");await page.locator("svg circle").first().waitFor();
  await press("接管");await page.locator('div[aria-live="off"]').filter({hasText:/安静 · 接管/}).waitFor();
  await press("恢复自主");await press("12×");
  await page.getByText(/生活记录 · [1-9]/).waitFor({timeout:20000});
  await press("暂停");await press("2F");await press("保存生活");
  await page.getByText(/需求和时间已存本机/).waitFor();
  await press("返回建造");await press("居民生活");
  await page.locator("details summary").filter({hasText:"生活记录"}).click();await page.getByText(/恢复生活进度/).waitFor();
  await page.getByText(/安静 的游戏档案/).click();
  await page.getByLabel("职业",{exact:true}).selectOption("工程师");
  await page.getByLabel("偏好",{exact:true}).selectOption("咖啡");
  await page.getByLabel("发型",{exact:true}).selectOption("3");
  await page.getByLabel("脸型",{exact:true}).selectOption("2");
  await page.getByLabel("衣色",{exact:true}).selectOption("5");
  await page.getByLabel("游戏记忆").fill("看过星空");await press("记录记忆");
  await press("更正");await page.getByLabel("游戏记忆").fill("屋顶上看星空");await press("保存更正");
  await press("返回建造");await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
  await page.reload();await page.addScriptTag({content:app});await press("主人");await press(label);
  await press("本机蓝图");await press("恢复版本 1");await press("居民生活");
  await page.getByText(/安静 的游戏档案 · 工程师/).click();
  for(const [key,val] of [["发型","3"],["脸型","2"],["衣色","5"]])
    assert.equal(await page.getByLabel(key,{exact:true}).inputValue(),val);
  await press("恢复造型");
  assert.equal(await page.getByLabel("发型",{exact:true}).inputValue(),"0");
  await page.getByText("屋顶上看星空",{exact:true}).waitFor();await press("删除记忆");
  assert.equal(await page.getByText("屋顶上看星空",{exact:true}).count(),0);
  console.log("seven residents + takeover + resume + profiles PASS");await page.close();continue;
}
if(process.env.Y2_STUDIO_ONLY==="1"){
  await press("森间模板");await page.getByText(/3 间 · 180/).waitFor();
  assert.equal(await page.getByText("办公椅",{exact:true}).count(),6);
  await press("二层");assert.equal(await page.getByText("办公椅",{exact:true}).count(),8);
  await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
  await press("返回画布");await press("撤销");await page.getByText("森间模板",{exact:true}).waitFor();
  await press("本机蓝图");await press("恢复版本 1");
  await press("进屋体验");await page.locator("canvas[data-floor='1']").waitFor();
  await press("返回编辑");await press("退出");await press("清空并退出");
  console.log("editable studio + save + enter PASS");await page.close();continue;
}
if(process.env.Y2_SEATS_ONLY==="1"){
  await press("示例书房");await grid(8,5);
  await press("免费家具");await press("双人沙发");await press("选好去摆放");await grid(8,5);
  await page.getByText("双人沙发",{exact:true}).waitFor();
  await press("进屋体验");
  const canvas=page.locator("canvas[data-floor='1']");
  await canvas.waitFor();
  const r=await canvas.boundingBox();
  // Target the left cushion at (-0.4, 0.432, -3.425) relative to the camera X/Z.
  const dz=3.425,dy=1.58-.432,depth=dz*Math.cos(.14)+dy*Math.sin(.14);
  const scale=r.height/(2*Math.tan(Math.PI/5)*depth);
  const x=r.x+r.width/2-.4*scale,y=r.y+r.height/2+(dy*Math.cos(.14)-dz*Math.sin(.14))*scale;
  if(mobile)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  await page.getByRole("button",{name:"起身",exact:true}).waitFor({timeout:25000});
  await press("起身");await press("返回编辑");
  console.log("mesh pick + route + sit PASS");await page.close();continue;
}
for(const p of [[2,2],[14,2],[14,10],[2,10],[2,2]])await grid(...p);
await page.getByText(/24 m²/).waitFor();
await grid(8,10);await press('开窗');await grid(8,2);await press('放椅');await grid(8,5);
await press('画墙');await grid(11,2);await grid(11,10);
await page.getByText(/2 间 · 24/).waitFor();
await press('用途');await press('卧室');await grid(12,6);
await press('进屋体验');await page.getByText(/卧室 不可达/).waitFor();
await press('装门');await grid(11,7);
await press('调整');await grid(11,7);await press('加长');await page.getByText(/宽 1.1 m/).waitFor();
await press('降低');await page.getByText(/高 2.1 m/).waitFor();
{
const [from,to]=await page.locator("svg").evaluate(svg=>[11,12].map(n=>{const p=new DOMPoint(n*500,2000).matrixTransform(svg.getScreenCTM());return [p.x,p.y]}));
if(mobile){
  const cdp=await page.context().newCDPSession(page);
  for(const [type,p] of [['touchStart',from],['touchMove',to],['touchEnd',null]])
    await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:p?[{x:p[0],y:p[1]}]:[]});
}else{
await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(...to,{steps:4});await page.mouse.up();
}
await page.getByText(/卧室 · 4㎡/).waitFor();
}
console.log("rooms, use, blocked, resize OK");
await press('拆除');await grid(8,10);await press("进屋体验");
await page.getByText(/无法进屋/).waitFor(); console.log("closed, door error OK");
await press("撤销");await press("进屋体验");await page.locator("canvas").waitFor();
assert.ok(await page.locator('canvas').evaluate(c=>c.width>0&&c.height>0&&!!c.getContext('webgl2')));
const forward=page.getByText("前进",{exact:true});
if(mobile){const r=await forward.boundingBox();const cdp=await page.context().newCDPSession(page);await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:r.x+10,y:r.y+10}]});await page.getByText("坐下",{exact:true}).waitFor({timeout:8000});await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
else{await page.keyboard.down('w');await page.getByText("坐下",{exact:true}).waitFor({timeout:8000});await page.keyboard.up('w')}
await press("坐下");await page.getByText('起身',{exact:true}).waitFor();await press("起身");await page.getByText('坐下',{exact:true}).waitFor();
await press("返回编辑");await press("重做");await press("进屋体验");await page.getByText(/无法进屋/).waitFor();
await press('退出');await press('继续建造');await press('退出');await press('清空并退出');await page.getByTestId("world-build-screen").waitFor({state:"detached"});console.log('partitions PASS');
await press(label);
for(const p of [[2,0],[14,0],[14,11],[2,11],[2,0]])await grid(...p);
await grid(8,11);await press("复制到二层");
await press("进屋体验");await page.getByText(/请先放置/).waitFor();
await press("楼梯朝右 ↻");await grid(8,5.6);
await press("放椅");await grid(11,4);
await press("一层");await press("进屋体验");
await page.locator('canvas[data-floor="1"]').waitFor();
await page.keyboard.down('w');
await page.getByRole("button",{name:"上楼",exact:true}).waitFor({timeout:12000});
await page.keyboard.up('w');await press("上楼");
await page.locator('canvas[data-floor="2"]').waitFor({timeout:30000});await press("下楼");
await page.locator('canvas[data-floor="1"]').waitFor({timeout:30000});
await press('返回编辑');await press('二层');await press('移除二层和楼梯');
await press('撤销');await press("二层");await page.locator("svg rect[rx='70']").waitFor();
console.log('storeys PASS');
await press("本机蓝图");await page.getByLabel("蓝图名").fill("两层小屋");
await press("保存新版本");await page.getByText("已保存版本 1").waitFor();
await press("返回画布");await press("移除二层和楼梯");await press("本机蓝图");
await press("保存新版本");await page.getByText("已保存版本 2").waitFor();
await page.reload();await page.addScriptTag({content:app});await press("主人");await press(label);
await press("本机蓝图");await press("恢复版本 1");await press("二层");
await page.locator("svg rect[rx='70']").waitFor();
await press("撤销");assert.equal(await page.getByRole("button",{name:"二层",exact:true}).count(),0);
await press("重做");await press("二层");
await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 3").waitFor();
await press("恢复版本 2");assert.equal(await page.getByRole("button",{name:"二层",exact:true}).count(),0);
console.log("archive reload + history PASS");
await press("免费家具");await page.getByLabel("搜索家具").fill("盆栽");await press("琴叶盆栽");
await press("选好去摆放");await grid(4,4);
await page.getByText("琴叶盆栽",{exact:true}).waitFor();
await press("免费家具");await press("自制书柜");await page.getByLabel("格数").fill("4");
await press("选好去摆放");await grid(11,3);
await press("免费家具");
await page.getByLabel("导入 GLB").setInputFiles({name:"stand.glb",mimeType:"model/gltf-binary",buffer:require("./stand.cjs")()});
await page.getByText(/本机模型 · 400/).waitFor();
await press("选好去摆放");await grid(11,7);
await press("本机蓝图");await press("保存新版本");await page.getByText("已保存版本 4").waitFor();
await page.reload();await page.addScriptTag({content:app});await press("主人");await press(label);
await press("本机蓝图");await press("恢复版本 4");
for(const name of ["琴叶盆栽","4 格书柜","本机模型"])await page.getByText(name,{exact:true}).waitFor();
await press("进屋体验");await page.locator("canvas[data-floor='1']").waitFor();
console.log("kit + shelf + GLB PASS");await page.close();
}
}finally{await browser.close()}
})().catch(e=>{console.log(e.message.slice(0,500));process.exitCode=1})
