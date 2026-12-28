import {test,expect} from "bun:test";
import {expansionFixture} from "./expansion-action-fixture.mjs";
test("actual isolated SQLite: gym draft preserves active cardroom and round, approval activates v4; old game cannot continue, rollback preserves v1",async()=>{
 const f=await expansionFixture();try{
  await f.tool("draft_create",{base:0,requestId:"draft",sample:"cardroom"});
  const old=await f.tool("preview");expect(old.digest).toBe("2935bc1c5b34c7fe79399ed33ca2df1ab4ce0a89e748b3f7556e8d7c948333bf");
  await f.approve("commit",old,2);await f.tool("commit",{base:1,requestId:"commit",digest:old.digest});
  const p=JSON.parse((await f.call("prepareCardroom",{revision:2,game:"poker",seatId:"poker-n0",actorId:0,requestId:"oldgame"})).content);
  const r=JSON.parse((await f.call("startCardroomRound",{roundId:p.id,version:p.version,requestId:"olddeal"})).content);
  await f.tool("draft_create",{base:2,requestId:"gym-draft",sample:"gym"});const g=await f.tool("preview");
  expect(g.valid).toBe(true);expect(g.stats.activityStations).toBe(6);expect(g.stats.reachable).toBe(17);
  const unchanged=await f.call("readActiveExpansion",{knownRevision:2},"peer");expect(unchanged.changed).toBe(false);
  await expect(f.tool("commit",{base:3,requestId:"unauthorized",digest:g.digest})).rejects.toThrow();
  const legal=r.gameView.legal.find(a=>a.kind==="call")??r.gameView.legal[0];
  const action={roundId:r.id,version:r.version,requestId:"play",kind:legal.kind,value:legal.value??-1};
  const playing=JSON.parse((await f.call("playCardroom",action)).content);expect(playing.version).toBe(r.version+1);
  await f.approve("commit",g,4);await f.tool("commit",{base:3,requestId:"gym-commit",digest:g.digest});
  const v4=JSON.parse((await f.call("readActiveExpansion",{knownRevision:2},"peer")).content);expect(v4.blueprint.footprint.width).toBe(20000);expect(v4.blueprint.footprint.depth).toBe(8200);
  const next=playing.gameView.legal[0];if(next)await expect(f.call("playCardroom",{roundId:r.id,version:playing.version,requestId:"oldafter",kind:next.kind,value:next.value??-1})).rejects.toThrow();
  await f.call("leaveCardroom",{roundId:r.id,version:playing.version,requestId:"oldleave"});
  const game=JSON.parse((await f.call("prepareCardroom",{revision:4,game:"mahjong",seatId:"mahjong-w",actorId:0,requestId:"newgame"})).content);expect(game.seats.length).toBe(4);
  await f.call("leaveCardroom",{roundId:game.id,version:game.version,requestId:"newleave"});
  const rb=await f.tool("blueprint_get",{layer:"rollback",targetRevision:2});await f.approve("rollback",rb,2);await f.tool("rollback",{base:4,requestId:"rollback-gym",targetRevision:2,digest:rb.digest});
  const v5=JSON.parse((await f.call("readActiveExpansion",{knownRevision:4},"peer")).content);expect(v5.revision).toBe(5);expect(v5.blueprint.footprint.depth).toBe(8200);
  console.log("Gym fixture approval digest (not production):",g.digest,"base",g.base,"stats",JSON.stringify(g.stats));
 }finally{f.close();}
});
