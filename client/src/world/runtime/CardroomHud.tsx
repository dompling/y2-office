import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent,type MouseEvent as ReactMouseEvent} from "react";
import {CardroomTouchGate} from "./cardroomTouch";
import type {CardroomRoundView,CardroomRpc,CardroomReply} from "../../../../server/src/games/cardroomProtocol";
import {cardroomSpecs,type CardroomGame} from "../../../../server/src/games/tableLayout";
type Progress={seated:number;total:number;detail:string};
const gameName=(v:CardroomGame)=>v==="poker"?"德州扑克":"四川麻将 · 简化血战";
export const newRequestId=()=>typeof crypto.randomUUID==="function"?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");
export const roundOpen=(r:CardroomRoundView|null)=>!!r&&r.phase!=="closed";
function decode(reply:CardroomReply):CardroomRoundView|null{
 if(!reply.content)return null;
 const r=JSON.parse(reply.content) as CardroomRoundView;
 if(!r||typeof r.id!=="string"||!Number.isSafeInteger(r.version)||!Number.isSafeInteger(r.revision)||!cardroomSpecs[r.game]||
    !["seating","playing","finished","closed"].includes(r.phase)||!Array.isArray(r.seats)||r.seats.length!==cardroomSpecs[r.game].seatIds.length||
    r.seats.some((s,i)=>s.index!==i||typeof s.name!=="string"||!cardroomSpecs[r.game].seatIds.some(id=>id===s.seatId))||
    r.seats[0]?.actorId!==r.actorId||r.seats[0]?.seatId!==r.seatId)throw Error("牌局响应不一致");
 return r;
}
/** While this world is visible, fetch the owner's durable private round.
 * Only one command at a time; old poll responses cannot overwrite a reply. */
