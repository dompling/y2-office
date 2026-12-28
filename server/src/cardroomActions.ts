import {defineAction,z,type Ctx} from "@hatch/space-sdk";
import {and,asc,eq,sql} from "drizzle-orm";
import * as schema from "./schema";
import {requireWorldOwner} from "./world/revisions";
import {activeExpansionDelivery} from "./expansionActions";
import {compileExpansion} from "./world/expansion";
import {tableLayout} from "./games/tableLayout";
import {createPoker,actPoker,viewPoker,type PokerState} from "./games/poker";
import {createMahjong,actMahjong,viewMahjong,type MahjongState} from "./games/mahjong";
import type {CardroomRoundView,CardroomSeat,CardroomReply} from "./games/cardroomProtocol";

const key="y2-cardroom:v1:round";
/** One bounded Space-local CAS record. No account, payment, real-money or
 * transferable currency, and no employee chat/dispatch action. */
type Round=Omit<CardroomRoundView,"gameView">&{
  state:PokerState|MahjongState|null;
  last:{requestId:string;signature:string};
};
function owner(ctx:Ctx){requireWorldOwner(ctx.viewer);if(ctx.viewer?.source!=="local")throw Error("仅空间主人本地身份可打牌");}
function secureInt(max:number){
 if(!Number.isSafeInteger(max)||max<1||max>65536)throw Error("非法洗牌范围");
 const b=new Uint32Array(1),limit=Math.floor(0x100000000/max)*max;
 do{crypto.getRandomValues(b);}while(b[0]!>=limit);
 return b[0]!%max;
}
async function latest(ctx:Ctx){const [row]=await ctx.db<typeof schema>().select().from(schema.settings).where(eq(schema.settings.key,key)).limit(1);
 return row?{raw:row.value,round:JSON.parse(row.value) as Round}:null;}
