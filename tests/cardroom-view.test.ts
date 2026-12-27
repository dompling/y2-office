import {test} from "node:test";
import assert from "node:assert/strict";
import {sampleCardroom,compileExpansion,editExpansion} from "../server/src/world/expansion";
import {tableLayout,fitTableCamera,projectTablePoint,FixedTableCamera,type WorldCameraRestore,type TableCameraInput} from "../client/src/world/runtime/cardroomView";
const c=compileExpansion({revision:2,blueprint:sampleCardroom()});
const original:WorldCameraRestore={mapId:"y2-office",revision:2,mode:"boss",floor:"0",locked:false,fov:72,pose:{target:[0,.9,5.55],yaw:.7,elevation:.4,distance:5.2,zoomDistance:5.2}};
test("both tabletop layouts fit every seat inside safe desktop, portrait and landscape viewport",()=>{
 for(const game of ["poker","mahjong"] as const){
  const first=tableLayout(c,game,game==="poker"?"poker-s1":"mahjong-s");
  for(const seat of first.seats)for(const viewport of [{width:1366,height:768},{width:390,height:844},{width:844,height:390},{width:320,height:568}]){
   const layout=tableLayout(c,game,seat.id),p=fitTableCamera(layout,viewport);
   assert.ok(p.pixelsPerMetre>0);for(const corner of layout.corners){const [x,y]=projectTablePoint(p,corner);assert.ok(x>=p.safe.left-.001&&x<=p.safe.right+.001&&y>=p.safe.top-.001&&y<=p.safe.bottom+.001,JSON.stringify({game,seat:seat.id,viewport,x,y,safe:p.safe}));}
   const own=layout.seats.find(s=>s.id===seat.id)!;
   assert.ok(projectTablePoint(p,own.support)[1]>projectTablePoint(p,layout.table)[1],"local player is in near row");
  }
 }
});
test("locked round blocks all world inputs; resize only changes fit; exit restores exact saved camera",()=>{
 const controller=new FixedTableCamera(),layout=tableLayout(c,"poker","poker-s1");
 const pose=controller.begin({roundId:"round-1",layout,restore:original,viewport:{width:1366,height:768}});
 for(const input of ["follow","walk","drag","orbit","pinch","wheel","reset","switch-mode","switch-floor","switch-person"] as TableCameraInput[]){assert.equal(controller.blocks(input),true);assert.deepEqual(controller.current(),pose);}
 assert.deepEqual(controller.begin({roundId:"round-1",layout,restore:original,viewport:{width:390,height:844}}),pose);
 assert.notDeepEqual(controller.resize({width:390,height:844}),pose);
 assert.equal(controller.end("stale-round"),null);assert.ok(controller.active);
 assert.deepEqual(controller.end("round-1"),original);assert.equal(controller.blocks("drag"),false);assert.equal(controller.end("round-1"),null);
});
test("reject stale version, conflicting round and incomplete or misaligned seat binding",()=>{
 const controller=new FixedTableCamera(),layout=tableLayout(c,"mahjong","mahjong-s");
 assert.throws(()=>controller.begin({roundId:"r",layout,restore:{...original,revision:1},viewport:{width:390,height:844}}),/修订/);
 controller.begin({roundId:"r",layout,restore:original,viewport:{width:390,height:844}});
 assert.throws(()=>controller.begin({roundId:"other",layout,restore:original,viewport:{width:390,height:844}}),/另一牌局/);
 const absent=compileExpansion({revision:2,blueprint:editExpansion(sampleCardroom(),{type:"furniture_remove",id:"mahjong-e"})});
 assert.throws(()=>tableLayout(absent,"mahjong","mahjong-s"),/绑定/);
 const wrong=compileExpansion({revision:2,blueprint:editExpansion(sampleCardroom(),{type:"furniture_move",id:"mahjong-e",at:[9500,4200],yaw:90})});
 assert.throws(()=>tableLayout(wrong,"mahjong","mahjong-s"),/桌向/);
});
