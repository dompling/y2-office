import {useEffect,useMemo,useRef,useState} from "react";
import {uses,type Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {adjust,selectPart,assignUse,draw,outline,sample,segment,validateRoom,workshop,type Tool} from "./room";
import {mountWalk} from "./view";

const tools={wall:"画墙",door:"装门",window:"开窗",chair:"放椅",adjust:"调整",use:"用途",erase:"拆除"};
const instructions={
  wall:"依次点选墙角，沿横向或纵向闭合",
  door:"点击墙面开一米宽的门，建议对准起点",
  window:"点击墙面开窗，两边各需留出 0.9 米",
  chair:"圆点是起身位置，请留出通道",
  adjust:"拖动墙或门窗，点选后可调整尺寸",
  use:"选择用途，再点击房间内部",
  erase:"点击门窗或椅子拆除，拆墙会同时移除该墙门窗"
};
const message=(e:unknown)=>e instanceof Error?e.message:"无法更新草稿";
export function Workshop({onExit}:{onExit:()=>void}){
  const modal=useRef<HTMLDialogElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const [session]=useState(workshop);
  const [snapshot,setSnapshot]=useState(()=>session.read());
  const [tool,setTool]=useState<Tool>("wall");
  const [selected,setSelected]=useState("");
  const [use,setUse]=useState<typeof uses[number]>("客厅");
  const drag=useRef<{id:string;at:Point}|null>(null);
  const [start,setStart]=useState<Point>();
  const [yaw,setYaw]=useState(0),[error,setError]=useState("");
  const [action,setAction]=useState("靠近椅子正面");
  const [confirmExit,setConfirmExit]=useState(false);
  const [walking,setWalking]=useState(false);
  const keys=useRef(new Set<string>());
  const l=snapshot.blueprint.levels[0]!;
  const wall=l.walls.find(w=>w.id===selected),cut=l.openings.find(o=>o.id===selected);
  const size=wall?segment(l,wall).length:cut?.width;
  function resize(length:number,height?:number){
    try{edit(adjust(l,selected,{length,height}));}catch(e){setError(message(e));}
  }
  function locate(svg:SVGSVGElement,x:number,y:number):Point{
    const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM()!.inverse());
    return [Math.round(p.x/500)*500,Math.round(p.y/500)*500];
  }
  const room=useMemo(()=>{try{return outline(l);}catch{return null;}},[l]);
  useEffect(()=>{
    const d=modal.current!;
    d.showModal();
    const reset=()=>keys.current.clear();
    window.addEventListener("blur",reset);
    return ()=>{window.removeEventListener("blur",reset);d.close();};
  },[]);
  useEffect(()=>{
    if(!walking)return;
    canvas.current!.focus({preventScroll:true});
    let dispose:(()=>void)|undefined;
    try{
      const candidate=session.prepare()!;
      const {points}=validateRoom(l,candidate.preview);
      dispose=mountWalk(canvas.current!,candidate.preview,points,keys.current,setAction);
      if(!candidate.commit())throw Error("草稿已变更");
      return dispose;
    }catch(e){
      dispose?.();setError(message(e));setWalking(false);
    }
  },[walking,session,l]);
  function edit(op:Command[]|"undo"|"redo"){
    const next=session.edit(snapshot,op);
    setSnapshot(next);setError("");setStart(undefined);
    return next.blueprint.levels[0]!;
  }
  function tap(p:Point){
    try{
      if(tool==="adjust")return;
      if(tool==="use"){edit(assignUse(l,p,use));return;}
      if(tool==="wall"&&!start){setStart(p);setError("");return;}
      const next=edit(draw(l,tool,p,start,yaw));
      if(tool==="wall"){
        try{outline(next);setTool("door");}catch{setStart(p);}
      }
    }catch(e){setError(message(e));}
  }
  function exit(){
    if(walking){setWalking(false);return;}
    if(!l.walls.length&&!l.items.length)onExit();
    else setConfirmExit(!confirmExit);
  }
  return <dialog ref={modal} aria-label="自由建造" className="y2-workshop"
    onCancel={e=>{e.preventDefault();exit();}}
    onKeyDown={e=>{
      e.stopPropagation();
      const k=e.key.toLowerCase();
      if(walking&&["w","a","s","d","e"].includes(k)){e.preventDefault();if(!e.repeat)keys.current.add(k);}
    }} onKeyUp={e=>{e.stopPropagation();if(e.key.toLowerCase()!=="e")keys.current.delete(e.key.toLowerCase());}}>
    <style>{`
      .y2-workshop[open]{margin:auto;width:min(94vw,920px);height:94dvh;max-height:94dvh;
        background:#f7f6ef;color:#203937;border:0;border-radius:18px;display:flex;flex-direction:column;
        padding:12px;gap:9px;font:14px/1.45 system-ui;pointer-events:auto;overflow:auto}
      .y2-workshop::backdrop{background:#0c2529cc}
      .y2-workshop header,.y2-workshop nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .y2-workshop button{background:#e1e9df;color:#174842;padding:9px 12px;border-radius:11px;
        font-weight:650;touch-action:none;user-select:none}
      .y2-workshop button[aria-pressed=true],.y2-workshop .primary{background:#155e53;color:white}
      .y2-workshop button:disabled{opacity:.55}
      .y2-workshop svg,.y2-workshop canvas{min-height:150px;flex:1;width:100%;height:0;
        border-radius:12px;touch-action:none;background:#e6ede3}
    `}</style>
    {confirmExit?<header><strong>退出会清空本次草稿</strong>
      <button onClick={()=>setConfirmExit(false)}>继续建造</button>
      <button onClick={onExit}>清空并退出</button></header>:<>
    <header><strong style={{marginRight:"auto"}}>小院 · {walking?"漫游":"自由建造"}</strong>
      {!walking&&<button className="primary" onClick={()=>{setError("");setWalking(true);}}>进屋体验</button>}
      <button onClick={exit}>{walking?"返回编辑":"退出"}</button></header>
    {walking?<><canvas tabIndex={-1} ref={canvas} aria-label="第一人称漫游"/>
      <nav>{([["a","左转"],["w","前进"],["s","后退"],["d","右转"]] as const).map(([key,title])=>
        <button key={key} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);keys.current.add(key);}}
          onPointerUp={()=>keys.current.delete(key)} onPointerCancel={()=>keys.current.delete(key)}
          onLostPointerCapture={()=>keys.current.delete(key)}>{title}</button>)}
        <button className="primary" disabled={action==="靠近椅子正面"} onClick={()=>keys.current.add("e")}>{action}</button>
      </nav><small>拖动画面环顾 · 按住屏幕按钮或 WASD 移动 · E 坐下或起身</small>
    </>:<>
      <nav>{(Object.keys(tools) as Tool[]).map(k=><button key={k} aria-pressed={tool===k}
        onClick={()=>{setTool(k);setSelected("");setStart(undefined);setError("");}}>{tools[k]}</button>)}
        {tool==="chair"&&<button onClick={()=>setYaw((yaw+90)%360)}>朝向 {["↓","→","↑","←"][yaw/90]} ↻</button>}
        <button onClick={()=>edit("undo")}>撤销</button><button onClick={()=>edit("redo")}>重做</button>
        {!l.walls.length&&!l.items.length&&<button onClick={()=>{edit(sample());setTool("erase");}}>示例书房</button>}
      </nav>
      {tool==="use"&&<nav>{uses.map(u=><button key={u} aria-pressed={u===use} onClick={()=>setUse(u)}>{u}</button>)}</nav>}
      {tool==="adjust"&&size!==undefined&&<nav>
        <button onClick={()=>resize(size-(wall?500:100))}>缩短</button>
        <strong>{wall?"墙长":"宽"} {size/1000} m</strong>
        <button onClick={()=>resize(size+(wall?500:100))}>加长</button>
        {cut&&<><button onClick={()=>resize(size,cut.height-100)}>降低</button>
          <span>高 {cut.height/1000} m</span><button onClick={()=>resize(size,cut.height+100)}>加高</button></>}
      </nav>}
      <div>{error?<span role="alert" style={{color:"#a73924"}}>{error}</span>:instructions[tool]}</div>
      <svg viewBox="-200 -200 8400 7400" aria-label="建造平面图" style={{cursor:"crosshair"}}
        onPointerDown={e=>{
          if(tool!=="adjust"||!e.isPrimary)return;
          const at=locate(e.currentTarget,e.clientX,e.clientY);
          try{
            const id=selectPart(l,at);
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current={id,at};setError("");
          }catch(e){setSelected("");setError(message(e));}
        }}
        onPointerCancel={()=>{drag.current=null;}}
        onPointerUp={e=>{
          if(!drag.current||!e.isPrimary)return;
          const {id,at}=drag.current;drag.current=null;
          const to=locate(e.currentTarget,e.clientX,e.clientY);
          setSelected(id);
          if(to.join()===at.join())return;
          try{edit(adjust(l,id,{to}));}catch(e){setError(message(e));}
        }}
        onClick={e=>{
          const m=e.currentTarget.getScreenCTM();
          if(!m)return;
          const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
          if(x>=0&&x<=8000&&y>=0&&y<=7000)tap([Math.round(x/500)*500,Math.round(y/500)*500]);
        }}>
        <defs><pattern id="plot-grid" width="500" height="500" patternUnits="userSpaceOnUse">
          <path d="M500 0H0V500" stroke="#92ad9d" strokeWidth="14" fill="none"/></pattern></defs>
        {room?.rooms.map((r,i)=><g key={i}>
          <polygon points={r.points.map(p=>p.join()).join(" ")} fill={["#f3d7ac","#c5e0d5","#e6d6ec","#f3cebc"][i%4]}/>
        </g>)}
        <rect width="8000" height="7000" fill="url(#plot-grid)" stroke="#92ad9d" strokeWidth="14"/>
        {l.walls.map(w=>{
          const {a,b,at,length}=segment(l,w),[x,z]=at(length/2);
          return <g key={w.id}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={selected===w.id?"#c63d76":"#233c3c"} strokeWidth={w.thickness} strokeLinecap="square"/>
            <text x={x+110} y={z-140} fontSize="220" fill="#334d48">{length/1000}m</text></g>;
        })}
        {l.openings.map(o=>{
          const {at}=segment(l,l.walls.find(w=>w.id===o.wall)!);
          const a=at(o.offset-o.width/2),b=at(o.offset+o.width/2);
          return <line key={o.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={selected===o.id?"#c63d76":o.type==="door"?"#e37839":"#328fbd"} strokeWidth="170"/>;
        })}
        {room?.rooms.map((r,i)=><text key={i} x={r.anchor[0]-80} y={r.anchor[1]+120} fontSize="205" fill="#183e39">
          {r.use||"房间 "+(i+1)} · {r.area}㎡</text>)}
        {l.items.map(i=><g key={i.id} transform={`translate(${i.at.join(" ")}) rotate(${-i.yaw})`}>
          <rect x="-250" y="-250" width="500" height="500" rx="70" fill="#197a73"/>
          <path d="M-200 -180H200" stroke="#e8fffa" strokeWidth="55"/><circle cy="800" r="90" fill="#197a73"/>
        </g>)}
        <text x="4000" y="6000" textAnchor="middle" fontSize="280" fill="#155e53">▲ 起点</text>
        {start&&<circle cx={start[0]} cy={start[1]} r="140" fill="#dc622f"/>}
      </svg>
      <small>{room?room.rooms.length+" 间 · "+room.area+" m²（墙中线）":"8 × 7 米"} · 每格 0.5 米 · 橙门蓝窗 · 草稿仅本次有效</small>
    </>}
    </>}
  </dialog>;
}
