import {Renovate} from "./RenovationPanel";
import {ProposalPanel} from "./ProposalPanel";
import {LifePanel} from "../life/LifePanel";
import {grovePlan} from "./studio";
import type {WorldApi} from "./Sync";
import type {Asset} from "../domain/assets";
import {Library} from "../furniture/Library";
import {assetName,dimensions,furnish,pickItem} from "../furniture/catalog";
import {useEffect,useMemo,useRef,useState} from "react";
import {uses,type Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {adjust,selectPart,assignUse,draw,outline,sample,segment,workshop,type Tool} from "./room";
import {copyStorey,prepareBuilding} from "./storeys";
import {ArchivePanel} from "./ArchivePanel";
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
export function Workshop({onExit,api}:{onExit:()=>void;api?:WorldApi}){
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
  const [living,setLiving]=useState<ReturnType<typeof prepareBuilding>>();
  function enterLife(){
    try{
      const prepared=session.prepare()!;
      const building=prepareBuilding(snapshot.blueprint,prepared.preview);
      if(!prepared.commit())throw Error("草稿已变更");
      setError("");setLiving(building);
    }catch(e){setError(message(e));}
  }
  const [renovating,renovate]=useState(false);
  const [proposing,setProposing]=useState(false);
  const [library,setLibrary]=useState(false);
  const [piece,setPiece]=useState<Asset>();
  const [moving,setMoving]=useState("");
  function clearPiece(){setPiece(undefined);setMoving("");}
  const [archive,setArchive]=useState(false);
  const [confirmExit,setConfirmExit]=useState(false);
  const [walking,setWalking]=useState(false);
  const keys=useRef(new Set<string>());
  const [index,setIndex]=useState(0),[stairMode,setStairMode]=useState(false);
  const [axis,setAxis]=useState<"x"|"z">("x");
  const plan=snapshot.blueprint,upper=plan.levels[1],stair=plan.stair;
  const floor=upper?index:0,l=plan.levels[floor]!;
  function switchLevel(n:number){
    clearPiece();setIndex(n);setStart(undefined);setSelected("");setTool("wall");setStairMode(false);
    setError("");drag.current=null;
  }
  function addFloor(){
    try{edit(copyStorey(l));switchLevel(1);setStairMode(true);}catch(e){setError(message(e));}
  }
  function placeStair(at:Point){
    try{
      edit([{type:"stair",level:"L0",stair:{at,axis}}]);
      setStairMode(false);
    }catch(e){setError(message(e));}
  }
  const {width,depth}=plan.footprint;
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
      const building=prepareBuilding(plan,candidate.preview);
      dispose=mountWalk(canvas.current!,building,building.outlines![0]!,keys.current,setAction);
      if(!candidate.commit())throw Error("草稿已变更");
      return dispose;
    }catch(e){
      dispose?.();setError(message(e));setWalking(false);
    }
  },[walking,session,plan]);
  function edit(op:Command[]|"undo"|"redo"){
    const next=session.edit(snapshot,op);
    setSnapshot(next);setError("");setStart(undefined);
    if(!next.blueprint.levels[1]&&index)switchLevel(0);
    return next.blueprint.levels[floor]??next.blueprint.levels[0]!;
  }
  function tap(p:Point){
    try{
      if(piece){
        edit(furnish(plan,l,piece,p,yaw,moving));
        clearPiece();setTool("adjust");return;
      }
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
    if(renovating){renovate(false);return;}
    if(living){setLiving(undefined);return;}
    if(proposing){setProposing(false);return;}
    if(library){setLibrary(false);return;}
    if(archive){setArchive(false);return;}
    if(walking){setWalking(false);return;}
    if(!upper&&!l.walls.length&&!l.items.length)onExit();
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
    {renovating&&!living?<Renovate base={snapshot} initial={floor} apply={edit} close={()=>renovate(false)}/>:proposing?<ProposalPanel base={snapshot} close={()=>setProposing(false)} apply={proposal=>{
      const next=session.edit(proposal,proposal.commands);
      setSnapshot(next);switchLevel(proposal.floor);setProposing(false);
    }}/>:living?<LifePanel base={snapshot} editing={renovating} toggle={renovate}
      apply={(op,next)=>{edit(op);setLiving(next);}} localKey={session.localKey()} preview={living} close={()=>setLiving(undefined)}/>:library?<Library assets={plan.assets} close={()=>setLibrary(false)} choose={a=>{
      setPiece(a);setMoving("");setLibrary(false);setStart(undefined);setSelected("");setError("");setStairMode(false);
    }}/>:archive?<ArchivePanel localKey={session.localKey()} api={api} plan={plan} close={()=>setArchive(false)}
      restore={(blueprint,localKey)=>{edit([{type:"restore",level:"L0",blueprint,localKey}]);switchLevel(0);setArchive(false);}}/>:
      confirmExit?<header><strong>退出会丢弃未保存的更改，保留本机版本</strong>
      <button onClick={()=>setConfirmExit(false)}>继续建造</button>
      <button onClick={onExit}>清空并退出</button></header>:<>
    <header><strong style={{marginRight:"auto"}}>{plan.name} · {walking?"漫游":"自由建造"}</strong>
      {!walking&&<button onClick={enterLife}>居民生活</button>}
      {!walking&&<button className="primary" onClick={()=>{setError("");setWalking(true);}}>进屋体验</button>}
      <button onClick={exit}>{walking?"返回编辑":"退出"}</button></header>
    {walking?<><canvas tabIndex={-1} ref={canvas} aria-label="第一人称漫游"/>
      <nav>{([["a","左转"],["w","前进"],["s","后退"],["d","右转"]] as const).map(([key,title])=>
        <button key={key} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);keys.current.add(key);}}
          onPointerUp={()=>keys.current.delete(key)} onPointerCancel={()=>keys.current.delete(key)}
          onLostPointerCapture={()=>keys.current.delete(key)}>{title}</button>)}
        <button className="primary" disabled={action==="靠近椅子正面"||action==="楼梯通行中"} onClick={()=>keys.current.add("e")}>{action}</button>
      </nav><small>点椅子自动入座 · 拖动画面环顾 · 按住屏幕按钮或 WASD 移动 · E 交互 · 靠近梯口上下楼</small>
    </>:<>
      <nav>
        <button disabled={!room} onClick={()=>{clearPiece();renovate(true);}}>三维装修</button>
        <button disabled={!room} onClick={()=>setProposing(true)}>摆放提案</button>
        <button onClick={()=>setLibrary(true)}>免费家具</button>
        <button onClick={()=>setArchive(true)}>本机蓝图</button>
        <button aria-pressed={floor===0} onClick={()=>switchLevel(0)}>一层</button>
        {upper?<><button aria-pressed={floor===1} onClick={()=>switchLevel(1)}>二层</button>
          <button aria-pressed={stairMode} onClick={()=>{clearPiece();setStairMode(!stairMode);setStart(undefined);setSelected("");setError("");}}>楼梯</button>
          {stairMode&&<><button onClick={()=>setAxis(axis==="x"?"z":"x")}>{axis==="x"?"楼梯朝右":"楼梯朝上"} ↻</button>
            {stair&&<button onClick={()=>edit([{type:"stair",level:"L0",stair:null}])}>拆除楼梯</button>}</>}
          {floor===1&&<button onClick={()=>{edit([{type:"upper",level:"L0",floor:null}]);switchLevel(0);}}>移除二层和楼梯</button>}
        </>:<button disabled={!room} onClick={addFloor}>复制到二层</button>}
      </nav>
      <nav>{(Object.keys(tools) as Tool[]).map(k=><button key={k} aria-pressed={!stairMode&&tool===k}
        onClick={()=>{clearPiece();setStairMode(false);setTool(k);setSelected("");setStart(undefined);setError("");}}>{tools[k]}</button>)}
        {(piece||tool==="chair")&&<button onClick={()=>setYaw((yaw+90)%360)}>朝向 {["↓","→","↑","←"][yaw/90]} ↻</button>}
        <button onClick={()=>{clearPiece();edit("undo");}}>撤销</button><button onClick={()=>{clearPiece();edit("redo");}}>重做</button>
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{
          edit([{type:"restore",level:"L0",blueprint:grovePlan()}]);switchLevel(0);setTool("adjust");
        }}>森间模板</button>}
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{edit(sample());setTool("erase");}}>示例书房</button>}
      </nav>
      {tool==="use"&&<nav>{uses.map(u=><button key={u} aria-pressed={u===use} onClick={()=>setUse(u)}>{u}</button>)}</nav>}
      {tool==="adjust"&&size!==undefined&&<nav>
        <button onClick={()=>resize(size-(wall?500:100))}>缩短</button>
        <strong>{wall?"墙长":"宽"} {size/1000} m</strong>
        <button onClick={()=>resize(size+(wall?500:100))}>加长</button>
        {cut&&<><button onClick={()=>resize(size,cut.height-100)}>降低</button>
          <span>高 {cut.height/1000} m</span><button onClick={()=>resize(size,cut.height+100)}>加高</button></>}
      </nav>}
      <div>{error?<span role="alert" style={{color:"#a73924"}}>{error}</span>:piece?(moving?"移动":"摆放")+assetName(piece)+" · 点选位置，调整工具可选中重放":stairMode?"点击楼梯中心，两层均需预留 5 × 1.1 米，箭头指向上层":instructions[tool]}</div>
      <svg viewBox={`-200 -200 ${width+400} ${depth+400}`} aria-label="建造平面图" style={{cursor:"crosshair"}}
        onPointerDown={e=>{
          if(piece||stairMode||tool!=="adjust"||!e.isPrimary)return;
          const at=locate(e.currentTarget,e.clientX,e.clientY);
          try{
            const item=pickItem(plan,l,at);
            if(item&&item.asset!=="demo-chair"){
              setSelected("");setMoving(item.id);setYaw(item.yaw);setError("");return;
            }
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
          if(moving&&!piece){
            const item=l.items.find(i=>i.id===moving);
            if(item)setPiece(plan.assets.find(a=>a.id===item.asset));
            return;
          }
          if(!piece&&!stairMode&&tool==="erase"){
            const item=pickItem(plan,l,[x,y]);
            if(item){edit([{type:"remove",id:item.id,level:l.id}]);return;}
          }
          if(stairMode)return placeStair([Math.round(x/100)*100,Math.round(y/100)*100]);
          if(x>=-200&&x<=width+200&&y>=-200&&y<=depth+200)tap([Math.round(x/500)*500,Math.round(y/500)*500]);
        }}>
        <defs><pattern id="plot-grid" width="500" height="500" patternUnits="userSpaceOnUse">
          <path d="M500 0H0V500" stroke="#92ad9d" strokeWidth="14" fill="none"/></pattern></defs>
        {room?.rooms.map((r,i)=><g key={i}>
          <polygon points={r.points.map(p=>p.join()).join(" ")} fill={["#f3d7ac","#c5e0d5","#e6d6ec","#f3cebc"][i%4]}/>
        </g>)}
        <rect width={width} height={depth} fill="url(#plot-grid)" stroke="#92ad9d" strokeWidth="14"/>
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
        {l.items.filter(i=>i.asset!=="demo-chair").map(i=>{
          const asset=plan.assets.find(a=>a.id===i.asset)!;
          const [w,d]=dimensions(asset,i.yaw);
          return <g key={i.id} transform={`translate(${i.at.join(" ")})`}>
            <rect x={-w/2} y={-d/2} width={w} height={d} rx="40" fill={moving===i.id?"#ad5c7c":"#926442"}/>
            <text textAnchor="middle" y="60" fontSize="170" fill="#fff">{assetName(asset)}</text>
          </g>;
        })}
        {l.items.filter(i=>i.asset==="demo-chair").map(i=><g key={i.id} transform={`translate(${i.at.join(" ")}) rotate(${-i.yaw})`}>
          <rect x="-250" y="-250" width="500" height="500" rx="70" fill="#197a73"/>
          <path d="M-200 -180H200" stroke="#e8fffa" strokeWidth="55"/><circle cy="800" r="90" fill="#197a73"/>
        </g>)}
        {stair&&<g transform={`translate(${stair.at.join(" ")}) rotate(${stair.axis==="x"?0:-90})`}>
          <rect x="-2500" y="-550" width="5000" height="1100" fill="#41796e" opacity=".25"/>
          <rect x="-1800" y="-500" width="3600" height="1000" fill="#fff4d3"/>
          {Array.from({length:19},(_,i)=><path key={i} d={`M${i*200-1800} -500v1000`} stroke="#956c42" strokeWidth="23"/>)}
          <path d="M-2100 0H2100l-360 -290M2100 0l-360 290" stroke="#0d5b54" fill="none" strokeWidth="85"/>
        </g>}
        {floor===0&&<text x={plan.spawn.at[0]} y={plan.spawn.at[1]} textAnchor="middle" fontSize="280" fill="#155e53">▲ 起点</text>}
        {start&&<circle cx={start[0]} cy={start[1]} r="140" fill="#dc622f"/>}
      </svg>
      <small>{room?room.rooms.length+" 间 · "+room.area+" m²（墙中线）":width/1000+" × "+depth/1000+" 米"} · 每格 0.5 米 · 橙门蓝窗 · 请手动保存到本机</small>
    </>}
    </>}
  </dialog>;
}
