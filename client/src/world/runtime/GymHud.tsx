import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent,type MouseEvent as ReactMouseEvent} from "react";
import type {GymActivity} from "../../../../server/src/world/gymExpansion";
import {CardroomTouchGate} from "./cardroomTouch";
const items=[["run","跑步机"],["lift","哑铃训练"],["yoga","瑜伽伸展"],["drink","饮水"]] as const;
const control="min-h-10 rounded-lg bg-[#f5e5cd] px-2 py-1.5 font-bold text-[#243c39] shadow-sm disabled:opacity-50 touch-manipulation";
/** Scene-bound shortcut only. The player still physically follows the
 * existing navigation/interaction station route. No modal or fake game. */
export function GymHud({disabled,onOverview,onRoom,onEntrance,onExercise,onBench,onInvite}:{
 disabled:boolean;onOverview:()=>void;onRoom:()=>void;onEntrance:()=>void;onExercise:(activity:GymActivity)=>void;onBench:()=>void;onInvite:()=>void;
}){
 const [open,setOpen]=useState(false),gate=useRef(new CardroomTouchGate());
 useEffect(()=>{
  const down=(e:PointerEvent)=>{if(e.pointerType==="touch")gate.current.down(e.pointerId);};
  const end=(e:PointerEvent)=>{if(e.pointerType==="touch")window.setTimeout(()=>gate.current.up(e.pointerId),0);};
  const clear=()=>gate.current.clear();
  window.addEventListener("pointerdown",down,true);window.addEventListener("pointerup",end,true);window.addEventListener("pointercancel",end,true);window.addEventListener("blur",clear);
  return()=>{window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",end,true);window.removeEventListener("pointercancel",end,true);window.removeEventListener("blur",clear);clear();};
 },[]);
 function action(fn:()=>void,collapse=true){
  const run=()=>{if(disabled)return;fn();if(collapse)setOpen(false);};
  return {onPointerDown:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="mouse")gate.current.mouseDown();else if(e.pointerType==="touch"&&e.isPrimary&&!e.currentTarget.disabled)gate.current.start(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now());},
   onPointerMove:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch")gate.current.move(e.pointerId,e.clientX,e.clientY);},
   onPointerCancel:(e:ReactPointerEvent<HTMLButtonElement>)=>gate.current.cancel(e.pointerId),
   onPointerUp:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch"&&!e.currentTarget.disabled&&gate.current.finish(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now())){e.preventDefault();e.stopPropagation();run();}},
   onClick:(e:ReactMouseEvent<HTMLButtonElement>)=>{if(gate.current.suppressClick(performance.now(),e.detail)){e.preventDefault();return;}run();}};
 }
 return <div className="pointer-events-none absolute left-3 z-10 max-w-[150px]" style={{top:"calc(56px + max(var(--top-padding, 0px), var(--twsa-safe-area-inset-top, 0px)))"}}>
  <div className="pointer-events-auto rounded-2xl bg-[#203e3a]/95 p-2 text-white shadow-lg text-xs">
   <button type="button" data-testid="gym-toggle" aria-expanded={open} className="w-full min-h-10 rounded-xl bg-[#b7d9c8] px-2 py-1 font-black text-[#263f39] touch-manipulation" disabled={disabled} {...action(()=>setOpen(v=>!v),false)}>健身房 {open?"−":"＋"}</button>
   {open&&<div data-testid="gym-actions" className="mt-1 grid grid-cols-2 gap-1 text-[11px]">
    <button type="button" className={control} disabled={disabled} {...action(onOverview)}>查看全屋</button>
    <button type="button" data-testid="gym-view" className={control} disabled={disabled} {...action(onRoom)}>房间特写</button>
    <button type="button" data-testid="gym-enter" className={control+" col-span-2"} disabled={disabled} {...action(onEntrance)}>前往健身房</button>
    {items.map(([id,label])=><button key={id} type="button" data-testid={"gym-"+id} className={control} disabled={disabled} {...action(()=>onExercise(id))}>{label}</button>)}
    <button type="button" data-testid="gym-bench" className={control} disabled={disabled} {...action(onBench)}>长凳休息</button>
    <button type="button" data-testid="gym-invite" className={control} disabled={disabled} {...action(onInvite)}>一起锻炼</button>
    <small className="col-span-2 text-[#e8d6b5] leading-tight">场景动作 · 空闲伙伴参与，不发送 AI 消息</small>
   </div>}
  </div>
 </div>;
}
