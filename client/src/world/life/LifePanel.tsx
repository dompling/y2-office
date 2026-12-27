import {Renovate} from "../editor/RenovationPanel";
import {previewChange,inspect} from "../editor/placementPreview";
import type {Command} from "../domain/draft";
import type {Blueprint} from "../domain/blueprint";
import {Advisor} from "./Advisor";
import {observe} from "./observe";
import {sky} from "./environment";
import {Neighborhood} from "./Neighborhood";
import {ResidentCard} from "./ResidentCard";
import {useEffect,useRef,useState} from "react";
import type {Preview} from "../editor/room";
import {life,needs,type LifeSave} from "./simulation";

export function LifePanel({preview,close,localKey,base,editing,toggle,apply}:{
  base:{revision:number;blueprint:Blueprint};editing:boolean;toggle:(open:boolean)=>void;
  apply:(op:Command[]|"undo",next:Preview)=>void;localKey:string;preview:Preview;close:()=>void}){
  const {parcel}=preview;
  const history=useRef<Blueprint[]>([]);
  const key="y2.life.1:"+location.pathname+":"+localKey;
  const [sim]=useState(()=>{
    let saved:LifeSave|undefined;
    try{saved=JSON.parse(localStorage.getItem(key)??"null")??undefined;}catch{/* start fresh */}
    return life(preview,saved);
  });
  const [,render]=useState(0);
  const [speed,setSpeed]=useState(1),[floor,setFloor]=useState(0),[focus,setFocus]=useState(0);
  const [saveMessage,setSaveMessage]=useState("");
  const follow=useRef(true);
  const p=sim.people[focus]!;
  const [three,show]=useState(true),[zoom,magnify]=useState(1),[warning,warn]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  const [community,travel]=useState(false);
  const lens=useRef({community,floor,focus,zoom,angle:.34});
  function select(id:number){
    setFocus(id);follow.current=true;setFloor(sim.people[id]!.floor);
  }
  useEffect(()=>{Object.assign(lens.current,{floor,focus,zoom,community});},[floor,focus,zoom,community]);
  useEffect(()=>{
    if(editing||!three||!canvas.current)return;
    function fallback(){show(false);warn("三维显示不可用，已切回平面图");}
    try{return observe(canvas.current!,preview,sim,lens.current,select,fallback);}
    catch{fallback();}
  },[editing,three,preview,sim]);
  function save(){
    try{localStorage.setItem(key,JSON.stringify(sim.snapshot()));setSaveMessage("需求和时间已存本机");}
    catch{setSaveMessage("存储不可用，仅本次有效");}
  }
  useEffect(()=>{
    if(editing||!speed)return;
    let last=performance.now(),updated=last,frame=0;
    function advance(now:number){
      frame=requestAnimationFrame(advance);
      if(!document.hidden&&speed)sim.tick(Math.min(.4,(now-last)/1000)*speed);
      last=now;
      if(now-updated<100)return;
      updated=now;
      if(follow.current)setFloor(p.floor);
      render(n=>n+1);
    }
    frame=requestAnimationFrame(advance);
    return ()=>cancelAnimationFrame(frame);
  },[editing,sim,speed,p]);
  useEffect(()=>{
    const flush=()=>{try{localStorage.setItem(key,JSON.stringify(sim.snapshot()));}catch{/* explicit save reports errors */}};
    const timer=window.setInterval(flush,15000);
    window.addEventListener("pagehide",flush);
    return ()=>{window.clearInterval(timer);window.removeEventListener("pagehide",flush);flush();};
  },[sim,key]);
  const minute=Math.floor(sim.time()),clock=[Math.floor(minute/60)%24,minute%60].map(v=>String(v).padStart(2,"0")).join(":");
  const [petNote,note]=useState("");
  const env=sky(minute);
  const {x1:w,z1:d}=parcel.bounds;
  if(editing)return <Renovate base={base} inLife initial={floor} close={()=>toggle(false)}
    apply={op=>{
      const undo=op==="undo";
      const next=undo?inspect({revision:base.revision+1,blueprint:history.current.at(-1)!}):
        previewChange(base,op).preview;
      sim.relayout(next,()=>apply(op,next));
      if(undo)history.current.pop();
      else{
        history.current.push(base.blueprint);
        if(history.current.length>40)history.current.shift();
      }
    }}/>;
  return <>
    <style>{`
      .y2-workshop .life-strip{flex:none;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}
      .y2-workshop .life-strip button{flex:none;touch-action:pan-x pan-y;min-height:42px}
      .y2-workshop .life-status{padding:8px 12px;background:#e1e9df;border-left:4px solid #197061;border-radius:6px}
      .y2-workshop .life-needs button{touch-action:manipulation;min-height:42px}
      .y2-workshop .life-needs i{display:block;height:4px;border-radius:4px;margin-top:4px;background:#c8d4cd}
      .y2-workshop .life-needs b{display:block;height:100%;border-radius:inherit}
      .y2-workshop select{min-height:40px;padding:4px;border-radius:8px;background:white;color:#174842}
    `}</style>
    <header><strong style={{marginRight:"auto"}}>居民生活 · 第 {Math.floor(minute/1440)+1} 天 {clock}</strong>
      <button onClick={()=>{history.current=[];toggle(true);}}>暂停装修</button>
      <button onClick={()=>{save();sim.close();close();}}>返回建造</button></header>
    <nav className="life-strip" aria-label="时间与视角">{[0,1,4,12].map(s=><button key={s} aria-pressed={speed===s} onClick={()=>setSpeed(s)}>{s?s+"×":"暂停"}</button>)}
      {parcel.levels.map((l,i)=><button key={l.id} aria-pressed={floor===i} onClick={()=>{setFloor(i);follow.current=false;}}>{i+1}F</button>)}
      <button onClick={()=>{warn("");show(!three);}}>{three?"平面图":"三维观察"}</button>
      {three&&<button onClick={()=>travel(!community)}>{community?"观察住宅":"街区全景"}</button>}
      {three&&!community&&<button onClick={()=>{select(focus);magnify(zoom===1?2:1);}}>{zoom===1?"跟近":"全景"}</button>}
      <button onClick={save}>保存生活</button></nav>
    {three&&community&&<small>左侧住宅 · 右上研究所 · 右下商街。圆点代表外出居民，展开社区安排值班。</small>}
    {warning&&<small role="status">{warning}</small>}
    {three?<canvas ref={canvas} aria-label={community?"三维社区":"三维居民 · 拖动旋转，点击选人"} style={{minHeight:"min(40dvh,360px)"}}/>:<svg style={{background:sim.pet.simple?undefined:env.color}} viewBox={`0 0 ${w} ${d}`} aria-label="居民平面图">
      {!sim.pet.simple&&<>
        <circle cx={w-.72} cy=".7" r=".42" fill={env.night?"#eeeede":"#ffdb79"}/>
        {(env.weather==="雨"||env.weather==="雪")&&Array.from({length:64},(_,i)=>
          <line key={i} transform={`translate(${i*3.71%w} ${i*5.27%d})`} x2="-.05" y2={env.weather==="雨"?".28":".05"} stroke="white" strokeWidth=".07"/>)}
      </>}
      {preview.outlines?.[floor]&&<polygon points={preview.outlines[floor]!.map(a=>a.map(v=>v/1000).join()).join(" ")} fill="#f5ddba"/>}
      {parcel.solids.filter(b=>b.floor===floor&&b.bottom<floor*3+1.8).map((s,i)=>
        <rect key={i} x={s.x0} y={s.z0} width={s.x1-s.x0} height={s.z1-s.z0}
          fill={s.kind==="wall"?"#26463a":"#bd9267"}/>)}
      {preview.flight&&<line x1={preview.flight.low[0]} y1={preview.flight.low[1]} x2={preview.flight.high[0]} y2={preview.flight.high[1]} stroke="#779085" strokeWidth={.85}/>}
      {sim.people.filter(q=>q.floor===floor&&(!q.trip||q.trip.phase==="出门")).map(q=><g key={q.id} transform={`translate(${q.at.join(" ")})`}
        onClick={()=>{setFocus(q.id);follow.current=true;}}>
        <circle r=".31" fill={q.id===focus?"#c65630":"#186462"} stroke="#fff" strokeWidth=".04"/>
        <text y="-.44" textAnchor="middle" fontSize=".39" fill="#173834">{q.name}</text>
        <text y=".12" fontSize=".32" fill="white" textAnchor="middle">{q.id+1}</text>
      </g>)}
    </svg>}
    <nav className="life-strip" aria-label="选择居民">{sim.people.map(q=><button key={q.id} aria-pressed={q.id===focus} onClick={()=>{
      select(q.id);
    }}>{q.name}</button>)}</nav>
    <div className="life-status" aria-live="off">{p.name} · {p.status} · {p.waiting!==undefined?"正在让行 · ":""}{p.reason} · {p.floor+1}F</div>
    <nav className="life-needs">{needs.map(k=><button key={k} onClick={()=>{sim.direct(p.id,k);render(n=>n+1);}}>{k} {Math.round(p.levels[k])}
      <i aria-hidden="true"><b style={{width:p.levels[k]+"%",background:p.levels[k]<30?"#c35633":"#1c8071"}}/></i></button>)}
      <button onClick={()=>{sim.direct(p.id,"小睡");render(n=>n+1);}}>小睡</button>
      <button onClick={()=>{sim.direct(p.id,p.hold?"自主":"接管");render(n=>n+1);}}>{p.hold?"恢复自主":"接管"}</button></nav>
    <nav>
      <span>{env.season}季 · {env.night?"夜晚":"白天"} · {env.weather}</span>
      <button aria-pressed={!sim.pet.simple} onClick={()=>{sim.pet.simple=!sim.pet.simple;save();render(n=>n+1);}}>
        {sim.pet.simple?"开启环境效果":"关闭环境效果"}</button>
      <button onClick={()=>{note(sim.play(focus));save();render(n=>n+1);}}>陪小橘玩球</button>
      <small>亲密 {sim.pet.bond} · {petNote||"先接管居民，每游戏小时可玩一次"}</small>
    </nav>
    <small>本地模拟 · 点击需求安排活动。接管会停止自主行动。生活进度随本机世界独立保存，与真实员工和任务无关。{saveMessage}</small>
    <Advisor refresh={()=>render(n=>n+1)} key={"advice"+focus} sim={sim} id={focus}/>
    <Neighborhood key={"trip"+focus} sim={sim} id={focus} save={()=>{save();render(n=>n+1);}}/>
    <ResidentCard key={focus} sim={sim} id={focus} save={()=>{save();render(n=>n+1);}}/>
    <details><summary>生活记录 · {sim.log.length}</summary>{sim.log.map((s,i)=><div key={i}>{s}</div>)}</details>
  </>;
}
