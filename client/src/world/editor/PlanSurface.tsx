import {useEffect,useRef,useState,type PointerEvent,type ReactNode} from "react";
import type {Blueprint,Level,Point} from "../domain/blueprint";
import type {Asset} from "../domain/assets";
import {dimensions,furnish,pickItem} from "../furniture/catalog";
import {inside} from "./topology";
import type {Tool} from "./room";

export type Placement={asset:Asset;id:string;yaw:number};
export function placement(plan:Blueprint,l:Level,loop:Point[]|undefined,p:Placement,at:Point){
  const [w,d]=dimensions(p.asset,p.yaw);
  const {width,depth}=plan.footprint;
  if(at[0]<w/2||at[1]<d/2||at[0]+w/2>width||at[1]+d/2>depth||p.asset.size[1]>l.height)
    throw Error("家具超出地块或楼层");
  if(loop&&p.asset.source!=="fixture"&&!inside(loop,at[0]/1000,at[1]/1000))
    throw Error("请把家具摆到室内");
  return furnish(plan,l,p.asset,at,p.yaw,p.id);
}
function snap([x,y]:Point,step:number):Point{
  return [Math.round(x/step)*step,Math.round(y/step)*step];
}
function project(e:PointerEvent<SVGSVGElement>):Point{
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
  return [p.x,p.y];
}
type Gesture={pointer:number;at:Point;x:number;y:number;held?:Placement;origin?:Point;dragged:boolean};
type Preview={a:Point;b:Point;label:string;bad:boolean;wall?:boolean;yaw?:number};

export function PlanSurface({children,plan,l,loop,mode,start,active,step,finish,choose}:{
  children:ReactNode;plan:Blueprint;l:Level;loop?:Point[];mode:Tool|"room"|"stairs";start?:Point;
  active?:Placement;step:number;
  finish:(at:Point,to:Point,dragged:boolean,p?:Placement)=>void;choose:(p:Placement)=>void;
}){
  const {width,depth}=plan.footprint;
  const gesture=useRef<Gesture|undefined>(undefined),frame=useRef(0),last=useRef("");
  const [hint,show]=useState<Preview>();
  function reset(){
    gesture.current=undefined;cancelAnimationFrame(frame.current);frame.current=0;last.current="";show(undefined);
  }
  useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
  function target(g:Gesture|undefined,pt:Point){
    const p=g?.held??active;
    const a=start??snap(g?.at??pt,500);
    let b=snap(pt,p?step:mode==="stairs"?100:500);
    if(g?.origin)b=snap([g.origin[0]+pt[0]-g.at[0],g.origin[1]+pt[1]-g.at[1]],step);
    if(!p&&mode==="wall"&&(start||g?.dragged)){
      if(Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1]))b[1]=a[1];else b[0]=a[0];
    }
    return {a,b,p};
  }
  function preview(g:Gesture|undefined,pt:Point){
    const {a,b,p}=target(g,pt);
    const key=b.join();
    if(last.current===key)return;
    last.current=key;
    if(p){
      const [w,d]=dimensions(p.asset,p.yaw);
      let error="";
      try{placement(plan,l,loop,p,b);}catch(e){error=(e as Error).message;}
      show({a:[b[0]-w/2,b[1]-d/2],b:[b[0]+w/2,b[1]+d/2],yaw:p.yaw,
        bad:!!error,label:error||w/1000+" × "+d/1000+" 米"});
    }else if((mode==="room"||mode==="wall")&&(start||g?.dragged)){
      const x=Math.abs(b[0]-a[0])/1000,z=Math.abs(b[1]-a[1])/1000;
      const wall=mode==="wall";
      show({a,b,wall,bad:b[0]<0||b[1]<0||b[0]>width||b[1]>depth||(wall?x+z===0:Math.min(x,z)<1),
        label:wall?x+z+" 米":x+" × "+z+" 米 · "+x*z+" ㎡"});
    }
  }
  const color=hint?.bad?"#ac331b":"#006c58";
  return <svg viewBox={`-200 -200 ${width+400} ${depth+400}`} aria-label="建造平面图"
    style={{userSelect:"none",WebkitUserSelect:"none",cursor:active?"move":mode==="adjust"?"pointer":"crosshair",minHeight:"min(42dvh,380px)"}}
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0||gesture.current)return;
      reset();
      const at=project(e);
      const g:Gesture={pointer:e.pointerId,at,x:e.clientX,y:e.clientY,dragged:false};
      if(!active&&mode==="adjust"){
        const item=pickItem(plan,l,at);
        if(item){
          g.held={asset:plan.assets.find(a=>a.id===item.asset)!,id:item.id,yaw:item.yaw};
          g.origin=item.at;
        }
      }
      gesture.current=g;e.currentTarget.setPointerCapture(e.pointerId);
      preview(g,at);
    }}
    onPointerMove={e=>{
      const g=gesture.current;
      if(!e.isPrimary||g&&g.pointer!==e.pointerId)return;
      if(g&&!g.dragged){
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<6)return;
        g.dragged=true;
      }
      if(!active&&!g?.held&&!start&&!(g&&(mode==="wall"||mode==="room")))return;
      const pt=project(e);
      cancelAnimationFrame(frame.current);
      frame.current=requestAnimationFrame(()=>preview(g,pt));
    }}
    onPointerLeave={()=>{if(!gesture.current)reset();}}
    onPointerCancel={e=>{if(e.pointerId===gesture.current?.pointer)reset();}}
    onLostPointerCapture={e=>{if(e.pointerId===gesture.current?.pointer)reset();}}
    onPointerUp={e=>{
      const g=gesture.current;
      if(!g||g.pointer!==e.pointerId)return;
      reset();
      const raw=project(e),{a,b,p}=target(g,raw);
      if(raw[0]<-200||raw[1]<-200||raw[0]>width+200||raw[1]>depth+200)return;
      if(g.held&&(!g.dragged||g.origin?.join()===b.join()))return choose(g.held);
      if(!p&&g.dragged&&mode!=="adjust"&&mode!=="wall"&&mode!=="room")return;
      finish(mode==="erase"?raw:a,b,g.dragged,p);
    }}>
    {children}
    {hint&&<g pointerEvents="none" data-preview={hint.bad?"blocked":"ready"}>
      {hint.wall?<line x1={hint.a[0]} y1={hint.a[1]} x2={hint.b[0]} y2={hint.b[1]} stroke={color} strokeWidth="110"/>:
        <rect x={Math.min(hint.a[0],hint.b[0])} y={Math.min(hint.a[1],hint.b[1])}
          width={Math.abs(hint.b[0]-hint.a[0])} height={Math.abs(hint.b[1]-hint.a[1])}
          stroke={color} strokeWidth="45" fill={color} fillOpacity=".28"/>}
      {hint.yaw!==undefined&&<path transform={`translate(${(hint.a[0]+hint.b[0])/2} ${(hint.a[1]+hint.b[1])/2}) rotate(${-hint.yaw})`}
        d="M0 -140V140L-90 50M0 140L90 50" fill="none" stroke={color} strokeWidth="55"/>}
      <text x={width/2} y={hint.b[1]<depth/3?depth-160:320} textAnchor="middle"
        fontSize={width/25} fontWeight="bold" fill={color} stroke="white" strokeWidth="75" paintOrder="stroke">{hint.label}</text>
    </g>}
  </svg>;
}
