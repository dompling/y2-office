import {test} from "node:test";
import assert from "node:assert/strict";
import {actMahjong,createMahjong,isMahjongHu,viewMahjong,type MahjongState} from "../server/src/games/mahjong";
function rng(seed:number){return (n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};}
function conserved(s:MahjongState){
 const all=[...s.wall,...s.players.flatMap(p=>[...p.tiles,...p.river,...p.melds.flatMap(m=>Array(m.kind==="kong"?4:3).fill(m.tile))])];
 assert.equal(all.length,108);
 for(let i=0;i<27;i++)assert.equal(all.filter(t=>t===i).length,4,"tile "+i);
 assert.equal(s.players.reduce((v,p)=>v+p.points,0),0);
}
test("108 tiles, owner chooses deficiency before play; no opponent hands/wall in projection",()=>{
 const s=createMahjong(rng(1));
 conserved(s);
 assert.equal(s.players[0]!.tiles.length,14);
 assert.deepEqual(viewMahjong(s).missing,[null,null,null,null]);
 assert.deepEqual(viewMahjong(s).legal.map(a=>a.value),[0,1,2]);
 assert.equal("wall" in viewMahjong(s),false);
 assert.equal("tiles" in viewMahjong(s).players[1]!,false);
 assert.equal("hands" in viewMahjong(s).players[1]!,false);
 assert.throws(()=>actMahjong(s,"discard",0));
 assert.throws(()=>actMahjong(s,"missing",3));
 const next=actMahjong(s,"missing",0);
 if(next.players[0]!.tiles.some(t=>t<9))assert.ok(viewMahjong(next).legal.every(a=>a.kind==="discard"&&a.value!<9));
 assert.equal(s.phase,"choose","input immutable");
 conserved(next);
});
test("four melds and pair, seven pairs, deficient suit blocks Hu, exposed meld support",()=>{
 const p=createMahjong(rng(2)).players[0]!;
 p.missing=2;p.tiles=[0,1,2,3,4,5,9,10,11,12,12,12,8,8];
 assert.equal(isMahjongHu(p),true);p.missing=0;assert.equal(isMahjongHu(p),false);
 p.missing=2;p.tiles=[0,0,1,1,2,2,3,3,9,9,10,10,11,11];
 assert.equal(isMahjongHu(p),true);
 p.tiles=[0,1,2,3,4,5,9,10,11,8,8];p.melds=[{kind:"peng",tile:12,from:1}];
 assert.equal(isMahjongHu(p),true);
 p.tiles.pop();assert.equal(isMahjongHu(p,8),true);assert.equal(isMahjongHu(p,7),false);
});
test("multi-Hu higher priority than peng and kong; winning players no longer draw",()=>{
 const s=createMahjong(rng(3));
 // Controlled claim fixture: intentionally constructed hands for the
 // isolated priority branch, not a full reconstructed shuffled deck.
 s.phase="claim";s.turn=3;s.claim={from:3,tile:8};
 for(const p of s.players){p.missing=2;p.tiles=[];p.river=[];}
 const waiting=[0,1,2,3,4,5,9,10,11,12,12,12,8];
 s.players[0]!.tiles=[...waiting];s.players[1]!.tiles=[...waiting];
 s.players[2]!.tiles=[8,8,8,0];s.players[3]!.river=[8];s.wall=[];
 assert.deepEqual(viewMahjong(s).legal.map(a=>a.kind),["hu","pass"]);
 const n=actMahjong(s,"hu");
 assert.equal(n.players[0]!.won,true);assert.equal(n.players[1]!.won,true);
 assert.ok(n.players[0]!.points>=1);assert.ok(n.players[1]!.points>=1);
 assert.equal(n.players[2]!.melds.some(m=>m.tile===8),false);
 assert.deepEqual(n.players[3]!.river,[8]);
 assert.equal(n.phase,"done");
});
test("a peng consumes discard and cannot masquerade as self-draw; invalid actions rejected",()=>{
 const s=createMahjong(rng(4));s.phase="claim";s.turn=1;s.claim={from:1,tile:3};
 for(const p of s.players){p.missing=2;p.tiles=[];p.river=[];}
 s.players[0]!.tiles=[3,3,0,1,2,4,5,6,9,11,12,13,15];s.players[1]!.river=[3];
 const n=actMahjong(s,"peng",3);
 assert.equal(n.players[0]!.melds[0]?.kind,"peng");
 assert.deepEqual(n.players[1]!.river,[]);
 assert.equal(n.phase,"discard");
 assert.ok(viewMahjong(n).legal.every(a=>a.kind==="discard"));
 assert.throws(()=>actMahjong(n,"hu"));
 assert.throws(()=>actMahjong(n,"discard",26));
});
test("48 complete real shuffled rounds: bounded decisions, mandatory missing, conserved tiles and zero-sum scores",()=>{
 const seen=new Set<string>();
 for(let seed=1;seed<=48;seed++){
  let s=createMahjong(rng(seed)),steps=0;
  while(s.phase!=="done"){
   conserved(s);
   assert.ok(++steps<=220);
   const v=viewMahjong(s);
   assert.ok(v.legal.length>0);
   const selected=v.legal.find(a=>a.kind==="hu")??v.legal.find(a=>a.kind==="kong")??v.legal.find(a=>a.kind==="peng")??v.legal[seed%v.legal.length]!;
   seen.add(selected.kind);
   const previous=JSON.stringify(s);
   s=actMahjong(s,selected.kind,selected.value);
   assert.notEqual(JSON.stringify(s),previous);
  }
  conserved(s);
  assert.equal(viewMahjong(s).done,true);
  assert.equal(viewMahjong(s).legal.length,0);
  assert.ok(s.wall.length===0||s.players.filter(p=>p.won).length>=3);
  assert.ok(s.log.length<=48);
 }
 for(const kind of ["missing","discard","peng","kong","hu"])assert.ok(seen.has(kind),kind);
});
