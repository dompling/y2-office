import { useEffect, useRef, type PointerEvent, type CSSProperties } from "react";
import { joystickVector, type MotionVector } from "./engine/motionPresentation";

/** Separate DOM pointer owner: steering never enters the canvas drag/tap
 * recognizer. Capture also handles a thumb that leaves the hit region. */
export function VirtualJoystick({onChange,style}:{onChange:(motion:MotionVector)=>void;style?:CSSProperties}) {
 const owner=useRef<number|null>(null),pad=useRef<HTMLDivElement>(null),knob=useRef<HTMLDivElement>(null);
 const change=useRef(onChange);change.current=onChange;
 function reset(){
  const id=owner.current;owner.current=null;change.current({right:0,forward:0});
  if(knob.current)knob.current.style.transform="translate(-50%, -50%)";
  if(pad.current){pad.current.dataset.active="false";if(id!==null&&pad.current.hasPointerCapture(id))pad.current.releasePointerCapture(id);}
 }
 useEffect(()=>{
  function visibility(){if(document.visibilityState==="hidden")reset();}
  window.addEventListener("blur",reset);document.addEventListener("visibilitychange",visibility);
  return ()=>{reset();window.removeEventListener("blur",reset);document.removeEventListener("visibilitychange",visibility);};
 },[]);
 function update(e:PointerEvent<HTMLDivElement>){
  const r=e.currentTarget.getBoundingClientRect(),range=Math.min(r.width,r.height)*.31;
  const vector=joystickVector(e.clientX-r.left-r.width*.5,e.clientY-r.top-r.height*.5,range);
  change.current(vector);
  if(knob.current)knob.current.style.transform="translate(calc(-50% + "+(vector.right*range)+"px), calc(-50% + "+(-vector.forward*range)+"px))";
 }
 function finish(e:PointerEvent<HTMLDivElement>){e.stopPropagation();if(owner.current===e.pointerId)reset();}
 return <div role="group" aria-label="虚拟摇杆移动控制" data-testid="virtual-joystick"
    ref={pad} data-active="false" className="absolute z-10 select-none rounded-full border border-white/50 bg-slate-900/35 shadow-lg"
    style={{width:"clamp(88px, 25vw, 122px)",aspectRatio:"1",touchAction:"none",cursor:"grab",...style}}
    onPointerDown={e=>{
      if(e.button!==0||owner.current!==null)return;
      e.preventDefault();e.stopPropagation();owner.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.active="true";update(e);
    }}
    onPointerMove={e=>{if(owner.current===e.pointerId){e.preventDefault();e.stopPropagation();update(e);}}}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onContextMenu={e=>e.preventDefault()}>
   <span aria-hidden="true" className="pointer-events-none absolute inset-[13%] rounded-full border border-white/20"/>
   {["↑","←","→","↓"].map((direction,i)=><span key={direction} aria-hidden="true" className="pointer-events-none absolute text-white/80 font-bold text-sm leading-none"
     style={i===0?{top:"8%",left:"50%",transform:"translateX(-50%)"}:i===1?{left:"8%",top:"50%",transform:"translateY(-50%)"}:i===2?{right:"8%",top:"50%",transform:"translateY(-50%)"}:{bottom:"8%",left:"50%",transform:"translateX(-50%)"}}>{direction}</span>)}
   <div ref={knob} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-[36%] w-[36%] rounded-full bg-white/85 shadow-md" style={{transform:"translate(-50%, -50%)"}}/>
 </div>;
}
