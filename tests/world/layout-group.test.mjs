import {test} from "node:test";
import assert from "node:assert/strict";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample,outline}=await import("../../client/src/world/editor/room.ts");
const {groupChange}=await import("../../client/src/world/editor/layoutGroup.ts");
const {inspect}=await import("../../client/src/world/editor/placementPreview.ts");
const {compareDrafts}=await import("../../client/src/world/editor/compare.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
const {privateDraft}=await import("../../server/src/world/validate.ts");
const {studioSizes}=await import("../../server/src/world/dimensions.ts");
hooks.deregister();
function setup(){
  const s=workshop(),edit=op=>s.edit(s.read(),op);
  const l=edit(sample()).blueprint.levels[0];
  const level=l.id,first=l.items[0].id;
  const base=edit([{type:"copy",level,id:first,newId:"second",at:[5000,2500]}]);
  return {s,edit,base,plan:base.blueprint,l:base.blueprint.levels[0],ids:[first,"second"],level};
}
test("group move checks final occupancy, copy preserves seats and undo is atomic",()=>{
  const {s,edit,base,plan,l,ids}=setup(),loop=outline(l).points;
  assert.throws(()=>groupChange(plan,l,ids,[1000,0],true,loop),/重叠/);
  assert.throws(()=>groupChange(plan,l,ids,[1750,0],false,loop),/墙体/);
  assert.deepEqual(s.read(),base);
  const moved=edit(groupChange(plan,l,ids,[1000,0],false,loop).commands);
  assert.deepEqual(moved.blueprint.levels[0].items.map(i=>i.at),[[5000,2500],[6000,2500]]);
  assert.deepEqual(edit("undo").blueprint,plan);
  const copied=edit(groupChange(plan,l,ids,[-2000,0],true,loop).commands);
  assert.equal(inspect(copied).parcel.slots.length,4);
  assert.equal(new Set(copied.blueprint.levels[0].items.map(i=>i.id)).size,4);
  assert.deepEqual(edit("undo").blueprint,plan);
  assert.deepEqual(edit("redo").blueprint,copied.blueprint);
  s.close();
});
test("custom finishes survive draft serialization, compare, copy and reset; reject malformed styles",()=>{
  const {s,edit,plan,ids,level}=setup();
  const wallpaper={color:"#519884",pattern:"stripe"};
  const painted=edit([{type:"tint",ids,level,color:"#885533"},{type:"wallpaper",level,value:wallpaper},{type:"finish",level,finish:"slate"}]).blueprint;
  assert.deepEqual(privateDraft(JSON.parse(JSON.stringify(painted)),true),painted);
  assert.deepEqual(compareDrafts(plan,painted),{localOnly:0,remoteOnly:0,changed:2,structure:true});
  const copied=edit(groupChange(painted,painted.levels[0],ids,[-2000,0],true).commands);
  assert.ok(copied.blueprint.levels[0].items.every(i=>i.tint==="#885533"));
  edit("undo");
  for(const color of ["bad","#fff","red","#aabbccdd",{},12])assert.throws(()=>edit([{type:"tint",level,ids,color}]));
  assert.throws(()=>edit([{type:"wallpaper",level,value:{...wallpaper,pattern:"url"}}]));
  assert.throws(()=>edit([{type:"tint",level,ids:[ids[0],"missing"],color:null}]));
  assert.deepEqual(s.read().blueprint,painted);
  const reset=edit([{type:"tint",level,ids,color:null},{type:"wallpaper",level,value:null},{type:"finish",level,finish:"oak"}]);
  assert.deepEqual(reset.blueprint,plan);
  s.close();
});
test("painted clones share geometry but not the original material; wallpaper texture released once",()=>{
  const {s,edit,level}=setup();
  const asset={source:"studio",id:"bedside-lamp",version:1,size:studioSizes["bedside-lamp"]};
  const base=edit([{type:"asset",level,asset},...[0,1].map(i=>({type:"place",level,
    item:{id:"lamp"+i,at:[2000+i*1000,2000],asset:asset.id,version:1,yaw:0,slots:[]}})),
    {type:"tint",level,ids:["lamp1"],color:"#885533"},{type:"wallpaper",level,value:{pattern:"panel",color:"#334455"}}]);
  const v=inspect(base),model=buildScene(v,v.outlines[0]);
  const [a,b]=[0,1].map(i=>model.scene.children.find(o=>o.userData.item==="lamp"+i).children[0]);
  assert.equal(a.geometry,b.geometry);assert.notEqual(a.material,b.material);
  assert.equal(b.material.color.getHex(),0x885533);assert.ok(a.material.vertexColors);
  const maps=new Set(model.scene.children.filter(o=>o.name==="wall").map(o=>o.material.map));
  assert.equal(maps.size,1);
  let disposed=0;
  [...maps][0].addEventListener("dispose",()=>disposed++);
  model.dispose();assert.equal(disposed,1);s.close();
});
test("rotated footprints, duplicate IDs and group limits fail before committing",()=>{
  const asset={id:"wide",size:[900,350,300]};
  const item=(i,x,z)=>({id:"f"+i,asset:"wide",yaw:90,at:[x,z]});
  const l={id:"L0",walls:[],openings:[],items:[item(0,1000,1000),item(1,2000,2000)]};
  const plan={levels:[l],assets:[asset],footprint:{width:16000,depth:14000}};
  assert.throws(()=>groupChange(plan,l,["f0"],[1000,500],false),/重叠/);
  assert.throws(()=>groupChange(plan,l,["f0","f0"],[1000,500],false),/变更/);
  assert.deepEqual(groupChange(plan,l,["f0"],[1500,1000],false).ids,["f0"]);
  assert.throws(()=>groupChange(plan,l,Array(257).fill("f0"),[0,500],true),/256/);
  const full={...l,items:Array.from({length:512},(_,i)=>item(i,500,500))};
  assert.throws(()=>groupChange({...plan,levels:[full]},full,["f0"],[0,500],true),/512/);
  assert.deepEqual(l.items[0].at,[1000,1000]);
});
