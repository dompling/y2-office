import {useLayoutEffect,useRef,useState,type PointerEvent} from "react";
import type {Point} from "../domain/blueprint";

export function usePlanView(w:number,h:number,cancel:()=>void,tool:string){
  const el=useRef<SVGSVGElement>(null);
  const [pan,setPan]=useState(false);
  const touches=useRef(new Map<number,Point>()),moving=useRef(false);
  const [view,set]=useState({x:-200,y:-200,k:1});
  const current=useRef(view);
  function change(k:number,x:number,y:number){
    const v={k,x:Math.min(w-200-w/k,Math.max(-200,x)),y:Math.min(h-200-h/k,Math.max(-200,y))};
    current.current=v;set(v);
  }
  function transform(factor:number,from:Point,to=from){
    const elmt=el.current!,rect=elmt.getBoundingClientRect();
    const {x,y,k}=current.current,next=Math.max(1,Math.min(5,k*factor));
    const scale=Math.min(rect.width/w,rect.height/h);
    if(!scale)return;
    const cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
    change(next,x+(w/2+(from[0]-cx)/scale)/k-(w/2+(to[0]-cx)/scale)/next,
      y+(h/2+(from[1]-cy)/scale)/k-(h/2+(to[1]-cy)/scale)/next);
  }
  function zoom(factor:number){
    cancel();
    const r=el.current!.getBoundingClientRect();
    transform(factor,[r.left+r.width/2,r.top+r.height/2]);
  }
  useLayoutEffect(()=>{cancel();setPan(false);moving.current=false;touches.current.clear();},[tool]);
  useLayoutEffect(()=>{
    const svg=el.current!;
    function wheel(e:WheelEvent){
      if(e.ctrlKey||e.metaKey||touches.current.size||!e.deltaY)return;
      e.preventDefault();cancel();transform(e.deltaY<0?1.15:1/1.15,[e.clientX,e.clientY]);
    }
    svg.addEventListener("wheel",wheel,{passive:false});
    return ()=>svg.removeEventListener("wheel",wheel);
  },[w,h]);
  function measure(){
    const [a,b]=touches.current.values();
    if(!b)return {center:a!,distance:0};
    const center:Point=[(a![0]+b[0])/2,(a![1]+b[1])/2];
    return {center,distance:Math.hypot(a![0]-b[0],a![1]-b[1])};
  }
  return {el,pan,setPan,zoom,view,percent:Math.round(view.k*100),
    box:[view.x,view.y,w/view.k,h/view.k].join(" "),
    down(e:PointerEvent<SVGSVGElement>){
      if(e.button!==0&&e.button!==1)return true;
      touches.current.set(e.pointerId,[e.clientX,e.clientY]);
      e.currentTarget.setPointerCapture(e.pointerId);
      if(touches.current.size>1||pan||e.button===1){moving.current=true;cancel();}
      return moving.current;
    },
    move(e:PointerEvent<SVGSVGElement>){
      const points=touches.current;
      if(!points.has(e.pointerId))return pan||moving.current;
      const old=measure();
      points.set(e.pointerId,[e.clientX,e.clientY]);
      if(!moving.current)return false;
      const next=measure();
      if(points.size<=2)transform(old.distance>1?next.distance/old.distance:1,old.center,next.center);
      return true;
    },
    up(id:number){
      const consumed=moving.current;
      touches.current.delete(id);
      if(!touches.current.size)moving.current=false;
      return consumed;
    },
  };
}