export function useCardroom(rpc:CardroomRpc|undefined,enabled:boolean){
 const [round,setRound]=useState<CardroomRoundView|null>(null),[pending,setPending]=useState(false),[error,setError]=useState("");
 const roundRef=useRef(round),busy=useRef(false),epoch=useRef(0);
 const transport=useRef(rpc);transport.current=rpc;
 function adopt(r:CardroomRoundView|null){if(roundRef.current?.id===r?.id&&roundRef.current?.version===r?.version)return;roundRef.current=r;setRound(r);}
 useEffect(()=>{
  if(!enabled||!transport.current){epoch.current++;adopt(null);return;}
  let mounted=true;
  async function read(){
   if(!mounted||busy.current||document.visibilityState==="hidden")return;
   const n=++epoch.current;
   try{const r=decode(await transport.current!.read());if(mounted&&n===epoch.current&&!busy.current){adopt(r);}}
   catch(e){if(mounted&&n===epoch.current)setError(e instanceof Error?e.message:String(e));}
  }
  void read();const t=window.setInterval(()=>void read(),2500);
  const wake=()=>void read();window.addEventListener("focus",wake);
  return()=>{mounted=false;epoch.current++;clearInterval(t);window.removeEventListener("focus",wake);};
 },[enabled]);
 async function command(fn:(r:CardroomRpc)=>Promise<CardroomReply>){
  if(!enabled||!transport.current||busy.current)return;
  busy.current=true;const n=++epoch.current;setPending(true);setError("");
  try{const r=decode(await fn(transport.current));if(n===epoch.current)adopt(r);}
  catch(e){if(n===epoch.current)setError(e instanceof Error?e.message:String(e));}
  finally{busy.current=false;setPending(false);}
 }
 return {round,roundRef,pending,error,command,clearError:()=>setError("")};
}
const button="rounded-xl bg-[#f3dbc0] text-[#2a382e] px-3 py-2 text-sm font-bold shadow-sm disabled:opacity-50 min-h-10 touch-manipulation";
const card=(t:string)=>"inline-grid h-10 min-w-[36px] place-content-center rounded-md border border-[#baa68d] bg-[#fff7e5] px-1 text-[15px] font-black touch-manipulation "+(/[♥♦]/.test(t)?"text-[#ad392c]":"text-[#29463c]");
export function CardroomHud({round,pending,error,readySeat,progress,revision,actorId,blocked,canStart,onGuide,onEntrance,onSeat,verifySeat,commands}:{
 round:CardroomRoundView|null;pending:boolean;error:string;readySeat:string|null;progress:Progress|null;revision:number;actorId:number;
 blocked:boolean;canStart:boolean;onGuide:()=>void;onEntrance:()=>void;onSeat:(game:CardroomGame)=>void;verifySeat:(id:string)=>boolean;commands:ReturnType<typeof useCardroom>;
}){
 const gate=useRef(new CardroomTouchGate());
 useEffect(()=>{
  const down=(e:PointerEvent)=>{if(e.pointerType==="touch")gate.current.down(e.pointerId);};
  const end=(e:PointerEvent)=>{if(e.pointerType==="touch")window.setTimeout(()=>gate.current.up(e.pointerId),0);};
  window.addEventListener("pointerdown",down,true);window.addEventListener("pointerup",end,true);window.addEventListener("pointercancel",end,true);
  const clear=()=>gate.current.clear();window.addEventListener("blur",clear);
  return()=>{window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",end,true);window.removeEventListener("pointercancel",end,true);window.removeEventListener("blur",clear);clear();};
 },[]);
 function touchAction(action:()=>void){
  return {
   onPointerDown:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="mouse")gate.current.mouseDown();if(e.pointerType==="touch"&&e.isPrimary&&!e.currentTarget.disabled)gate.current.start(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now());},
   onPointerMove:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch")gate.current.move(e.pointerId,e.clientX,e.clientY);},
   onPointerCancel:(e:ReactPointerEvent<HTMLButtonElement>)=>gate.current.cancel(e.pointerId),
   onPointerUp:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch"&&!e.currentTarget.disabled&&gate.current.finish(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now())){e.preventDefault();e.stopPropagation();action();}},
   onClick:(e:ReactMouseEvent<HTMLButtonElement>)=>{if(gate.current.suppressClick(performance.now(),e.detail)){e.preventDefault();return;}action();},
  };
 }
 const open=roundOpen(round),r=open?round:null,g=r?.gameView;
 const same=!!r&&r.revision===revision&&r.actorId===actorId;
 const send=(f:(rpc:CardroomRpc)=>Promise<CardroomReply>)=>void commands.command(f);
 const req=()=>({roundId:r!.id,version:r!.version,requestId:newRequestId()});
 const selected=readySeat?.replace("annex-seat-","");
 const selectedGame=selected&&(["poker","mahjong"] as const).find(v=>cardroomSpecs[v].seatIds.some(s=>s===selected));
 const top="calc(47px + max(var(--top-padding, 0px), var(--twsa-safe-area-inset-top, 0px)))";
 const bottom="calc(66px + max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)))";
 if(!r)return <div data-testid="cardroom-entry" className="pointer-events-none absolute right-3 z-10 flex max-w-[min(320px,calc(100%-138px))] flex-wrap gap-1.5 justify-end" style={{bottom:"calc(88px + max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)))"}}>
  <div className="pointer-events-auto rounded-2xl bg-[#233f3b]/95 p-2 text-[11px] text-[#fff2d9] shadow-lg">
   <div className="mb-1 font-bold">♠ 棋牌室 · 一楼南侧</div>
   <div className="flex flex-wrap gap-1">
    <button className={button} disabled={blocked} {...touchAction(onGuide)}>查看全屋</button>
    <button className={button} disabled={blocked} {...touchAction(onEntrance)}>走到入口</button>
    {(["poker","mahjong"] as const).map(k=><button key={k} className={button} disabled={blocked} {...touchAction(()=>onSeat(k))}>{k==="poker"?"去德州桌":"去川麻桌"}</button>)}
    {selectedGame&&<button data-testid="cardroom-prepare" data-seat={selected} className={button+" bg-[#81d1aa]"} disabled={pending||blocked||!canStart} {...touchAction(()=>{if(verifySeat(selected!))send(rpc=>rpc.prepare({revision,game:selectedGame,seatId:selected!,actorId,requestId:newRequestId()}));})}>邀请机器人入座</button>}
   </div>
   {error&&<div role="alert" className="mt-1 max-h-20 overflow-y-auto break-words text-[#ffd9bb]">{error}</div>}
  </div>
 </div>;
 return <div className="pointer-events-none absolute inset-0 z-20" data-testid="cardroom-hud" data-game={r.game} data-phase={r.phase} data-round={r.id} data-round-version={r.version}>
  <header style={{top}} className="absolute inset-x-3 mx-auto max-w-xl rounded-2xl bg-[#183b36]/95 text-[#fff1db] p-2 shadow-lg pointer-events-auto">
   <div className="flex items-center justify-between gap-2">
    <div className="min-w-0"><div className="text-base font-black">{gameName(r.game)}</div>
    <div className="text-[11px]">免费娱乐积分 · 其他席是游戏机器人，非本人 AI</div></div>
    <button data-testid="cardroom-leave" className={button} disabled={pending} {...touchAction(()=>send(rpc=>rpc.leave(req())))}>离桌</button>
   </div>
   <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] leading-snug">
   {r.seats.map(s=>{const p=g?.players[s.index];return <span key={s.index} className="rounded bg-white/10 px-1.5 py-1">{s.robot?"机器人 ":"你 · "}{s.name}{p?": "+p.points+(p.status==="folded"?" 弃牌":p.status==="winner"?" 胜":p.status==="已胡"?" 胡":""):""}</span>;})}
   </div>
  </header>
  <section style={{bottom}} className="absolute inset-x-2 mx-auto max-w-3xl touch-manipulation rounded-2xl bg-[#163833]/95 p-2.5 text-[#fff3d7] shadow-2xl pointer-events-auto">
   {!same?<div role="alert">牌局与当前地图或控制人物不一致，请离桌后重新选择。</div>:r.phase==="seating"?<>
    <p className="text-sm font-bold">已到齐 {progress?.seated??0}/{r.seats.length} · {progress?.detail??"等待场景准备"}</p>
    <button data-testid="cardroom-start" className={button+" mt-2 w-full bg-[#81d1aa]"} disabled={pending||!same||progress?.seated!==r.seats.length||!canStart} {...touchAction(()=>send(rpc=>rpc.start(req())))}>人齐 · 正式开局</button>
   </>:g&&<>
    <div className="flex justify-between items-center gap-2 text-xs leading-tight"><b>{g.phase} · {g.summary}</b>{r.game==="poker"?<span>底池 {g.pot}</span>:<span>余牌 {(g as typeof g&{wallCount?:number}).wallCount??"—"}</span>}</div>
    {r.game==="poker"&&<div className="mt-1 flex gap-1 items-center text-[11px]">公共牌 {g.board.length?g.board.map((c,i)=><span key={i} className={card(c)+" h-7 min-w-7 text-xs"}>{c}</span>):"未翻牌"} </div>}
    {r.game==="mahjong"&&g.board.length>0&&<div className="mt-1 flex flex-wrap gap-1 items-center text-[11px]" aria-label="最新公共牌河">牌河 {g.board.slice(-6).map((t,i)=><span key={i} className="rounded bg-[#f9efda] px-1 py-0.5 text-[13px] font-bold text-[#29463c]">{t}</span>)}</div>}
    <div className="mt-1 text-[11px]">你的手牌（只有你可见）</div>
    <div className="flex flex-wrap gap-1" data-testid="cardroom-hand">
     {g.hand.map((c,i)=>{
      const discard=g.legal.find(a=>a.kind==="discard"&&a.label.includes(c));
      return discard&&r.phase==="playing"?<button key={i} className={card(c)+" ring-2 ring-[#86d9b1] disabled:opacity-50"} data-testid="cardroom-discard" aria-label={"打出"+c} disabled={pending||!canStart||progress?.seated!==r.seats.length} {...touchAction(()=>send(rpc=>rpc.play({...req(),kind:discard.kind,value:discard.value??-1})))}>{c}</button>:<span key={i} className={card(c)+(g.legal.some(a=>a.kind==="discard")?" opacity-45":"")}>{c}</span>;
     })}
    </div>
    {r.phase==="playing"&&<div className="mt-2 flex flex-wrap gap-1" data-testid="cardroom-actions">
     {g.legal.filter(a=>a.kind!=="discard").map((a,i)=><button key={i} className={button} data-action={a.kind} disabled={pending||!canStart||progress?.seated!==r.seats.length} {...touchAction(()=>send(rpc=>rpc.play({...req(),kind:a.kind,value:a.value??-1})))}>{a.label}</button>)}
     {g.legal.some(a=>a.kind==="discard")&&<span className="text-xs">点亮的手牌即可打出</span>}
    </div>}
    {r.phase==="finished"&&<p data-testid="cardroom-result" className="mt-2 font-bold text-[#a5ebbb]">本局结算完成 · {g.summary} · 仅本局娱乐积分</p>}
    <div className="mt-1 truncate text-[10px] text-[#e3d4ac]" title={g.log.at(-1)}>{g.log.at(-1)}</div>
   </>}
   {pending&&<p role="status" className="text-xs">服务端处理中…</p>}
   {error&&<p role="alert" className="max-h-20 overflow-y-auto break-words text-xs text-[#ffd0ad]">{error}</p>}
  </section>
 </div>;
}
