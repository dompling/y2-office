import {useEffect,useRef,type PointerEvent as ReactPointerEvent,type MouseEvent as ReactMouseEvent} from "react";
import {CardroomTouchGate} from "./cardroomTouch";
/** Optional action only after physically arriving at an exercise station or bench.
 * All location/looking/activity verbs use the real scene meshes. */
export function GymHud({disabled,onInvite}:{disabled:boolean;onInvite:()=>void}){
 const gate=useRef(new CardroomTouchGate());
 useEffect(()=>{
  const down=(e:PointerEvent)=>{if(e.pointerType==="touch")gate.current.down(e.pointerId);};
  const end=(e:PointerEvent)=>{if(e.pointerType==="touch")window.setTimeout(()=>gate.current.up(e.pointerId),0);};
  const clear=()=>gate.current.clear();
  window.addEventListener("pointerdown",down,true);window.addEventListener("pointerup",end,true);window.addEventListener("pointercancel",end,true);window.addEventListener("blur",clear);
  return()=>{window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",end,true);window.removeEventListener("pointercancel",end,true);window.removeEventListener("blur",clear);clear();};
 },[]);
 function action(fn:()=>void){
  const run=()=>{if(disabled)return;fn();};
  return {onPointerDown:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="mouse")gate.current.mouseDown();else if(e.pointerType==="touch"&&e.isPrimary&&!e.currentTarget.disabled)gate.current.start(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now());},
   onPointerMove:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch")gate.current.move(e.pointerId,e.clientX,e.clientY);},
   onPointerCancel:(e:ReactPointerEvent<HTMLButtonElement>)=>gate.current.cancel(e.pointerId),
   onPointerUp:(e:ReactPointerEvent<HTMLButtonElement>)=>{if(e.pointerType==="touch"&&!e.currentTarget.disabled&&gate.current.finish(e.pointerId,e.currentTarget,e.clientX,e.clientY,performance.now())){e.preventDefault();e.stopPropagation();run();}},
   onClick:(e:ReactMouseEvent<HTMLButtonElement>)=>{if(gate.current.suppressClick(performance.now(),e.detail)){e.preventDefault();return;}run();}};
 }
 return <div className="pointer-events-none absolute right-3 z-10" style={{bottom:"calc(84px + max(var(--bottom-padding, 0px), var(--twsa-safe-area-inset-bottom, 0px)))"}}>
  <button type="button" data-testid="gym-invite" className="pointer-events-auto min-h-11 rounded-full bg-[#203e3a]/95 px-3 py-2 text-xs font-bold text-[#f5e5cd] shadow-lg disabled:opacity-50 touch-manipulation" disabled={disabled} title="邀请空闲伙伴沿真实路径运动，不发送AI消息" {...action(onInvite)}>一起锻炼</button>
 </div>;
}
