import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {build} from "esbuild";
const product=path.resolve(process.argv[2]||"../../product"),base=import.meta.dirname;
const out=path.join(base,process.env.AUDIT_OUT||"out"),site=path.join(out,"site"),ev=path.join(out,"evidence");
for(const p of [out,site,ev])fs.mkdirSync(p,{recursive:true});
const moduleDir=path.join(base,"node_modules");
const pin=process.env.PRODUCT_SHA||"163b9df03e83980a7350921ecc06de3c2ecb396d";
const actual=execFileSync("git",["-C",product,"rev-parse","HEAD"],{encoding:"utf8"}).trim();
if(actual!==pin)throw Error("wrong product "+actual);
function run(label,file,args,cwd=product){
  const output=execFileSync(file,args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
  console.log(label+"\n"+output);
  fs.writeFileSync(path.join(ev,label+".txt"),output);
}
if(!fs.existsSync(path.join(product,"node_modules"))) fs.symlinkSync(moduleDir,path.join(product,"node_modules"),"dir");
const assets={".gz":"file",".jpg":"file",".png":"file",".webp":"file"};
await build({absWorkingDir:product,entryPoints:["tests/visibility-occlusion.test.ts","tests/god-floor-view.test.ts","tests/camera-follow.test.ts","tests/asset-runtime.test.ts","tests/asset-bundles.test.ts","tests/camera-input.test.ts","tests/reset-camera.test.ts","tests/camera-transition.test.ts","tests/render-quality.test.ts","tests/navigation-surface.test.ts","tests/performance-probe.test.ts","tests/static-map-batches.test.ts","tests/prepared-assets.test.ts","tests/navigation-index.test.ts","tests/runtime-clock.test.ts","tests/world-manager.test.ts","tests/content-manifest.test.ts","tests/motion-presentation.test.ts","tests/directional-navigation.test.ts","tests/task-board-data.test.ts","tests/coffee-carry.test.ts","tests/lounger-motion.test.ts","tests/lounger-map-compatibility.test.ts"].filter(x=>fs.existsSync(path.join(product,x))),bundle:true,format:"esm",platform:"node",packages:"external",loader:assets,assetNames:"assets/[name]-[hash]",outdir:path.join(out,"unit"),outExtension:{".js":".mjs"}});
const units=fs.readdirSync(path.join(out,"unit")).filter(n=>n.endsWith(".test.mjs")).map(n=>path.join(out,"unit",n));
run("unit",process.execPath,["--test",...units],product);
run("building-ui-removed",process.execPath,["--test","tests/building-ui-removed.test.ts"],product);
run("strict-types",process.execPath,[path.join(moduleDir,"typescript/bin/tsc"),"--noEmit","--strict","--noUncheckedIndexedAccess","--noUnusedLocals","--noUnusedParameters","--skipLibCheck","--target","ES2022","--module","preserve","--moduleResolution","bundler","--lib","ES2022,DOM","client/src/globals.d.ts",...["plugins","maps","engine"].flatMap(dir=>fs.readdirSync(path.join(product,"client/src",dir)).filter(n=>n.endsWith(".ts")).map(n=>path.join("client/src",dir,n))),"client/src/avatars.ts"]);
function once(s,from,to){const first=s.indexOf(from);if(first<0||s.indexOf(from,first+from.length)!==-1)throw Error("test hook must match once: "+from);return s.replace(from,to)}
const fixture=path.join(product,process.env.ENCOUNTER_AUDIT==="1"?"tests/fixtures/encounter-dialogue-preview.tsx":"tests/fixtures/office-scene-preview.tsx");
await build({absWorkingDir:product,entryPoints:["y2-audit-entry"],outdir:site,entryNames:"app",format:"esm",bundle:true,jsx:"automatic",platform:"browser",target:"es2022",nodePaths:[moduleDir],loader:assets,assetNames:"assets/[name]-[hash]",define:{"process.env.NODE_ENV":JSON.stringify("production")},plugins:[{
name:"isolated-entry-observation",
setup(b){
  b.onResolve({filter:/^y2-audit-entry$/},()=>({path:"entry",namespace:"audit"}));
  b.onLoad({filter:/^entry$/,namespace:"audit"},()=>({contents:"import "+JSON.stringify(path.join(base,"audit-client.mjs"))+"; import "+JSON.stringify(fixture)+";",loader:"js",resolveDir:product}));
  b.onResolve({filter:/^@hatch\/space-sdk\/fields$/},()=>({path:"fields",namespace:"audit"}));
  // Isolated renderer has no real Muse RPC connection. A surprise call fails closed.
  b.onResolve({filter:/^@hatch\/space-sdk\/client$/},()=>({path:"sdk-client",namespace:"audit"}));
  b.onLoad({filter:/^sdk-client$/,namespace:"audit"},()=>({contents:"export const createActionClient=()=>new Proxy({}, {get:(_,name)=>()=>{throw Error('isolated fixture refuses RPC '+String(name))}})",loader:"js"}));
  b.onLoad({filter:/^fields$/,namespace:"audit"},()=>({contents:"export const actionFields=()=>({encounterChat:{message:{maxLength:300}}})",loader:"js"}));
  b.onLoad({filter:/OfficeScene\.tsx$/},args=>{
    let s=fs.readFileSync(args.path,"utf8");
    // Observation only: build-time in-memory transform, not a product edit.
    if(process.env.ENCOUNTER_AUDIT==="1"){
    s=once(s,"return buildOfficeScene();","if(window.__Y2_ENCOUNTER_DOM_ONLY){setSceneReady(true);setPlayable(true);setLoadStatus({stage:\"ready\",loaded:7,total:7,attempt:1});return;}return buildOfficeScene();");
    s=once(s,"const id = `local-${personId}-${Date.now()}`;","if(window.__Y2_ENCOUNTER_AUDIT)window.__encounterBubbles.push({personId,text});const id = `local-${personId}-${Date.now()}`;");
    s=once(s,"      {!sceneReady && !webglError && (","      {window.__Y2_ENCOUNTER_DOM_ONLY&&<div style={{position:\"absolute\",zIndex:100,top:32,left:4,background:\"white\"}}><button aria-label=\"夹具打开多啦A\" onClick={()=>openDialogue(1)}>多啦A</button><button aria-label=\"夹具打开Gemini\" onClick={()=>openDialogue(5)}>Gemini</button></div>}\n      {!sceneReady && !webglError && (");
    }
    s=once(s,' with { type: "macro" }',"");
    // HD comparison freezes only the simulation at a real rendered pose.
    // The renderer, draw submission, material updates, quality, and leases are
    // unchanged. Other scenarios never enable this test-only gate.
    // Replay supplies only the fixed clock's elapsed input; actual
    // input routing, movement, collisions, meshes and rendering still run.
    s=once(s,"const dt = Math.min(0.20, Math.max(0, frameMs / 1000));","const dt = Math.min(0.20, Math.max(0, window.__y2Audit.cameraFrame(frameMs) / 1000));");
    const motionStart=s.indexOf("const tick=runtimeClock.advance(frameMs);");
    const motionEnd=s.indexOf("        if (ms - lastPosSave > 1000)",motionStart);
    if(motionStart<0||motionEnd<motionStart)throw Error("runtime clock observation anchor missing");
    const motion=s.slice(motionStart,motionEnd);
    s=once(s,motion,"if(!window.__y2Audit.frozenPose){"+motion.replace("runtimeClock.advance(frameMs)","runtimeClock.advance(window.__y2Audit.clockFrame(frameMs))").replace("refreshActionAnchors(dt);","window.__y2Audit.observeClock({tick,clock:runtimeClock.snapshot(),poseUpdates:poseUpdates-oldPose,mixerUpdates:mixerUpdates-oldMixers,position:controlledActor().root.position.toArray(),visual:controlledActor().visualPose??null,model:controlledActor().model?.position.toArray(),heading:controlledActor().heading,manualSpeed:control.manualSpeed});refreshActionAnchors(dt);")+"}");
    const chatGuard=s.includes("if (!propsRef.current.autonomyEnabled && !flagsRef.current.paused && ms >= nextChatAt)")?
      "if (!propsRef.current.autonomyEnabled && !flagsRef.current.paused && ms >= nextChatAt)":
      "if (!flagsRef.current.paused && ms >= nextChatAt)";
    if(s.includes(chatGuard))s=once(s,chatGuard,chatGuard.replace("if (","if (!window.__y2Audit.frozenPose && "));
    if(s.includes("stepVisitorCamera(dt);"))s=once(s,"stepSparks();\n        stepVisitorCamera(dt);","if(!window.__y2Audit.frozenPose)stepSparks();\n        stepVisitorCamera(dt);");
    else s=once(s,"stepSparks();\n        moveGodCam(dt);","if(!window.__y2Audit.frozenPose)stepSparks();\n        moveGodCam(dt);");
    s=once(s,"function geometryClearance(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number,following=false){","function geometryClearance(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number,following=false){window.__y2Audit.cameraCollision();");
    // Diagnostic observers on the real native events and original hit
    // results. No changes to event classification, picking or navigation.
    s=once(s,"const onPointerDown = (e: PointerEvent) => {","const onPointerDown = (e: PointerEvent) => {window.__y2Audit.pointerSample({what:'down',timestamp:e.timeStamp,x:e.clientX,y:e.clientY,pointerType:e.pointerType,ready:worldReported,worldPlayable,domTag:document.elementFromPoint(e.clientX,e.clientY)?.tagName,paused:flagsRef.current.paused});");
    s=once(s,"if(pointers.has(e.pointerId)&&pick&&pointers.size===2&&gesture){","window.__y2Audit.pointerSample({what:'end',timestamp:e.timeStamp,x:e.clientX,y:e.clientY,wasTap,pick,multiTouch,rawTap:tap?{...tap}:null,elapsed:tap?performance.now()-tap.t:null});if(pointers.has(e.pointerId)&&pick&&pointers.size===2&&gesture){");
    s=once(s,"const id=castRay(e.clientX,e.clientY);","const id=castRay(e.clientX,e.clientY);window.__y2Audit.pointerSample({what:'hit',id,x:e.clientX,y:e.clientY});");
    s=once(s,"const hit=groundHit(screenX,screenY),exact=exactGround(hit);","const hit=groundHit(screenX,screenY),exact=exactGround(hit);window.__y2Audit.pointerSample({what:'ground',screenX,screenY,exact,hit:hit?.point.toArray()??null});");
    const frameApply=s.includes("        applyCamera(dt);")?"        applyCamera(dt);":"        applyCamera();";
    s=once(s,frameApply,"        {const t=performance.now();"+frameApply.trim()+"window.__y2Audit.cameraTiming(performance.now()-t);}");
    s=once(s,"for(const object of mountedObjects)object.update(","if(!window.__y2Audit.frozenPose)for(const object of mountedObjects)object.update(");

    if(s.includes("staticBatches?.prepareFrame(cam,!renderer.shadowMap.enabled);"))s=once(s,"staticBatches?.prepareFrame(cam,!renderer.shadowMap.enabled);","window.__y2Audit.frameCamera(cam);staticBatches?.prepareFrame(cam,!renderer.shadowMap.enabled);");
    if(s.includes("function OfficeSceneRuntime"))s=once(s,"try {renderer.render(scene, cam);}catch(err){","try {if(propsRef.current.worldActive)window.__y2Audit.before(renderer,scene,cam,targets,actors,building,castRay,castGround,control,geometryClearance,(id)=>{const st=actionAnchors.find(o=>o.station.id===id)?.station;return {worldPlayable,worldReported,paused:flagsRef.current.paused,dialogue:!!dialogueRef.current,active:propsRef.current.worldActive,station:st??null,blocked:st?stationBlocked(controlledActor(),st):null};});renderer.render(scene, cam);if(propsRef.current.worldActive)window.__y2Audit.after();}catch(err){");
    else s=once(s,"renderer.render(scene, cam);\n        adaptQuality(frameMs);","window.__y2Audit.before(renderer,scene,cam,targets,actors,building,castRay);\n        renderer.render(scene, cam);\n        window.__y2Audit.after();\n        adaptQuality(frameMs);");
    return {contents:s,loader:"tsx"};
  });
  b.onLoad({filter:/office-scene-preview\.tsx$/},args=>{
    let s=once(fs.readFileSync(args.path,"utf8"),"onHotspot={()=>{}} onSelectMember={()=>{}}","onHotspot={(id)=>window.__y2Audit.hit(id)} onSelectMember={(m)=>window.__y2Audit.hit('person:'+m.id)} onBossClick={()=>window.__y2Audit.hit('boss')}");
    s=once(s,"root.render(<OfficeScene","function ControlledFixture(){window.__crossingEncounterHookInstalled=true;const [selected,setSelected]=React.useState(0);const [speeches,setSpeeches]=React.useState({});React.useEffect(()=>{window.__Y2_TEST_SPEECH=(id,text)=>setSpeeches({0:{id,text,kindLabel:\"夹具\",at:Date.now()}});return ()=>{delete window.__Y2_TEST_SPEECH}},[]);return <><button aria-label='夹具切换Hana' style={{position:'absolute',zIndex:100,left:1,top:1,opacity:.7,fontSize:10}} onClick={()=>setSelected(2)}>Hana</button><OfficeScene");
    s=once(s,"attentionCount={1}","attentionCount={window.__Y2_STAIR_IDLE_OFFICE?0:1}");
    s=once(s,"controlledId={0}","controlledId={selected} speeches={speeches} onEncounterChat={async (...args)=>{window.__crossingEncounterCalls.push(args);throw Error(\"isolated crossing fixture callback called\")}} onSpeechClick={(id,s)=>window.__y2Audit.hit(\"speech:\"+id+\":\"+s.id)}");
    // Independent clear-lane staircase test: supplied busy-member props
    // are factual fixture states, not bypasses of the engine's physics.
    s=once(s,"];\n// The real component", "].map(m=>(window.__Y2_CLEAR_STAIRS||window.__Y2_CROSSING&&m.id!==1?{...m,status:'busy' as const}:m));\n// The real component");
    s=once(s,"/>);","/></>}; root.render(<ControlledFixture/>);");
    return {contents:s,loader:"tsx"};
  });
}}]});
const css='@import "tailwindcss";\n@source '+JSON.stringify(path.join(product,"client/src"))+';\nhtml,body,#root{height:100%;margin:0;overflow:hidden;background:#c9dbd4}body{font-family:system-ui,sans-serif}#root{position:relative}';
fs.writeFileSync(path.join(base,"preview-input.css"),css);
run("fixture-css",process.execPath,[path.join(moduleDir,"@tailwindcss/cli/dist/index.mjs"),"-i",path.join(base,"preview-input.css"),"-o",path.join(site,"app.css"),"--minify"],base);
fs.writeFileSync(path.join(site,"index.html"),'<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="./app.css"><body><div id="root"></div><script type="module" src="./app.js"></script></body></html>');
// Separate minimal asset-runtime entry, independent of any real Muse data.
await build({stdin:{contents:"import {AssetSession,assetCacheStats,clearAssetCache,sameOriginUrl} from "+JSON.stringify(path.join(product,"client/src/plugins/assetRuntime.ts"))+"; import {glbResource} from "+JSON.stringify(path.join(product,"client/src/plugins/types.ts"))+"; window.__y2OriginProbe={AssetSession,assetCacheStats,clearAssetCache,sameOriginUrl,glbResource};",resolveDir:product,loader:"ts"},bundle:true,format:"esm",platform:"browser",outfile:path.join(site,"origin-probe.js")});
// Independent data-pack entry renders one real existing authorized asset.
const packSource=fs.readFileSync(path.join(base,"content-pack-client.mjs"),"utf8").replaceAll("__PRODUCT__",product);
await build({stdin:{contents:packSource,resolveDir:product,loader:"js"},outdir:site,entryNames:"content-pack-probe",bundle:true,format:"esm",platform:"browser",target:"es2022",nodePaths:[moduleDir],loader:assets,assetNames:"assets/[name]-[hash]"});
fs.writeFileSync(path.join(site,"content-pack.html"),'<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><body style="margin:0;background:#f6f0e7"><script type="module" src="./content-pack-probe.js"></script></body></html>');
console.log("PASS isolated OfficeScene renderer entry + CSS; product SHA",actual);
fs.writeFileSync(path.join(ev,"product-sha.txt"),actual+"\n");
