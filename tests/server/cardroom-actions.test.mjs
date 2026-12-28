import {test,expect} from "bun:test";
import {expansionFixture} from "./expansion-action-fixture.mjs";
async function setup(){
 const f=await expansionFixture();await f.tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
 const p=await f.tool("preview");await f.approve("commit",p,2);await f.tool("commit",{base:1,requestId:"commit",digest:p.digest});
 return f;
}
const decode=r=>JSON.parse(r.content);
test("owner-only authoritative table lifecycle, stale action and private cards",async()=>{
 const f=await setup();try{
 const args={revision:2,game:"poker",seatId:"poker-n0",actorId:0,requestId:"prepare"};
 await expect(f.call("prepareCardroom",args,"peer")).rejects.toThrow();
 const s=decode(await f.call("prepareCardroom",args));expect(s.phase).toBe("seating");expect(s.seats.length).toBe(6);expect(s.gameView).toBeNull();
 const r=decode(await f.call("startCardroomRound",{roundId:s.id,version:s.version,requestId:"deal"}));
 expect(r.phase).toBe("playing");expect(r.gameView.hand.length).toBe(2);expect(r.gameView.players.every(p=>p.index===0||!p.revealed)).toBe(true);
 await expect(f.call("readCardroom",{},"peer")).rejects.toThrow();
 await expect(f.call("playCardroom",{roundId:r.id,version:s.version,requestId:"stale",kind:"fold",value:-1})).rejects.toThrow();
 const action=r.gameView.legal.find(a=>a.kind==="fold");
 const next={roundId:r.id,version:r.version,requestId:"fold-now",kind:action.kind,value:action.value??-1};
 const p=decode(await f.call("playCardroom",next));expect(p.version).toBe(r.version+1);
 expect(decode(await f.call("playCardroom",next))).toEqual(p);
 await expect(f.call("playCardroom",{...next,kind:"call"})).rejects.toThrow();
 const closed=decode(await f.call("leaveCardroom",{roundId:p.id,version:p.version,requestId:"leave"}));expect(closed.phase).toBe("closed");
 }finally{f.close();}
});
test("active revision and seat validation, CAS concurrent start and rollback protection",async()=>{
 const f=await setup();try{
 const args={revision:2,game:"mahjong",seatId:"mahjong-w",actorId:0,requestId:"mahjong"};
 await expect(f.call("prepareCardroom",{...args,revision:0})).rejects.toThrow();
 await expect(f.call("prepareCardroom",{...args,seatId:"poker-n0"})).rejects.toThrow();
 const s=decode(await f.call("prepareCardroom",args));expect(s.seats.length).toBe(4);
 const rs=await Promise.allSettled([f.call("startCardroomRound",{roundId:s.id,version:s.version,requestId:"deal1"}),f.call("startCardroomRound",{roundId:s.id,version:s.version,requestId:"deal2"})]);
 expect(rs.filter(x=>x.status==="fulfilled").length).toBe(1);
 const p=decode(await f.call("readCardroom",{}));expect(p.gameView.hand.length).toBeGreaterThanOrEqual(13);
 const rb=await f.tool("blueprint_get",{layer:"rollback",targetRevision:0});await f.approve("rollback",rb,0);await f.tool("rollback",{base:2,requestId:"rollback",targetRevision:0,digest:rb.digest});
 await expect(f.call("playCardroom",{roundId:p.id,version:p.version,requestId:"afterrollback",kind:"missing",value:0})).rejects.toThrow();
 expect(decode(await f.call("leaveCardroom",{roundId:p.id,version:p.version,requestId:"leave"})).phase).toBe("closed");
 }finally{f.close();}
});
