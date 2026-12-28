import {test} from "node:test";
import assert from "node:assert/strict";
import {sampleCardroom,sampleGym,compileExpansion,validateExpansion,readExpansionDraft,editExpansion,expansionFence} from "../server/src/world/expansion";
import {y2OfficeNavigation} from "../server/src/world/y2OfficeNavigation";
import {createNavigation} from "../server/src/world/navigation";
import {expandedNavigation} from "../server/src/world/expansion";
import {createExpansionAdapter,type ExpansionRecord,type ExpansionRepository} from "../server/src/world/expansionAdapter";
import {canSaveExpansionState,prepareExpansion} from "../client/src/world/runtime/expansionRuntime";
import {y2OfficeMap} from "../client/src/maps/y2Office";
import {gymFence} from "../server/src/world/gymExpansion";
import {route} from "../server/src/world/route";
import {tableLayout} from "../server/src/games/tableLayout";
test("gym extends exact prior cardroom, all seats and physical exercise stations remain reachable",()=>{
 const original=sampleCardroom(),gym=sampleGym(original);
 assert.deepEqual(gym.levels[0]!.items.filter(i=>i.asset.startsWith("annex-")).map(i=>({...i,at:[i.at[0]-9000,i.at[1]]})),original.levels[0]!.items);
 assert.equal(original.footprint.depth,8200);assert.equal(gym.footprint.width,20000);assert.equal(gym.footprint.depth,8200);
 const v=validateExpansion({revision:4,blueprint:gym},y2OfficeNavigation);
 assert.equal(v.valid,true,v.errors.join(";"));assert.equal(v.stats.rooms,2);
 assert.equal(v.stats.seats,11);assert.equal(v.stats.activityStations,6);assert.equal(v.stats.reachable,17);
 const old=compileExpansion({revision:2,blueprint:original});
 for(const game of ["poker","mahjong"] as const){
  const seat=game==="poker"?"poker-n0":"mahjong-w";
  const a=tableLayout(old,game,seat),b=tableLayout(v.compiled,game,seat);
  assert.deepEqual(a.seats,b.seats);assert.deepEqual(a.table,b.table);
 }
 const nav=createNavigation(expandedNavigation(y2OfficeNavigation,v.compiled));
 assert.ok(nav.free(0,-7.075,6.60));assert.ok(nav.free(0,...gymFence.entry));assert.equal(nav.free(0,-5.42,10),false);
 assert.equal(nav.free(1,-10,12),false);assert.equal(nav.free(1,-10,0),false);assert.equal(nav.free(0,-10,0),false);assert.equal(nav.free(0,6,12),false);
 const path=route([0,5.55],[...gymFence.entry],(x,z)=>nav.free(0,x,z,nav.navRadius));assert.ok(path);assert.ok(path.every(([x,z])=>z<6.55||x< -5.5),"independent route never enters cardroom");
});
test("v2 immutable fence and exact original room required; no gym assets in cardroom or alternate doors",()=>{
 const gym=sampleGym(sampleCardroom());
 assert.throws(()=>sampleGym({} as never));assert.throws(()=>editExpansion(gym,{type:"room_remove"}));
 assert.throws(()=>editExpansion(gym,{type:"furniture_move",id:"gym-treadmill-a",at:[11000,3000],yaw:0}));
 const bad=structuredClone(gym);bad.levels[0]!.openings=bad.levels[0]!.openings.filter(o=>o.id!=="gym-entry");
 assert.throws(()=>readExpansionDraft(bad));
 const less=editExpansion(gym,{type:"furniture_remove",id:"poker-n0"});
 assert.equal(validateExpansion({revision:4,blueprint:less},y2OfficeNavigation).valid,false);
});
test("derive gym only from active, v1 hash unchanged, draft private, exact approve, rollback restores cardroom",async()=>{
 const rows:ExpansionRecord[]=[];
 const repo:ExpansionRepository={latest:async()=>rows.at(-1)??null,get:async n=>rows[n-1]??null,append:async(base,r)=>{if(base!==rows.length)return false;rows.push(structuredClone(r));return true;}};
 const a=createExpansionAdapter(y2OfficeNavigation,repo),ctx={owner:true};
 const call=(name:Parameters<typeof a.call>[0],args:object={},approved=false)=>a.call(name,{mapId:expansionFence.mapId,...args},{...ctx,confirmPreview:async()=>approved}) as Promise<any>;
 await assert.rejects(call("draft_create",{base:0,requestId:"gym0",sample:"gym"}));
 await call("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await call("preview");assert.equal(p.digest,"2935bc1c5b34c7fe79399ed33ca2df1ab4ce0a89e748b3f7556e8d7c948333bf");
 await call("commit",{base:1,requestId:"commit",digest:p.digest},true);
 await call("draft_create",{base:2,requestId:"gym",sample:"gym"});
 const g=await call("preview");assert.ok(g.valid);assert.equal(g.base,3);assert.equal((await a.activeDelivery()).revision,2);
 await assert.rejects(call("commit",{base:3,requestId:"unapproved",digest:g.digest}));
 await call("commit",{base:3,requestId:"commit-gym",digest:g.digest},true);
 assert.equal((await a.activeDelivery()).revision,4);
 const rb=await call("blueprint_get",{layer:"rollback",targetRevision:2});
 await call("rollback",{base:4,requestId:"restore",targetRevision:2,digest:rb.digest},true);
 const live=await a.activeDelivery();assert.equal(live.revision,5);assert.equal(live.active?.blueprint.footprint.depth,8200);
});

test("cold base preview cannot overwrite an expanded save; newer rollback can save safe coordinates",()=>{
 assert.equal(canSaveExpansionState(4,0),false);assert.equal(canSaveExpansionState(4,2),false);
 assert.equal(canSaveExpansionState(4,4),true);assert.equal(canSaveExpansionState(4,5),true);assert.equal(canSaveExpansionState(undefined,0),true);
 const active=prepareExpansion(y2OfficeMap,{revision:4,active:{revision:4,blueprint:sampleGym(sampleCardroom())}});
 assert.equal(active.map.bounds.x0,-14.5);assert.ok(Math.abs(active.map.bounds.z1-14.9)<1e-8);
 assert.equal(active.map.stations.wander.filter(s=>s.gymActivity).length,6);
});

test("runtime 26cm lattice connects original office to new narrow door and both rooms",()=>{
 const v=validateExpansion({revision:4,blueprint:sampleGym(sampleCardroom())},y2OfficeNavigation);
 const map=expandedNavigation(y2OfficeNavigation,v.compiled),n=createNavigation(map),b=map.bounds,step=.26;
 const nx=Math.floor((b.x1-b.x0-.4)/step)+1,nz=Math.floor((b.z1-b.z0-.4)/step)+1;
 const world=(i:number,j:number):[number,number]=>[b.x0+.2+i*step,b.z0+.2+j*step];
 const ij=(x:number,z:number):[number,number]=>[Math.round((x-b.x0-.2)/step),Math.round((z-b.z0-.2)/step)];
 const legal=(i:number,j:number)=>i>=0&&j>=0&&i<nx&&j<nz&&n.free(0,...world(i,j),n.navRadius);
 const from=ij(0,5.55),pending=[from],seen=new Set([from.join()]);
 for(let k=0;k<pending.length;k++){const [i,j]=pending[k]!;for(const [di,dj] of [[0,1],[0,-1],[1,0],[-1,0]] as const){const u=i+di,w=j+dj,key=[u,w].join();if(legal(u,w)&&!seen.has(key)){seen.add(key);pending.push([u,w]);}}}
 assert.ok(seen.has(ij(0,8.15).join()));assert.ok(seen.has(ij(...gymFence.entry).join()));assert.ok(seen.has(ij(-9,11.35).join()));assert.ok(!seen.has(ij(-10,0).join()));
});
