import {test} from "node:test";
import assert from "node:assert/strict";
import { actPoker,createPoker,evaluatePokerHand,pokerWinners,viewPoker } from "../server/src/games/poker";
const rank=(r:number,suit=0)=>suit*13+r-2;
const c=(...r:number[])=>r.map(x=>rank(x));
function rand(seed:number){return (n:number)=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};}
test("best five of seven: all hand categories and wheel straight ordering",()=>{
 const hands=[
  [rank(14,0),rank(11,1),rank(8,2),rank(6,3),rank(3,0)],
  [rank(10),rank(10,1),rank(14),rank(8,1),rank(6,2)],
  [rank(10),rank(10,1),rank(8),rank(8,1),rank(6,2)],
  [rank(10),rank(10,1),rank(10,2),rank(8,1),rank(6,2)],
  [rank(2),rank(3,1),rank(4,2),rank(5,3),rank(6)],
  c(14,11,8,6,3),
  [rank(10),rank(10,1),rank(10,2),rank(8,1),rank(8,2)],
  [rank(10),rank(10,1),rank(10,2),rank(10,3),rank(8,2)],
  c(10,11,12,13,14),
 ];
 const scores=hands.map(evaluatePokerHand);
 assert.ok(scores.every((s,i)=>i===0||s>scores[i-1]!));
 assert.ok(evaluatePokerHand(c(2,3,4,5,6))>evaluatePokerHand(c(14,2,3,4,5)));
 assert.equal(evaluatePokerHand([...hands[8]!,rank(2,1),rank(3,3)]),scores[8]);
 assert.throws(()=>evaluatePokerHand([0,0,1,2,3]));
});
test("tie on board, kickers break ties, folded seats cannot win",()=>{
 const board=c(10,11,12,13,14);
 assert.deepEqual(pokerWinners([{cards:[rank(2,2),rank(3,2)],folded:false},{cards:[rank(4,1),rank(5,1)],folded:false},{cards:[rank(4,2),rank(5,2)],folded:true}],board),[0,1]);
 const b=[rank(14),rank(14,1),rank(8,2),rank(6,3),rank(2)];
 assert.deepEqual(pokerWinners([{cards:[rank(13,2),rank(3,2)],folded:false},{cards:[rank(12,1),rank(5,1)],folded:false}],b),[0]);
});
test("private view and hand/round mutation safety",()=>{
 const s=createPoker(rand(17));const serialized=JSON.stringify(s),v=viewPoker(s);
 assert.equal(s.turn,0);assert.equal(v.hand.length,2);assert.equal(v.players.length,6);assert.equal(v.board.length,0);
 assert.ok(!v.players.some(p=>"revealed" in p));assert.ok(!("deck" in v));
 assert.throws(()=>actPoker(s,"invalid"));assert.throws(()=>actPoker(s,"raise",999));
 assert.throws(()=>actPoker({...s,turn:2},"fold"));
 const first=v.legal.find(a=>a.kind==="call"||a.kind==="check")!,next=actPoker(s,first.kind,first.value);
 assert.equal(JSON.stringify(s),serialized);assert.notEqual(next,s);
 const done=actPoker(s,"fold");assert.ok(done.done);
 assert.throws(()=>actPoker(done,"fold"));assert.ok(!viewPoker(done).players[0]!.revealed);
});
test("200 shuffled full hands: legal turn progress, bounded play, unique cards, points conserved",()=>{
 for(let seed=1;seed<=200;seed++){
  let s=createPoker(rand(seed)),n=0;
  while(!s.done){
   const remaining=[...s.deck,...s.board,...s.players.flatMap(p=>p.cards)];
   assert.equal(new Set(remaining).size,remaining.length);
   assert.equal(s.pot+s.players.reduce((sum,p)=>sum+p.points,0),1200);
   assert.ok(viewPoker(s).legal.length>0);assert.ok(s.log.length<=32);assert.equal(s.turn,0);
   const options=viewPoker(s).legal.filter(a=>a.kind!=="fold");
   const a=options.find(a=>a.kind==="raise"&&seed%3===0)||options.find(a=>a.kind==="call"||a.kind==="check")!;
   s=actPoker(s,a.kind,a.value);assert.ok(++n<24);
  }
  assert.equal(s.pot,0);assert.equal(s.players.reduce((sum,p)=>sum+p.points,0),1200);
  assert.ok(s.players.every(p=>p.points>=0));assert.equal(s.board.length,5);assert.ok(s.winners.length>0);
  assert.equal(viewPoker(s).legal.length,0);
 }
});
test("tie settlement conserves points and splits odd remainder clockwise",()=>{
 // Legal river-to-showdown scenario: all six live seats play royal flush
 // on board. Player 0 checks; no more pending; odd points left of button.
 const s=createPoker(rand(17));s.phase="river";s.board=c(10,11,12,13,14);s.turn=0;s.pending=[0];s.highBet=0;s.betCount=0;s.pot=7;
 const available=Array.from({length:52},(_,i)=>i).filter(i=>!s.board.includes(i));
 for(let i=0;i<6;i++){s.players[i]!.cards=available.slice(2*i,2*i+2);s.players[i]!.bet=0;s.players[i]!.points=200-(i===0?7:0);}
 const end=actPoker(s,"check");assert.deepEqual(end.winners,[0,1,2,3,4,5]);
 assert.deepEqual(end.players.map(p=>p.points),[194,202,201,201,201,201]);assert.equal(end.players.reduce((sum,p)=>sum+p.points,0),1200);
});
