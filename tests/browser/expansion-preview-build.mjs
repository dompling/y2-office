import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
const product=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../.."),out=path.resolve(process.argv[2]??"/tmp/y2-expansion-preview");
fs.mkdirSync(out,{recursive:true});
const deps=path.join(product,"node_modules");
execFileSync(process.execPath,[path.join(product,"scripts/generate-compiled-delivery.mjs")],{cwd:product,stdio:"inherit"});
await build({absWorkingDir:product,entryPoints:{"draft":"tests/fixtures/expansion-draft-preview.ts","gym-draft":"tests/fixtures/gym-draft-preview.ts","runtime":"tests/fixtures/expansion-runtime-preview.tsx","live":"tests/fixtures/expansion-live-bridge-preview.tsx"},outdir:out,
 bundle:true,format:"esm",jsx:"automatic",platform:"browser",target:"es2022",loader:{".glb":"file",".gz":"file",".jpg":"file",".png":"file",".webp":"file"},
 assetNames:"assets/[name]-[hash]",define:{"process.env.NODE_ENV":"\"production\""},plugins:[{name:"isolated-fixture",setup(b){
 b.onResolve({filter:/^@hatch\/space-sdk\/fields$/},()=>({path:"fields",namespace:"isolated"}));
 b.onResolve({filter:/^@hatch\/space-sdk\/client$/},()=>({path:"rpc",namespace:"isolated"}));
 b.onLoad({filter:/^rpc$/,namespace:"isolated"},()=>({contents:"export const createActionClient=()=>new Proxy({}, {get:(_,name)=>()=>{throw Error('isolated fixture refuses RPC '+String(name))}})",loader:"js"}));
 b.onLoad({filter:/^fields$/,namespace:"isolated"},()=>({contents:"export const actionFields=()=>({encounterChat:{message:{maxLength:300}}})",loader:"js"}));
 b.onLoad({filter:/OfficeScene\.tsx$/},a=>({contents:fs.readFileSync(a.path,"utf8").replace(' with { type: "macro" }',""),loader:"tsx"}));
 }}]});
fs.writeFileSync(path.join(out,"tailwind-in.css"),'@import '+JSON.stringify(path.join(deps,"tailwindcss/index.css"))+';\n@source '+JSON.stringify(path.join(product,"client/src"))+';\nhtml,body,#root{margin:0;width:100%;height:100%;overflow:hidden;background:#c9dbd4}body{font-family:system-ui,sans-serif}#root{position:relative}');
execFileSync(process.execPath,[path.join(deps,"@tailwindcss/cli/dist/index.mjs"),"-i",path.join(out,"tailwind-in.css"),"-o",path.join(out,"runtime.css"),"--minify"],{cwd:product,stdio:"inherit"});
fs.writeFileSync(path.join(out,"runtime.html"),'<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="./runtime.css"><body><div id="root"></div><script type="module" src="./runtime.js"></script></body></html>');
fs.writeFileSync(path.join(out,"draft.html"),'<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>html,body{width:100%;height:100%;margin:0;overflow:hidden}body{font-family:system-ui,sans-serif;color:#203d44;background:#dbe8e2}#view{position:absolute;inset:0;overflow:hidden;max-width:100vw}canvas{display:block;max-width:100%;max-height:100%}header{position:absolute;z-index:1;left:18px;top:18px;padding:14px 17px;border-radius:14px;background:#fcf9f1eb;box-shadow:0 4px 20px #34554320}h1{font-size:20px;margin:0 0 4px}p{font-size:12px;margin:4px 0}aside{position:absolute;bottom:18px;left:18px;background:#fcf9f1e9;border-radius:12px;padding:12px;font-size:12px;z-index:1}</style><body><div id="view"></div><header><h1>Y2 · 棋牌室扩建</h1><p>一楼共享入口 · 草稿俯视预览 · 不生效</p><p id="stats">正在加载原楼与蓝图...</p></header><aside>左侧：德州 6 席 &nbsp;·&nbsp; 右侧：川麻 4 席<br>绿色圆点：通过固定门洞的通道<br>预览隐藏新房墙体，真实场景保留碰撞</aside><script type="module" src="./draft.js"></script></body></html>');
fs.writeFileSync(path.join(out,"live.html"),fs.readFileSync(path.join(out,"runtime.html"),"utf8").replace("./runtime.js","./live.js"));
fs.writeFileSync(path.join(out,"gym-draft.html"),fs.readFileSync(path.join(out,"draft.html"),"utf8")
 .replace("Y2 · 棋牌室扩建","Y2 · 健身房扩建").replace("一楼共享入口 · 草稿俯视预览 · 不生效","B独立西翼 · 实际蓝图校验 · 尚未生效")
 .replace("左侧：德州 6 席 &nbsp;·&nbsp; 右侧：川麻 4 席<br>绿色圆点：通过固定门洞的通道<br>预览隐藏新房墙体，真实场景保留碰撞","棋牌室原有6德州/4川麻座席全部保留<br>健身：2跑步机、力量、2瑜伽、饮水、更衣长凳<br>绿点：实际寻路进入西翼（不穿棋牌室）<br>剖切仅用于草稿观察，实际墙碰撞保留")
 .replace("./draft.js","./gym-draft.js"));
console.log("built",out);