function view(r:Round|null):CardroomReply{
 if(!r)return {content:""};
 const {state,last,...o}=r;
 const gameView=state&&r.phase!=="closed"?(r.game==="poker"?viewPoker(state as PokerState):viewMahjong(state as MahjongState)):null;
 return {content:JSON.stringify({...o,gameView} satisfies CardroomRoundView)};
}
async function save(ctx:Ctx,prior:Awaited<ReturnType<typeof latest>>,round:Round){
 const db=ctx.db<typeof schema>(),table=schema.settings,raw=JSON.stringify(round);
 // Checking the latest active epoch inside the same SQL UPDATE closes
 // the race between verifying the blueprint and committing a card action.
 const intact=round.phase==="closed"?undefined:sql`not exists (select 1 from ${table} where ${table.key} like ${"y2-expansion:v1:office:revision:%"} and json_extract(${table.value}, '$.activeEpoch') > ${round.revision})`;
 const rows=prior?await db.update(table).set({value:raw}).where(and(eq(table.key,key),eq(table.value,prior.raw),intact)).returning({key:table.key}):
   await db.insert(table).values({key,value:raw}).onConflictDoNothing().returning({key:table.key});
 if(rows.length===1)return view(round);
 const existing=(await latest(ctx))?.round;
 if(existing&&existing.last.requestId===round.last.requestId&&existing.last.signature===round.last.signature)return view(existing);
 throw Error("牌局已变化，请刷新后重试");
}
function replay(r:Round|undefined,requestId:string,signature:string){
 if(r?.last.requestId!==requestId)return false;
 if(r.last.signature!==signature)throw Error("相同请求不能改变动作");
 return true;
}
const reqId=z.string().regex(/^[A-Za-z0-9_-]{1,96}$/);
const game=z.enum(["poker","mahjong"]);
const roundSchema=z.object({roundId:reqId,version:z.number().int().min(1).max(1000000),requestId:reqId});
const reply=z.object({content:z.string().max(200000)});
async function verifyLayout(ctx:Ctx,r:Pick<Round,"revision"|"game"|"seatId">){
 const d=await activeExpansionDelivery(ctx);
 if(!d.active||d.revision!==r.revision)throw Error("棋牌室版本已变化，请离桌");
 return tableLayout(compileExpansion(d.active),r.game,r.seatId);
}
function phase(r:Round){const v=r.game==="poker"?viewPoker(r.state as PokerState):viewMahjong(r.state as MahjongState);return v.done?"finished":"playing" as const;}
async function mutate(ctx:Ctx,args:{roundId:string;version:number;requestId:string},op:string,fn:(r:Round)=>Promise<Round>|Round){
 owner(ctx);const prior=await latest(ctx),r=prior?.round,sig=JSON.stringify([op,args]);
 if(!r||r.id!==args.roundId)throw Error("牌局不存在或已换局");
 if(replay(r,args.requestId,sig))return view(r);
 if(r.version!==args.version)throw Error("操作版本已过期，请刷新");
 const n=await fn(r);
 return save(ctx,prior,{...n,version:r.version+1,last:{requestId:args.requestId,signature:sig}});
}
export const cardroomActions={
 readCardroom:defineAction({description:"主人只读取得本人牌局（机器人和牌墙暗牌不返回）。",request:z.object({}),response:reply,
  async handler(ctx){owner(ctx);return view((await latest(ctx))?.round??null);}}),
 prepareCardroom:defineAction({description:"在当前已生效棋牌室预订座位，选空闲员工的游戏机器人形象；不发真实员工消息、不发牌。",
 request:z.object({revision:z.number().int().positive().max(999999999),game,seatId:z.string().max(40),actorId:z.number().int().nonnegative(),requestId:reqId}),response:reply,
 async handler(ctx,args){owner(ctx);const prior=await latest(ctx),old=prior?.round,sig=JSON.stringify(["prepare",args]);
  if(replay(old,args.requestId,sig))return view(old!);
  if(old&&old.phase!=="closed")throw Error("已有牌局，请先离桌");
  const layout=await verifyLayout(ctx,args);
  const people=await ctx.db<typeof schema>().select({id:schema.members.id,name:schema.members.name,status:schema.members.status}).from(schema.members).orderBy(asc(schema.members.sortOrder),asc(schema.members.id));
  const player=args.actorId===0?{id:0,name:"安静"}:people.find(p=>p.id===args.actorId);
  if(!player)throw Error("当前控制人物不存在");
  const bots=people.filter(p=>p.id!==player.id&&(p.status==="idle"||p.status==="slacking")).slice(0,layout.seats.length-1);
  if(bots.length<layout.seats.length-1)throw Error("空闲角色不足，先让成员结束会议或工作；也可选四人麻将");
  const start=layout.seats.findIndex(s=>s.id===args.seatId),roster=[player,...bots];
  const seats:CardroomSeat[]=roster.map((p,index)=>({actorId:p.id,name:p.name,robot:index!==0,index,seatId:layout.seats[(start+index)%layout.seats.length]!.id}));
  return save(ctx,prior,{id:crypto.randomUUID(),version:1,revision:args.revision,game:args.game,actorId:args.actorId,seatId:args.seatId,phase:"seating",seats,state:null,last:{requestId:args.requestId,signature:sig}});
 }}),
 startCardroomRound:defineAction({description:"在预订座位渲染到达后由主人开始一局免费娱乐。洗牌和规则只在服务端执行。",request:roundSchema,response:reply,
 async handler(ctx,args){return mutate(ctx,args,"start",async r=>{
  if(r.phase!=="seating")throw Error("牌局已经开始");
  await verifyLayout(ctx,r);
  const people=await ctx.db<typeof schema>().select({id:schema.members.id,status:schema.members.status}).from(schema.members);
  if(r.seats.some(s=>s.robot&&!people.some(p=>p.id===s.actorId&&(p.status==="idle"||p.status==="slacking"))))throw Error("机器人形象对应成员已进入工作状态，请取消重选");
  const n={...r,state:r.game==="poker"?createPoker(secureInt):createMahjong(secureInt)};
  return {...n,phase:phase(n)};
 });}}),
 playCardroom:defineAction({description:"按当前局ID和版本提交本人合法动作。机器人自动按规则行动；积分为本局免费娱乐，不能购买兑换。",
 request:roundSchema.extend({kind:z.string().max(24),value:z.number().int().min(-1).max(10000)}),response:reply,
 async handler(ctx,args){return mutate(ctx,args,"play",async r=>{
  if(r.phase!=="playing"||!r.state)throw Error("牌局不在进行");
  await verifyLayout(ctx,r);
  const value=args.value<0?undefined:args.value;
  const state=r.game==="poker"?actPoker(r.state as PokerState,args.kind,value):actMahjong(r.state as MahjongState,args.kind,value);
  const n={...r,state};return {...n,phase:phase(n)};
 });}}),
 leaveCardroom:defineAction({description:"离桌或取消。保留本局状态记录但不派发员工消息。无充值、奖励或奖品。",
 request:roundSchema,response:reply,async handler(ctx,args){return mutate(ctx,args,"leave",r=>{
  if(r.phase==="closed")throw Error("已经离桌");
  return {...r,phase:"closed"};
 });}}),
};
