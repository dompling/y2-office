import {align} from "./guides";
import {usePlanView} from "./usePlanView";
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
type Preview={a:Point;b:Point;label:string;bad:boolean;wall?:boolean;yaw?:number;guides?:[number?,number?]};

export function PlanSurface({group,tool,children,plan,l,loop,mode,start,active,step,finish,choose}:{
  group?:{action:string;hit:(a:Point,b:Point,dragged:boolean)=>void};
  tool:string;children:ReactNode;plan:Blueprint;l:Level;loop?:Point[];mode:Tool|"room"|"stairs"|"batch";start?:Point;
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
  const view=usePlanView(width+400,depth+400,reset,tool);
  const [assist,toggle]=useState(true);
  function target(g:Gesture|undefined,pt:Point){
    const p=g?.held??active;
    const a=start??snap(g?.at??pt,500);
    let b=snap(pt,p?step:mode==="stairs"?100:500);
    if(p){
      const center:Point=g?.origin?[g.origin[0]+pt[0]-g.at[0],g.origin[1]+pt[1]-g.at[1]]:pt;
      b=snap(center,step);
      if(assist){
        const {at,guides}=align(l,center,dimensions(p.asset,p.yaw),p.id);
        if(guides[0]!==undefined)b[0]=at[0];
        if(guides[1]!==undefined)b[1]=at[1];
        return {a,b,p,guides};
      }
    }
    if(!p&&mode==="wall"&&(start||g?.dragged)){
      if(Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1]))b[1]=a[1];else b[0]=a[0];
    }
    return {a,b,p,guides:undefined};
  }
  function preview(g:Gesture|undefined,pt:Point){
    if(group){
      if(group.action==="select"&&g?.dragged)show({a:g.at,b:pt,bad:false,label:"框选家具"});
      return;
    }
    const {a,b,p,guides}=target(g,pt);
    const key=b.join()+"/"+guides?.join();
    if(last.current===key)return;
    last.current=key;
    if(p){
      const [w,d]=dimensions(p.asset,p.yaw);
      let error="";
      try{placement(plan,l,loop,p,b);}catch(e){error=(e as Error).message;}
      show({guides,a:[b[0]-w/2,b[1]-d/2],b:[b[0]+w/2,b[1]+d/2],yaw:p.yaw,
        bad:!!error,label:error||w/1000+" × "+d/1000+" 米"});
    }else if((mode==="room"||mode==="wall")&&(start||g?.dragged)){
      const x=Math.abs(b[0]-a[0])/1000,z=Math.abs(b[1]-a[1])/1000;
      const wall=mode==="wall";
      show({a,b,wall,bad:b[0]<0||b[1]<0||b[0]>width||b[1]>depth||(wall?x+z===0:Math.min(x,z)<1),
        label:wall?x+z+" 米":x+" × "+z+" 米 · "+x*z+" ㎡"});
    }
  }
  const color=hint?.bad?"#ac331b":"#006c58";
  const {x:left,y:top,k}=view.view;
  return <><svg ref={view.el} viewBox={view.box} aria-label="建造平面图"
    style={{userSelect:"none",WebkitUserSelect:"none",cursor:view.pan?"grab":active?"move":mode==="adjust"?"pointer":"crosshair",minHeight:"min(42dvh,380px)"}}
    onPointerDown={e=>{
      if(view.down(e)||!e.isPrimary||e.button!==0||gesture.current)return;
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
      gesture.current=g;
      preview(g,at);
    }}
    onPointerMove={e=>{
      const g=gesture.current;
      if(view.move(e)||!e.isPrimary||g&&g.pointer!==e.pointerId)return;
      if(g&&!g.dragged){
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<6)return;
        g.dragged=true;
      }
      if(!group&&!active&&!g?.held&&!start&&!(g&&(mode==="wall"||mode==="room")))return;
      const pt=project(e);
      cancelAnimationFrame(frame.current);
      frame.current=requestAnimationFrame(()=>preview(g,pt));
    }}
    onPointerLeave={()=>{if(!gesture.current)reset();}}
    onPointerCancel={e=>{view.up(e.pointerId);if(e.pointerId===gesture.current?.pointer)reset();}}
    onLostPointerCapture={e=>{view.up(e.pointerId);if(e.pointerId===gesture.current?.pointer)reset();}}
    onPointerUp={e=>{
      const g=gesture.current;
      if(view.up(e.pointerId)||!g||g.pointer!==e.pointerId)return;
      reset();
      const raw=project(e),{a,b,p}=target(g,raw);
      if(raw[0]<-200||raw[1]<-200||raw[0]>width+200||raw[1]>depth+200)return;
      if(group)return group.hit(g.at,raw,g.dragged);
      if(g.held&&(!g.dragged||g.origin?.join()===b.join()))return choose(g.held);
      if(!p&&g.dragged&&mode!=="adjust"&&mode!=="wall"&&mode!=="room")return;
      finish(mode==="erase"?raw:a,b,g.dragged,p);
    }}>
    {children}
    {hint&&<g pointerEvents="none" data-preview={hint.bad?"blocked":"ready"}>
      {hint.guides?.map((v,i)=>i===0?<line key={i} x1={v} x2={v} y1={0} y2={depth} stroke={color} strokeDasharray="80 55" strokeWidth="24"/>:
        <line key={i} x1={0} x2={width} y1={v} y2={v} stroke={color} strokeDasharray="80 55" strokeWidth="24"/>)}
      {hint.wall?<line x1={hint.a[0]} y1={hint.a[1]} x2={hint.b[0]} y2={hint.b[1]} stroke={color} strokeWidth="110"/>:
        <rect x={Math.min(hint.a[0],hint.b[0])} y={Math.min(hint.a[1],hint.b[1])}
          width={Math.abs(hint.b[0]-hint.a[0])} height={Math.abs(hint.b[1]-hint.a[1])}
          stroke={color} strokeWidth="45" fill={color} fillOpacity=".28"/>}
      {hint.yaw!==undefined&&<path transform={`translate(${(hint.a[0]+hint.b[0])/2} ${(hint.a[1]+hint.b[1])/2}) rotate(${-hint.yaw})`}
        d="M0 -140V140L-90 50M0 140L90 50" fill="none" stroke={color} strokeWidth="55"/>}
      <text x={left+(width+400)/(2*k)} y={top+(hint.b[1]<top+depth/(3*k)?depth:540)/k} textAnchor="middle"
        fontSize={width/(25*k)} fontWeight="bold" fill={color} stroke="white" strokeWidth={75/k} paintOrder="stroke">{hint.label}</text>
    </g>}
  </svg>
    <nav className="build-tools" aria-label="画布视图">
      <button aria-label="缩小" disabled={view.percent<=100} onClick={()=>view.zoom(.8)}>−</button>
      <button aria-label="视图复位" title="恢复全图并退出平移" onClick={()=>{view.zoom(.1);view.setPan(false);}}>{view.percent}%</button>
      <button aria-label="放大" disabled={view.percent>=500} onClick={()=>view.zoom(1.25)}>＋</button>
      <button title="拖动画布，也可用双指平移和缩放" aria-pressed={view.pan} onClick={()=>{reset();view.setPan(!view.pan);}}>平移</button>
      {!group&&<button aria-pressed={assist} onClick={()=>{reset();toggle(!assist);}}>自动对齐</button>}
    </nav></>;
}
