// Free fixed-limit six-seat hold'em. Round points are allocated afresh,
// nontransferable, nonredeemable, and deliberately bounded so all-in/side
// pots cannot occur. No client-provided cards, balances or bot decisions.
const SEATS=6, ALLOCATION=200, MAX_BETS=4, LOG_LIMIT=32;
type Phase="preflop"|"flop"|"turn"|"river"|"showdown";
type Player={cards:number[];points:number;bet:number;folded:boolean};
export type PokerState={
 kind:"poker";phase:Phase;turn:number;done:boolean;deck:number[];board:number[];
 players:Player[];pot:number;highBet:number;betCount:number;pending:number[];
 log:string[];summary:string;reveals:boolean;winners:number[];
};
const playerName=(i:number)=>i===0?"你":"机器人"+i;
const rank=(c:number)=>c%13+2;
const suit=(c:number)=>Math.floor(c/13);
export function pokerCardText(c:number):string{
 return (["2","3","4","5","6","7","8","9","10","J","Q","K","A"][rank(c)-2]??"")+(["♠","♥","♣","♦"][suit(c)]??"");
}
const log=(s:PokerState,message:string)=>{s.log.push(message);if(s.log.length>LOG_LIMIT)s.log.shift();};
function draw(s:PokerState):number{const c=s.deck.pop();if(c===undefined)throw Error("牌堆已用完");return c;}
const stepSize=(s:PokerState)=>s.phase==="turn"||s.phase==="river"?4:2;
const live=(s:PokerState)=>s.players.map((p,i)=>p.folded?-1:i).filter(i=>i>=0);

/** Lexicographic category plus kickers, encoded in base 15. Evaluates any
 * five cards and compares them consistently, including ace-low straights. */
