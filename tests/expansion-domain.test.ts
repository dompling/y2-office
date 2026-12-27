import {expandedMap} from "../client/src/world/runtime/expansionMap";
import {test} from "node:test";
import assert from "node:assert/strict";
import {y2OfficeMap} from "../client/src/maps/y2Office";
import {sampleCardroom,editExpansion,emptyExpansion,validateExpansion,readExpansionDraft,compileExpansion,expansionFence} from "../server/src/world/expansion";
import {createNavigation} from "../client/src/world/runtime/navigation";
test("cardroom draft compiles one bounded room, actual 6/4 seats and all real approach paths",()=>{
 const p=sampleCardroom(),v=validateExpansion({revision:1,blueprint:p},y2OfficeMap);
 assert.equal(v.valid,true,v.errors.join(";"));assert.equal(v.stats.seats,10);assert.equal(v.stats.reachable,10);
 assert.equal(v.compiled.slots.filter(x=>x.item.startsWith("poker-")).length,6);
 assert.equal(v.compiled.slots.filter(x=>x.item.startsWith("mahjong-")).length,4);
});
test("new floor seam and void stay fenced; original upper floor cannot walk into annex",()=>{
 const c=compileExpansion({revision:1,blueprint:sampleCardroom()}),map=expandedMap(y2OfficeMap,c),nav=createNavigation(map);
 assert.ok(nav.free(0,0,6.7));assert.ok(nav.free(0,0,8));
 assert.equal(nav.free(0,2.7,6.7),false);assert.equal(nav.free(0,6.7,10),false);assert.equal(nav.free(1,0,9),false);
 assert.equal(y2OfficeMap.bounds.z1,6.5);
});
test("incomplete draft remains editable but cannot validate",()=>{
 assert.equal(validateExpansion({revision:1,blueprint:emptyExpansion()},y2OfficeMap).valid,false);
 const p=editExpansion(sampleCardroom(),{type:"room_remove"});
 assert.equal(validateExpansion({revision:2,blueprint:p},y2OfficeMap).valid,false);
 assert.equal(p.levels[0]!.items.length,0);
});
test("unknown map fence, asset source, altered opening, unauthorized second external door refused",()=>{
 for(const edit of [(p:any)=>p.id="other",(p:any)=>p.footprint.width=20000,(p:any)=>p.assets[0].source="local",(p:any)=>p.levels[0].openings[0].width=3000]){
  const p=sampleCardroom();edit(p);assert.throws(()=>readExpansionDraft(p));
 }
 assert.throws(()=>editExpansion(sampleCardroom(),{type:"opening_add",opening:{id:"bad",wall:"east-wall",type:"door",offset:1000,width:900,height:2200,sill:0}}));
});
test("furniture collision and placement blocking a seat are validation errors, not publish",()=>{
 const p=editExpansion(sampleCardroom(),{type:"furniture_move",id:"poker-n0",at:[2750,4200],yaw:0});
 const v=validateExpansion({revision:2,blueprint:p},y2OfficeMap);assert.equal(v.valid,false);assert.ok(v.errors.some(e=>e.includes("碰撞")));
});
test("locked doorway and stair not modified by draft actions",()=>{
 const base=y2OfficeMap.stair,p=sampleCardroom(),map=expandedMap(y2OfficeMap,compileExpansion({revision:1,blueprint:p}));
 assert.deepEqual(map.stair,base);assert.equal(expansionFence.mapId,y2OfficeMap.id);
});
