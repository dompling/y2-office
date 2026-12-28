/** Four-seat Sichuan blood battle, free entertainment points only.
 * No exchange/wager, exchange-three, fan scoring, or added/rob-kong in this version. */
const suits=["万","条","筒"] as const;
type Meld={kind:"peng"|"kong";tile:number;from:number|null};
type Player={tiles:number[];melds:Meld[];river:number[];missing:number|null;won:boolean;points:number;passedHu:boolean};
type Kind="missing"|"discard"|"peng"|"kong"|"hu"|"pass";
type Action={kind:Kind;label:string;value?:number};
type Claim={from:number;tile:number};
export type MahjongState={kind:"mahjong";wall:number[];players:Player[];phase:"choose"|"discard"|"claim"|"done";turn:number;claim:Claim|null;log:string[];summary:string};
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const suit=(x:number)=>Math.floor(x/9);
const tileLabel=(x:number)=>`${x%9+1}${suits[suit(x)]}`;
const sorted=(xs:number[])=>xs.sort((a,b)=>a-b);
const count=(p:Player,x:number)=>p.tiles.filter(t=>t===x).length;
const label=(i:number)=>i===0?"你":`机器人${i}`;
const note=(s:MahjongState,m:string)=>{s.log.push(m);if(s.log.length>48)s.log.shift();};
function remove(p:Player,tile:number,n=1){for(let i=0;i<n;i++){const at=p.tiles.indexOf(tile);if(at<0)throw Error("牌张不存在");p.tiles.splice(at,1);}}
function emptyPlayer():Player{return {tiles:[],melds:[],river:[],missing:null,won:false,points:0,passedHu:false};}
function legalTile(t:number){return Number.isInteger(t)&&t>=0&&t<27;}
function groups(c:number[],remaining:number):boolean{
 if(remaining===0)return c.every(v=>v===0);
 const t=c.findIndex(v=>v>0);if(t<0)return false;
 if(c[t]!>=3){c[t]!-=3;const ok=groups(c,remaining-1);c[t]!+=3;if(ok)return true;}
 if(t%9<=6&&c[t+1]!>0&&c[t+2]!>0){c[t]!--;c[t+1]!--;c[t+2]!--;const ok=groups(c,remaining-1);c[t]!++;c[t+1]!++;c[t+2]!++;if(ok)return true;}
 return false;
}
/** The common four melds + pair or seven pairs; all exposed sets count. */
export function isMahjongHu(p:Readonly<Player>,extra?:number):boolean{
 const tiles=[...p.tiles,...(extra===undefined?[]:[extra])],needed=4-p.melds.length;
 if(p.missing===null||needed<0||tiles.length!==2+3*needed||tiles.some(v=>!legalTile(v)||suit(v)===p.missing)||p.melds.some(m=>suit(m.tile)===p.missing))return false;
 const counts=Array<number>(27).fill(0);for(const t of tiles)counts[t]!++;
 if(needed===4&&counts.every(v=>v%2===0))return true;
 for(let t=0;t<27;t++)if(counts[t]!>=2){counts[t]!-=2;const ok=groups(counts,needed);counts[t]!+=2;if(ok)return true;}
 return false;
}
function missingRecommendation(p:Player){
 const counts=[0,0,0];for(const t of p.tiles)counts[suit(t)]!++;
 return counts.indexOf(Math.min(...counts));
}
function settle(s:MahjongState,summary:string){s.phase="done";s.turn=-1;s.claim=null;s.summary=summary;note(s,summary);}
const active=(s:MahjongState)=>s.players.filter(p=>!p.won).length;
function win(s:MahjongState,i:number,from:number|null){
 const p=s.players[i]!;if(p.won)throw Error("已经胡牌");
 if(from===null){for(let j=0;j<4;j++)if(j!==i&&!s.players[j]!.won){s.players[j]!.points-=2;p.points+=2;}}
 else{s.players[from]!.points-=1;p.points+=1;}
 p.won=true;note(s,label(i)+(from===null?" 自摸":" 点炮胡"));
}
function nextActive(s:MahjongState,after:number){for(let k=1;k<5;k++){const i=(after+k)%4;if(!s.players[i]!.won)return i;}return -1;}
function draw(s:MahjongState,i:number){
 if(active(s)<=1){settle(s,"三家胡牌 · 血战结束");return;}
 const t=s.wall.pop();if(t===undefined){settle(s,"牌墙摸完 · 流局");return;}
 const p=s.players[i]!;p.tiles.push(t);sorted(p.tiles);p.passedHu=false;s.turn=i;s.phase="discard";s.claim=null;
 note(s,label(i)+" 摸牌");
}
function baseClaim(s:MahjongState,i:number):Action[]{
 if(!s.claim||s.players[i]!.won||i===s.claim.from)return [];
 const p=s.players[i]!,t=s.claim.tile;
 if(p.missing===null||suit(t)===p.missing||p.tiles.some(x=>suit(x)===p.missing))return [];
 const result:Action[]=[];
 if(!p.passedHu&&isMahjongHu(p,t))result.push({kind:"hu",label:"胡牌"});
 if(count(p,t)>=3&&s.wall.length>0)result.push({kind:"kong",label:"杠",value:t});
 if(count(p,t)>=2)result.push({kind:"peng",label:"碰",value:t});
 return result;
}
function claimOptions(s:MahjongState,i:number):Action[]{
 const options=baseClaim(s,i),someoneHu=s.players.some((_,j)=>j!==i&&baseClaim(s,j).some(a=>a.kind==="hu"));
 return someoneHu?options.filter(a=>a.kind==="hu"):options;
}
function ownDiscardOptions(s:MahjongState,i:number):Action[]{
 const p=s.players[i]!,missingTiles=p.tiles.filter(t=>suit(t)===p.missing);
 const out:Action[]=[];
 if(!missingTiles.length){
  // After a peng there are only 14 - 3*m tiles to discard; a winning shape
  // formed at that moment is still not self-draw. Track via hand length/phase flag.
  if(s.claim===null&&isMahjongHu(p))out.push({kind:"hu",label:"自摸胡"});
  if(s.wall.length&&s.claim===null)for(const t of new Set(p.tiles))if(count(p,t)===4)out.push({kind:"kong",label:"暗杠 "+tileLabel(t),value:t});
 }
 for(const t of new Set(missingTiles.length?missingTiles:p.tiles))out.push({kind:"discard",label:"出 "+tileLabel(t),value:t});
 return out;
}
function ownerLegal(s:MahjongState):Action[]{
 if(s.phase==="done")return [];
 if(s.phase==="choose")return suits.map((name,value)=>({kind:"missing",label:"定缺"+name,value}));
 if(s.phase==="discard"&&s.turn===0)return ownDiscardOptions(s,0);
 if(s.phase==="claim"){
  const options=claimOptions(s,0);return options.length?[...options,{kind:"pass",label:"过"}]:[];
 }
 return [];
}
function claimRound(s:MahjongState,own?:Action){
 const claim=s.claim!;const from=claim.from,t=claim.tile;
 // The owner's choice is optional only when it has no legal decision.
 const decisions=new Map<number,Action>();
 for(let k=1;k<4;k++){
  const i=(from+k)%4,options=baseClaim(s,i);
  const action=i===0?own:options.find(a=>a.kind==="hu")??options.find(a=>a.kind==="kong")??options.find(a=>a.kind==="peng");
  if(i===0&&baseClaim(s,0).some(a=>a.kind==="hu")&&action?.kind!=="hu")s.players[0]!.passedHu=true;
  if(action&&action.kind!=="pass")decisions.set(i,action);
 }
 const winners=[...decisions].filter(([,a])=>a.kind==="hu");
 if(winners.length){
  // A single discarded tile is physically still in its river. Multiple
  // winners reference it for scoring; it is never duplicated into hands.
  for(const [i] of winners)win(s,i,from);
  draw(s,nextActive(s,from));return;
 }
 const first=[...decisions].find(([,a])=>a.kind==="peng"||a.kind==="kong");
 if(first){
  const [i,a]=first,p=s.players[i]!,n=a.kind==="kong"?3:2;
  remove(p,t,n);
  if(s.players[from]!.river.pop()!==t)throw Error("弃牌记录不一致");
  p.melds.push({kind:a.kind as "peng"|"kong",tile:t,from});note(s,label(i)+(n===3?" 杠 ":" 碰 ")+tileLabel(t));
  if(n===3){draw(s,i);return;}
  // A pending marker disables self-draw/kong after peng, until discard.
  s.phase="discard";s.turn=i;s.claim=claim;return;
 }
 draw(s,nextActive(s,from));
}
function discard(s:MahjongState,i:number,t:number){
 const p=s.players[i]!;remove(p,t);p.river.push(t);s.claim={from:i,tile:t};s.phase="claim";s.turn=i;
 note(s,label(i)+" 打 "+tileLabel(t));
}
function selfAction(s:MahjongState,i:number,action:Action){
 if(action.kind==="discard"){discard(s,i,action.value!);return;}
 if(action.kind==="hu"){win(s,i,null);draw(s,nextActive(s,i));return;}
 if(action.kind==="kong"){const t=action.value!,p=s.players[i]!;remove(p,t,4);p.melds.push({kind:"kong",tile:t,from:null});note(s,label(i)+" 暗杠");draw(s,i);return;}
 throw Error("当前不能执行动作");
}
function botDiscard(s:MahjongState,i:number){
 const options=ownDiscardOptions(s,i);
 const good=options.find(a=>a.kind==="hu")??options.find(a=>a.kind==="kong");
 if(good)return good;
 const tiles=options.filter(a=>a.kind==="discard"),p=s.players[i]!;
 const weight=(a:Action)=>{const t=a.value!;let n=count(p,t)*4;for(const x of p.tiles)if(x!==t&&suit(x)===suit(t)&&Math.abs(x-t)<=2)n++;return n;};
 return tiles.sort((a,b)=>weight(a)-weight(b)||(a.value??0)-(b.value??0))[0]!;
}
function drain(s:MahjongState):MahjongState{
 // At most a finite wall of 108 tiles and discard/claim operations. Stop
 // at a real owner decision. Never hide a pending claim or auto-play owner.
 for(let guard=0;guard<512;guard++){
  if(s.phase==="done"||ownerLegal(s).length)return s;
  if(s.phase==="claim"){claimRound(s);continue;}
  if(s.phase==="discard"&&s.turn!==0){selfAction(s,s.turn,botDiscard(s,s.turn));continue;}
  throw Error("麻将状态无可执行动作");
 }
 throw Error("麻将动作上限");
}
export function createMahjong(randomInt:(maxExclusive:number)=>number):MahjongState{
 const wall=Array.from({length:108},(_,i)=>i%27);
 for(let i=wall.length-1;i>0;i--){const j=randomInt(i+1);if(!Number.isInteger(j)||j<0||j>i)throw Error("随机源无效");[wall[i],wall[j]]=[wall[j]!,wall[i]!];}
 const players=Array.from({length:4},emptyPlayer);
 for(let n=0;n<13;n++)for(const p of players)p.tiles.push(wall.pop()!);
 for(const p of players)sorted(p.tiles);players[0]!.tiles.push(wall.pop()!);sorted(players[0]!.tiles);
 for(let i=1;i<4;i++)players[i]!.missing=missingRecommendation(players[i]!);
 return {kind:"mahjong",wall,players,phase:"choose",turn:0,claim:null,log:["免费娱乐 · 简化血战到底，先定缺"],summary:"等待定缺"};
}
export function actMahjong(state:MahjongState,kind:string,value?:number):MahjongState{
 const s=copy(state),action=ownerLegal(s).find(a=>a.kind===kind&&a.value===value);
 if(!action)throw Error("当前动作不合法");
 if(s.phase==="choose"){
  s.players[0]!.missing=value!;s.phase="discard";s.summary="定缺完成";
  note(s,`你定缺${suits[value!]}`);return drain(s);
 }
 if(s.phase==="claim")claimRound(s,action);
 else selfAction(s,0,action);
 return drain(s);
}
export function viewMahjong(s:MahjongState){
 const own=s.players[0]!;
 const phase=s.phase==="choose"?"定缺":s.phase==="claim"?"响应":s.phase==="done"?"结算":"摸打";
 const kind:"mahjong"="mahjong";
 return {kind,phase,turn:s.phase==="claim"?0:s.turn,done:s.phase==="done",hand:own.tiles.map(tileLabel),
  board:s.players.flatMap(p=>p.river.map(tileLabel)),players:s.players.map((p,index)=>({
   index,points:p.points,count:p.tiles.length,status:p.won?"已胡":s.phase==="choose"?"定缺中":"在局",bet:0,delta:p.points,
   revealed:p.melds.flatMap(m=>Array<string>(m.kind==="kong"?4:3).fill(m.from===null&&index!==0&&s.phase!=="done"?"🀫":tileLabel(m.tile)))
  })),legal:ownerLegal(s),log:[...s.log],summary:s.summary,pot:0,
  river:s.players.map(p=>p.river.map(tileLabel)),melds:s.players.map((p,i)=>p.melds.map(m=>({kind:m.kind,tile:m.from===null&&i!==0&&s.phase!=="done"?"🀫":tileLabel(m.tile)}))),
  missing:s.phase==="choose"?[null,null,null,null]:s.players.map(p=>p.missing===null?null:suits[p.missing]),
  wallCount:s.wall.length};
}