function scoreFive(cards:readonly number[]):number{
 const counts=new Map<number,number>();for(const c of cards)counts.set(rank(c),(counts.get(rank(c))??0)+1);
 const groups=Array.from(counts,([r,count])=>({r,count})).sort((a,b)=>b.count-a.count||b.r-a.r);
 const descending=Array.from(counts.keys()).sort((a,b)=>b-a);
 const straight=descending.length===5?((descending[0]??0)-(descending[4]??0)===4?(descending[0]??0):descending.join(",")==="14,5,4,3,2"?5:0):0;
 const flush=cards.every(c=>suit(c)===suit(cards[0]!));
 let category:number,kickers:number[];
 if(straight&&flush){category=8;kickers=[straight];}
 else if(groups[0]!.count===4){category=7;kickers=groups.map(g=>g.r);}
 else if(groups[0]!.count===3&&groups[1]?.count===2){category=6;kickers=groups.map(g=>g.r);}
 else if(flush){category=5;kickers=descending;}
 else if(straight){category=4;kickers=[straight];}
 else if(groups[0]!.count===3){category=3;kickers=groups.map(g=>g.r);}
 else if(groups[0]!.count===2&&groups[1]?.count===2){category=2;kickers=groups.map(g=>g.r);}
 else if(groups[0]!.count===2){category=1;kickers=groups.map(g=>g.r);}
 else{category=0;kickers=descending;}
 let score=category;for(let i=0;i<5;i++)score=score*15+(kickers[i]??0);return score;
}
/** Standard best five of five, six or seven distinct cards. */
export function evaluatePokerHand(cards:readonly number[]):number{
 if(cards.length<5||cards.length>7||new Set(cards).size!==cards.length||cards.some(c=>!Number.isInteger(c)||c<0||c>51))throw Error("无效牌面");
 let best=-1;
 for(let a=0;a<cards.length-4;a++)for(let b=a+1;b<cards.length-3;b++)for(let c=b+1;c<cards.length-2;c++)for(let d=c+1;d<cards.length-1;d++)for(let e=d+1;e<cards.length;e++)best=Math.max(best,scoreFive([cards[a]!,cards[b]!,cards[c]!,cards[d]!,cards[e]!]));
 return best;
}
export function pokerWinners(players:readonly Pick<Player,"cards"|"folded">[],board:readonly number[]):number[]{
 let best=-1,result:number[]=[];
 for(let i=0;i<players.length;i++){const p=players[i]!;if(p.folded)continue;const score=evaluatePokerHand([...p.cards,...board]);if(score>best){best=score;result=[i];}else if(score===best)result.push(i);}
 if(!result.length)throw Error("没有有效玩家");return result;
}
function pay(s:PokerState,i:number,amount:number){
 const p=s.players[i]!;if(!Number.isInteger(amount)||amount<0||amount>p.points)throw Error("本局娱乐积分不足");
 p.points-=amount;p.bet+=amount;s.pot+=amount;s.highBet=Math.max(s.highBet,p.bet);
}
function nextPending(s:PokerState,i:number):number{
 for(let offset=1;offset<=SEATS;offset++){const j=(i+offset)%SEATS;if(s.pending.includes(j))return j;}
 throw Error("下注状态无后续座位");
}
function settle(s:PokerState,winners:number[],reveal:boolean){
 const pot=s.pot,base=Math.floor(pot/winners.length);let extras=pot%winners.length;
 // Button at seat 0; odd points go clockwise starting just left of button.
 const ordered=[...winners].sort((a,b)=>(a+SEATS-1)%SEATS-(b+SEATS-1)%SEATS);
 for(const i of ordered)s.players[i]!.points+=base+(extras-->0?1:0);
 s.pot=0;s.done=true;s.phase="showdown";s.turn=-1;s.pending=[];s.reveals=reveal;s.winners=[...winners];
 s.summary=winners.map(playerName).join("、")+(winners.length>1?"平分":"赢得")+" "+pot+" 本局娱乐积分";
 log(s,s.summary);
}
function finishAction(s:PokerState,actor:number){
 const playing=live(s);if(playing.length===1){settle(s,playing,false);return;}
 if(s.pending.length){s.turn=nextPending(s,actor);return;}
 if(s.phase==="river"){settle(s,pokerWinners(s.players,s.board),true);return;}
 // Burn one unseen card before each community-card street.
 draw(s);
 if(s.phase==="preflop"){s.phase="flop";s.board.push(draw(s),draw(s),draw(s));}
 else if(s.phase==="flop"){s.phase="turn";s.board.push(draw(s));}
 else{s.phase="river";s.board.push(draw(s));}
 for(const p of s.players)p.bet=0;
 s.highBet=0;s.betCount=0;s.pending=playing;
 s.turn=nextPending(s,0);
 log(s,({flop:"翻牌",turn:"转牌",river:"河牌"} as const)[s.phase]);
}
type Legal={kind:string;label:string;value?:number};
function legalAt(s:PokerState,i:number):Legal[]{
 if(s.done||s.turn!==i||!s.pending.includes(i)||s.players[i]!.folded)return [];
 const p=s.players[i]!,owed=s.highBet-p.bet,inc=stepSize(s),options:Legal[]=[{kind:"fold",label:"弃牌"}];
 if(owed===0)options.push({kind:"check",label:"过牌"});
 else options.push({kind:"call",label:"跟注 "+owed,value:owed});
 if(s.betCount<MAX_BETS&&p.points>=owed+inc)options.push({kind:"raise",label:(s.highBet===0?"下注 ":"加注 ")+inc,value:inc});
 return options;
}
function takeAction(s:PokerState,actor:number,kind:string,value?:number){
 const chosen=legalAt(s,actor).find(a=>a.kind===kind);
 if(!chosen||(value!==undefined&&value!==chosen.value))throw Error("不是当前合法牌局操作");
 const p=s.players[actor]!;
 s.pending=s.pending.filter(i=>i!==actor);
 if(kind==="fold"){p.folded=true;log(s,playerName(actor)+" 弃牌");}
 else if(kind==="check"){log(s,playerName(actor)+" 过牌");}
 else if(kind==="call"){const owed=s.highBet-p.bet;pay(s,actor,owed);log(s,playerName(actor)+" 跟注 "+owed);}
 else{
  const inc=stepSize(s),owed=s.highBet-p.bet;pay(s,actor,owed+inc);s.betCount++;
  // A full fixed-limit raise requires each other live seat to respond again.
  s.pending=live(s).filter(i=>i!==actor);log(s,playerName(actor)+" 加注 "+inc);
 }
 finishAction(s,actor);
}
// Simple deterministic game rules, not an AI service or simulated identity.
// The bot sees only its own cards, public board and current legal options.
function botAction(s:PokerState):string{
 const i=s.turn,p=s.players[i]!,options=legalAt(s,i);
 const strong=s.board.length>=3
   ?evaluatePokerHand([...p.cards,...s.board])>=2*15**5
   :rank(p.cards[0]!)===rank(p.cards[1]!);
 if(strong&&s.betCount<2&&options.some(a=>a.kind==="raise"))return "raise";
 return options.some(a=>a.kind==="check")?"check":"call";
}
function untilOwner(s:PokerState){
 // A finite six-seat, four-street, capped-limit hand has fewer than 120
 // individual decisions; refuse an impossible state rather than spin.
 for(let n=0;!s.done&&s.turn!==0;n++){
  if(n>=144)throw Error("牌局轮转异常");takeAction(s,s.turn,botAction(s));
 }
 return s;
}
export function createPoker(randomInt:(maxExclusive:number)=>number):PokerState{
 const deck=Array.from({length:52},(_,i)=>i);
 for(let end=deck.length-1;end>0;end--){const j=randomInt(end+1);if(!Number.isInteger(j)||j<0||j>end)throw Error("随机数超界");[deck[end],deck[j]]=[deck[j]!,deck[end]!];}
 const s:PokerState={kind:"poker",phase:"preflop",turn:3,done:false,deck,board:[],players:Array.from({length:SEATS},()=>({cards:[],points:ALLOCATION,bet:0,folded:false})),pot:0,highBet:0,betCount:1,pending:[0,1,2,3,4,5],log:[],summary:"",reveals:false,winners:[]};
 // Deal clockwise from small blind, with two private cards per seat.
 for(let round=0;round<2;round++)for(let k=1;k<=SEATS;k++)s.players[k%SEATS]!.cards.push(draw(s));
 pay(s,1,1);pay(s,2,2);log(s,"开局：每人 "+ALLOCATION+" 免费娱乐积分；小盲 1，大盲 2");
 return untilOwner(s);
}
export function actPoker(state:PokerState,kind:string,value?:number):PokerState{
 // JSON-serializable authority state. Never mutate the input or trust
 // balances/turn decisions from action payloads.
 if(state.done||state.turn!==0)throw Error("当前不是你的操作回合");
 const s:PokerState={...state,deck:[...state.deck],board:[...state.board],players:state.players.map(p=>({...p,cards:[...p.cards]})),pending:[...state.pending],log:[...state.log],winners:[...state.winners]};
 takeAction(s,0,kind,value);return untilOwner(s);
}
export function viewPoker(s:PokerState){
 return {kind:"poker" as const,phase:s.phase,turn:s.turn,done:s.done,hand:s.players[0]!.cards.map(pokerCardText),board:s.board.map(pokerCardText),
  players:s.players.map((p,index)=>({index,points:p.points,count:p.cards.length,status:p.folded?"folded":s.winners.includes(index)?"winner":"active",bet:p.bet,
   ...(s.done&&s.reveals&&!p.folded?{revealed:p.cards.map(pokerCardText)}:{}),...(s.done?{delta:p.points-ALLOCATION}:{})})),
  legal:legalAt(s,0),log:[...s.log],summary:s.summary,pot:s.pot};
}
