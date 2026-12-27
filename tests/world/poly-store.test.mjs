import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
import stand from "./stand.cjs";
const hooks=registerWorldImports();
const {polyStore}=await import("../../server/src/world/polyStore.ts");
const {convertPolyMesh,POLY_BYTES}=await import("../../server/src/world/polyMesh.ts");
const {workshop,sample}=await import("../../client/src/world/editor/room.ts");
const {furnish,assetName}=await import("../../client/src/world/furniture/catalog.ts");
const {createPiece}=await import("../../client/src/world/furniture/model.ts");
const {restorePlot}=await import("../../client/src/world/editor/archive.ts");
const {privateDraft}=await import("../../server/src/world/validate.ts");
hooks.deregister();
const row={ID:"Sample01",Title:"Studio display stand",Site:"pizza",Licence:"CC0 1.0",Creator:{Username:"Y2 test atelier"},"Tri Count":4,
  Category:"Furniture & Decor",Animated:false,Thumbnail:"https://static.poly.pizza/example.png",Download:"https://static.poly.pizza/example.glb"};
const json=o=>Response.json(o);
const adapter=fn=>polyStore(()=>"test-only-no-authority",fn);
test("published v1.1 filters and pagination; whitelist current CC0, ignore paid, missing and duplicate entries",async()=>{
 const calls=[],s=adapter(async(u,o)=>{
  calls.push(u);assert.equal(o.headers["X-Auth-Token"],"test-only-no-authority");assert.equal(o.redirect,"manual");
  return json({results:[row,{...row,ID:"paid",Paid:true},{...row,ID:"by",Licence:"CC-BY 3.0"},{...row,ID:"miss",Licence:null},{...row,ID:"other",Site:"psx"},row],total:36});
 });
 const first=await s.search("",0),second=await s.search("lamp shades",1);
 assert.equal(calls[0].origin,"https://api.poly.pizza");assert.equal(calls[0].pathname,"/v1.1/search");
 assert.equal(calls[0].searchParams.get("category"),"4");assert.equal(calls[0].searchParams.get("license"),"1");
 assert.equal(calls[1].pathname,"/v1.1/search/lamp%20shades");assert.equal(calls[1].searchParams.get("page"),"1");assert.equal(first.hasMore,true);
 assert.equal(second.rows.length,1);assert.equal(second.rows[0].author,"Y2 test atelier");assert.equal(second.rows[0].url,"https://poly.pizza/m/Sample01");
 assert.ok(!JSON.stringify(second).includes("test-only")&&!JSON.stringify(second).includes("static.poly"));
 assert.deepEqual(await adapter(async()=>json({results:[],total:0})).search("absent",0),{rows:[],hasMore:false});
 await assert.rejects(s.search("..",0),/无效/);await assert.rejects(s.search("x",-1),/无效/);
});
test("unconfigured, network failure, quota/authorization and unexpected payload produce distinct non-successes",async()=>{
 let calls=0;await assert.rejects(polyStore(()=>"",()=>{calls++;}).search("",0),/未配置/);assert.equal(calls,0);
 await assert.rejects(adapter(()=>{throw Error("provider body and headers must not leak");}).search("",0),/无法连接/);
 for(const [status,expected] of [[401,/未授权/],[403,/未授权/],[429,/限流/],[402,/付费/],[404,/不存在/],[302,/重定向/],[503,/503/]])
   await assert.rejects(adapter(async()=>new Response("do not echo",{status})).search("",0),expected);
 await assert.rejects(adapter(async()=>json({})).search("",0),/格式异常/);
});
test("detail must pass free/CC0/id checks again before any file request; cap model metadata and reject animation",async()=>{
 for(const [override,expected] of [[{ID:"other"},/资格/],[{Licence:"CC-BY 3.0"},/资格/],[{Price:2},/资格/],[{Animated:true},/动画/],[{"Tri Count":10001},/10000/]]){
  let n=0;const s=adapter(async()=>{n++;return json({...row,...override});});
  await assert.rejects(s.importModel(row.ID),expected);assert.equal(n,1);
 }
 let calls=0;await assert.rejects(adapter(async()=>{calls++;return json(row);}).importModel("../../private"),/编号/);assert.equal(calls,0);
 for(const link of ["http://static.poly.pizza/file.glb","https://not-the-provider.invalid/file.glb","https://static.poly.pizza@elsewhere.invalid/a.glb","https://static.poly.pizza/b.glb?token=s","https://static.poly.pizza/other/b.glb"]){
  let n=0;await assert.rejects(adapter(async()=>{n++;return json({...row,Download:link});}).importModel(row.ID),/拒绝/);assert.equal(n,1);
 }
});
test("check HTTP response status, declared + streamed sizes and actual preview type; flat server proxies only",async()=>{
 const two=fn=>adapter(async u=>u.hostname==="api.poly.pizza"?json(row):fn());
 await assert.rejects(two(()=>new Response(null,{headers:{"Content-Length":String(POLY_BYTES+1)}})).importModel(row.ID),/2 MiB/);
 await assert.rejects(two(()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(POLY_BYTES));c.enqueue(new Uint8Array(1));c.close();}}))).importModel(row.ID),/2 MiB/);
 await assert.rejects(two(()=>new Response("html, not image")).preview(row.ID),/图片/);
 await assert.rejects(two(()=>new Response(null,{status:302,headers:{Location:"https://elsewhere.invalid"}})).preview(row.ID),/重定向/);
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+rXwcAAAAASUVORK5CYII=","base64");
 const image=await two(()=>new Response(png)).preview(row.ID);assert.match(image.image,/^data:image\/png;base64,/);
 png.writeUInt32BE(100000,16);await assert.rejects(two(()=>new Response(png)).preview(row.ID),/尺寸/);
});
test("combine nested TRS and reflected affine meshes; preserve distinct material colors in existing palette; cap size",()=>{
 const complex=d=>{
  d.nodes=[{translation:[2,0,0],children:[1,2]},{mesh:0},{mesh:1,matrix:[-1,0,0,0,0,1,0,0,0,0,1,0,1,0,0,1]}];
  d.meshes.push(structuredClone(d.meshes[0]));d.meshes.forEach((m,i)=>m.primitives[0].material=i);
  d.materials=[{pbrMetallicRoughness:{baseColorFactor:[.01,.02,.01,1]}},{pbrMetallicRoughness:{baseColorFactor:[1,1,.6,1]}}];
 };
 const out=convertPolyMesh(stand(complex));
 assert.equal(out.faces,8);assert.deepEqual(out.size,[1000,550,400]);const packed=Buffer.from(out.mesh,"base64");
 assert.equal(packed.length,8*3*4);assert.equal(new Set(packed.filter((_,i)=>i%4===3)).size,2);
 const large=convertPolyMesh(stand(d=>d.nodes[0].scale=[10,10,10]));assert.ok(large.rescaled);assert.equal(Math.max(...large.size),3000);
});
test("normalized per-vertex colours multiply material RGB before quantization",()=>{
 const plain=convertPolyMesh(stand()),painted=convertPolyMesh(stand(d=>{
  d.accessors.push({bufferView:1,componentType:5121,normalized:true,count:4,type:"VEC3"});d.meshes[0].primitives[0].attributes.COLOR_0=2;
 }));
 assert.deepEqual(painted.size,plain.size);assert.notEqual(Buffer.from(plain.mesh,"base64")[3],Buffer.from(painted.mesh,"base64")[3]);
});
test("unsafe, unsupported, malformed or over-budget GLBs fail explicitly without a loader",()=>{
 for(const [change,expected] of [
  [d=>d.images=[{}],/贴图/],[d=>d.textures=[{}],/贴图/],[d=>d.animations=[{}],/动画/],[d=>d.buffers[0].uri="outside.bin",/URI/],
  [d=>d.nodes[0].children=[0],/循环/],[d=>d.extensionsUsed=["KHR_draco_mesh_compression"],/扩展/],
  [d=>d.materials=[{}],null],[(_,b)=>b.writeUInt8(42,49),/索引/],[(_,b)=>b.writeFloatLE(NaN,0),/有限/],
  [d=>d.meshes[0].primitives=Array(251).fill(d.meshes[0].primitives[0]),null],
  [d=>{d.scenes[0].nodes=[0,1,2,3,4,5,6,7,8,9];d.nodes=Array(10).fill({mesh:0});d.meshes[0].primitives=Array(251).fill(d.meshes[0].primitives[0]);},/10000/],
 ]){if(expected)assert.throws(()=>convertPolyMesh(stand(change)),expected);else assert.doesNotThrow(()=>convertPolyMesh(stand(change)));}
 assert.throws(()=>convertPolyMesh(new Uint8Array(POLY_BYTES+1)),/2 MiB/);
});
test("import => place => JSON round trip => restored render; author, licence and source survive, local-only policy unchanged",async()=>{
 const result=await adapter(async u=>u.hostname==="api.poly.pizza"?json(row):new Response(stand())).importModel(row.ID);
 const asset={id:"local-poly-"+row.ID,version:1,source:"local",size:result.size,mesh:result.mesh,poly:result.credit};
 const session=workshop();session.edit(session.read(),sample());
 const plan=session.read().blueprint;const b=session.edit(session.read(),furnish(plan,plan.levels[0],asset,[2500,2500],0)).blueprint;
 const restored=restorePlot(JSON.parse(JSON.stringify(b))),a=restored.assets.find(a=>a.poly);
 assert.equal(a.poly.author,"Y2 test atelier");assert.equal(a.poly.url,"https://poly.pizza/m/"+row.ID);assert.equal(assetName(a),row.Title);
 assert.equal(restored.levels[0].items.at(-1).asset,a.id);assert.equal(a.mesh,asset.mesh);
 const vis=createPiece(a);assert.ok(vis.group.children.length);vis.dispose();
 assert.throws(()=>privateDraft(restored,true),/仅可保存到本机/);
 a.poly.url="javascript:bad";assert.throws(()=>restorePlot(restored),/来源或许可/);
});
