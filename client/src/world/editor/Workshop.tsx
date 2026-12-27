import {useGroup} from "./useGroup";
import {PlanSurface,placement,type Placement} from "./PlanSurface";
import {Renovate} from "./RenovationPanel";
import {ProposalPanel} from "./ProposalPanel";
import {LifePanel} from "../life/LifePanel";
import {grovePlan} from "./studio";
import type {WorldApi} from "./Sync";
import type {Asset} from "../domain/assets";
import {PolyApiContext} from "../furniture/PolyStore";
import {Library} from "../furniture/Library";
import {assetName,dimensions,pickItem} from "../furniture/catalog";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {uses,type Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {rectangle,adjust,selectPart,assignUse,draw,outline,sample,segment,workshop,type Tool} from "./room";
import {copyStorey,prepareBuilding} from "./storeys";
import {ArchivePanel} from "./ArchivePanel";
import {mountWalk} from "./view";

const tools={wall:"画墙",door:"装门",window:"开窗",chair:"放椅",adjust:"调整",use:"用途",erase:"拆除"};
const instructions={
  wall:"点选墙角或拖动画墙，自动对齐横纵方向",
  door:"点击墙面开一米宽的门，建议对准起点",
  window:"点击墙面开窗，两边各需留出 0.9 米",
  chair:"圆点是起身位置，请留出通道",
  adjust:"拖动家具、墙或门窗，轻点可调整",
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
  const [box,quick]=useState(false),[step,snap]=useState(250),[repeat,stamp]=useState(false);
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
  const [copyTint,copyColor]=useState<string>();
  const [moving,setMoving]=useState("");
  function clearPiece(){copyColor(undefined);setPiece(undefined);setMoving("");stamp(false);}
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
    setError("");quick(false);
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
  const group=useGroup(plan,l,room,snapshot.revision,edit);
  const mode=group.open?"batch":stairMode?"stairs":box?"room":tool;
  const active=piece?{asset:piece,id:moving,yaw}:undefined;
  function choose(p:Placement){
    setSelected("");setMoving(p.id);setPiece(p.asset);setYaw(p.yaw);setError("");stamp(false);
  }
  function cancel(){
    clearPiece();setSelected("");setStart(undefined);setError("");quick(false);setStairMode(false);setTool("adjust");
  }
  function history(op:"undo"|"redo"){
    group.reset();cancel();edit(op);
  }
  function finish(at:Point,to:Point,dragged:boolean,p?:Placement){
    try{
      if(p){
        const old=l.items.find(i=>i.id===p.id);
        if(old?.at.join()!==to.join()||old.yaw!==p.yaw){
          const changes=placement(plan,l,room?.points,p,to);
          for(const c of changes)if(c.type==="place"&&copyTint)c.item.tint=copyTint;
          edit(changes);
        }
        if(!repeat||p.id)cancel();
        return;
      }
      if(stairMode)return placeStair(to);
      if(box){
        if(!start&&!dragged){setStart(at);setError("");return;}
        edit(rectangle(l,at,to));quick(false);setTool("door");return;
      }
      if(tool==="adjust"){
        const id=selectPart(l,at);
        setSelected(id);setError("");
        if(dragged&&to.join()!==at.join())edit(adjust(l,id,{to}));
        return;
      }
      if(tool==="erase"){
        const item=pickItem(plan,l,at);
        if(item){edit([{type:"remove",id:item.id,level:l.id}]);return;}
      }
      if(tool==="use"){edit(assignUse(l,to,use));return;}
      if(tool==="wall"&&!start&&!dragged){setStart(at);setError("");return;}
      const next=edit(draw(l,tool,to,at,yaw));
      if(tool==="wall"){
        try{outline(next);setTool("door");}catch{setStart(to);}
      }
    }catch(e){
      if(p&&!piece)choose(p);
      if(tool==="adjust"&&!p)setSelected("");
      setError(message(e));
    }
  }
  // Removing a contextual button can leave the modal without a keyboard target.
  useLayoutEffect(()=>{
    if(modal.current?.open&&document.activeElement===document.body)modal.current.focus({preventScroll:true});
  });
  function exit(){
    if(renovating){renovate(false);return;}
    if(living){setLiving(undefined);return;}
    if(proposing){setProposing(false);return;}
    if(library){setLibrary(false);return;}
    if(archive){setArchive(false);return;}
    if(walking){setWalking(false);return;}
    if(group.open){group.back();return;}
    if(piece||start||box||stairMode||selected){cancel();return;}
    if(!upper&&!l.walls.length&&!l.items.length)onExit();
    else setConfirmExit(!confirmExit);
  }
  return <PolyApiContext.Provider value={api}><dialog ref={modal} aria-label="自由建造" className="y2-workshop"
    onCancel={e=>{e.preventDefault();exit();}}
    onKeyDown={e=>{
      e.stopPropagation();
      const k=e.key.toLowerCase();
      if(!walking&&!archive&&!library&&!living&&!renovating&&!proposing&&!confirmExit&&
        !(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement)){
        if(group.open&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&group.nudge(e.key)){e.preventDefault();return;}
        if((e.metaKey||e.ctrlKey)&&(k==="z"||k==="y")){
          e.preventDefault();history(k==="y"||e.shiftKey?"redo":"undo");
        }else if(k==="r"&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.repeat&&(piece||tool==="chair"))setYaw((yaw+90)%360);
      }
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
      .y2-workshop .build-tools{flex:none;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}
      .y2-workshop .build-tools button{flex:none;touch-action:pan-x pan-y;min-height:42px}
      @media(max-width:600px){
        .y2-workshop .build-tools{flex-wrap:wrap;gap:4px}
        .y2-workshop .build-tools button{flex:1 0 auto;padding:7px 9px;min-height:40px}
      }
      .y2-workshop button:disabled{opacity:.55}
      .y2-workshop svg,.y2-workshop canvas{min-height:150px;flex:1;width:100%;height:0;
        border-radius:12px;touch-action:none;background:#e6ede3}
    `}</style>
    {renovating&&!living?<Renovate base={snapshot} initial={floor} apply={edit} close={()=>renovate(false)}/>:proposing?<ProposalPanel base={snapshot} close={()=>setProposing(false)} apply={proposal=>{
      const next=session.edit(proposal,proposal.commands);
      setSnapshot(next);switchLevel(proposal.floor);setProposing(false);
    }}/>:living?<LifePanel base={snapshot} editing={renovating} toggle={renovate}
      apply={(op,next)=>{edit(op);setLiving(next);}} localKey={session.localKey()} preview={living} close={()=>setLiving(undefined)}/>:library?<Library assets={plan.assets} close={()=>setLibrary(false)} choose={a=>{
      quick(false);stamp(false);copyColor(undefined);setTool("adjust");setYaw(0);setPiece(a);setMoving("");setLibrary(false);setStart(undefined);setSelected("");setError("");setStairMode(false);
    }}/>:archive?<ArchivePanel localKey={session.localKey()} api={api} plan={plan} close={()=>setArchive(false)}
      restore={(blueprint,localKey)=>{edit([{type:"restore",level:"L0",blueprint,localKey}]);switchLevel(0);setArchive(false);}}/>:
      confirmExit?<header><strong>退出会丢弃未保存的更改，保留本机版本</strong>
      <button onClick={()=>setConfirmExit(false)}>继续建造</button>
      <button onClick={onExit}>清空并退出</button></header>:<>
    <header><strong style={{marginRight:"auto"}}>{plan.name} · {walking?"漫游":"自由建造"}</strong>
      {group.open&&<><button onClick={()=>history("undo")}>撤销</button><button onClick={()=>history("redo")}>重做</button></>}
      {!walking&&!group.open&&<button onClick={enterLife}>居民生活</button>}
      {!walking&&!group.open&&<button className="primary" onClick={()=>{setError("");setWalking(true);}}>进屋体验</button>}
      <button onClick={exit}>{walking?"返回编辑":group.open?"返回":"退出"}</button></header>
    {walking?<><canvas tabIndex={-1} ref={canvas} aria-label="第一人称漫游"/>
      <nav>{([["a","左转"],["w","前进"],["s","后退"],["d","右转"]] as const).map(([key,title])=>
        <button key={key} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);keys.current.add(key);}}
          onPointerUp={()=>keys.current.delete(key)} onPointerCancel={()=>keys.current.delete(key)}
          onLostPointerCapture={()=>keys.current.delete(key)}>{title}</button>)}
        <button className="primary" disabled={action==="靠近椅子正面"||action==="楼梯通行中"} onClick={()=>keys.current.add("e")}>{action}</button>
      </nav><small>点椅子自动入座 · 拖动画面环顾 · 按住屏幕按钮或 WASD 移动 · E 交互 · 靠近梯口上下楼</small>
    </>:<>
      {group.open?group.controls:<>
      <nav>
        <button disabled={!room} onClick={()=>{clearPiece();renovate(true);}}>三维装修</button>
        <button disabled={!room} onClick={()=>setProposing(true)}>摆放提案</button>
        <button onClick={()=>setLibrary(true)}>免费家具</button>
        <button disabled={!l.items.length} onClick={()=>{cancel();group.reset(true);}}>多选家具</button>
        <button onClick={()=>setArchive(true)}>本机蓝图</button>
        <button aria-pressed={floor===0} onClick={()=>switchLevel(0)}>一层</button>
        {upper?<><button aria-pressed={floor===1} onClick={()=>switchLevel(1)}>二层</button>
          <button aria-pressed={stairMode} onClick={()=>{clearPiece();setStairMode(!stairMode);setStart(undefined);setSelected("");setError("");}}>楼梯</button>
          {stairMode&&<><button onClick={()=>setAxis(axis==="x"?"z":"x")}>{axis==="x"?"楼梯朝右":"楼梯朝上"} ↻</button>
            {stair&&<button onClick={()=>edit([{type:"stair",level:"L0",stair:null}])}>拆除楼梯</button>}</>}
          {floor===1&&<button onClick={()=>{edit([{type:"upper",level:"L0",floor:null}]);switchLevel(0);}}>移除二层和楼梯</button>}
        </>:<button disabled={!room} onClick={addFloor}>复制到二层</button>}
      </nav>
      <nav className="build-tools">
        {!l.walls.length&&<button aria-pressed={box} onClick={()=>{cancel();quick(true);}}>矩形房间</button>}
        {(Object.keys(tools) as Tool[]).map(k=><button key={k} aria-pressed={!piece&&mode===k}
        onClick={()=>{clearPiece();quick(false);setStairMode(false);setTool(k);setSelected("");setStart(undefined);setError("");}}>{tools[k]}</button>)}

        <button onClick={()=>history("undo")}>撤销</button><button onClick={()=>history("redo")}>重做</button>
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{
          edit([{type:"restore",level:"L0",blueprint:grovePlan()}]);switchLevel(0);setTool("adjust");
        }}>森间模板</button>}
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{edit(sample());switchLevel(0);setTool("erase");}}>示例书房</button>}
      </nav>
      {(piece||mode==="chair"||start||box)&&<nav className="build-tools">
        <button onClick={cancel}>取消操作</button>
        {(piece||mode==="chair")&&<button title="快捷键 R" onClick={()=>setYaw((yaw+90)%360)}>朝向 {["↓","→","↑","←"][yaw/90]} ↻</button>}
        {piece&&<button onClick={()=>snap(step===250?500:250)}>吸附 {step/10} 厘米</button>}
        {piece&&moving&&<>
          <button onClick={()=>{const item=l.items.find(i=>i.id===moving)!;finish(item.at,item.at,false,{asset:piece,id:moving,yaw:item.yaw===yaw?(yaw+90)%360:yaw});}}>{l.items.find(i=>i.id===moving)?.yaw===yaw?"原地转 90°":"原地应用方向"}</button>
          {piece.id!=="demo-chair"&&<button onClick={()=>{copyColor(l.items.find(i=>i.id===moving)?.tint);setMoving("");setError("");}}>复制家具</button>}
        </>}
        {piece&&!moving&&<button aria-pressed={repeat} onClick={()=>stamp(!repeat)}>连续摆放</button>}
      </nav>}
      {mode==="use"&&<nav>{uses.map(u=><button key={u} aria-pressed={u===use} onClick={()=>setUse(u)}>{u}</button>)}</nav>}
      {tool==="adjust"&&size!==undefined&&<nav>
        <button onClick={()=>resize(size-(wall?500:100))}>缩短</button>
        <strong>{wall?"墙长":"宽"} {size/1000} m</strong>
        <button onClick={()=>resize(size+(wall?500:100))}>加长</button>
        {cut&&<><button onClick={()=>resize(size,cut.height-100)}>降低</button>
          <span>高 {cut.height/1000} m</span><button onClick={()=>resize(size,cut.height+100)}>加高</button></>}
      </nav>}
      <div role="status">{error?<span role="alert" style={{color:"#a73924"}}>{error}</span>:piece?(moving?"移动":"摆放")+assetName(piece)+" · 点选空位或拖到目标，红框不能放":box?"拖出房间或点选两个对角，松手后自动切换装门":stairMode?"点击楼梯中心，两层均需预留 5 × 1.1 米，箭头指向上层":instructions[tool]}</div>
      </>}
      <PlanSurface group={group.open?group:undefined} key={width+"/"+depth} tool={[snapshot.revision,floor,mode,group.action,start?.join(),piece?.id,moving,yaw,step].join("/")}
        plan={plan} l={l} loop={room?.points} mode={mode} start={start} active={active}
        step={step} finish={finish} choose={choose}>
        <defs><pattern id="plot-grid" width="500" height="500" patternUnits="userSpaceOnUse">
          <path d="M500 0H0V500" stroke="#92ad9d" strokeWidth="14" fill="none"/></pattern></defs>
        {room?.rooms.map((r,i)=><g key={i}>
          <polygon points={r.points.map(p=>p.join()).join(" ")} fill={["#f3d7ac","#c5e0d5","#e6d6ec","#f3cebc"][i%4]}/>
        </g>)}
        <rect width={width} height={depth} fill="url(#plot-grid)" stroke="#92ad9d" strokeWidth="14"/>
        {l.walls.map(w=>{
          const {a,b,at,length}=segment(l,w),[x,z]=at(length/2);
          return <g key={w.id}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={selected===w.id?"#c63d76":l.wallpaper?.color??"#233c3c"} strokeWidth={w.thickness} strokeLinecap="square"/>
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
            <rect x={-w/2} y={-d/2} width={w} height={d} rx="40" fill={moving===i.id?"#ad5c7c":i.tint??"#926442"}/>
            <text textAnchor="middle" y="60" fontSize="170" fill="#fff" paintOrder="stroke" stroke="#24332d" strokeWidth="22">{assetName(asset)}</text>
          </g>;
        })}
        {l.items.filter(i=>i.asset==="demo-chair").map(i=><g key={i.id} transform={`translate(${i.at.join(" ")}) rotate(${-i.yaw})`}>
          <rect x="-250" y="-250" width="500" height="500" rx="70" fill={moving===i.id?"#ad5c7c":i.tint??"#197a73"}/>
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
        {group.open&&group.overlay}
      </PlanSurface>
      <small>{room?room.rooms.length+" 间 · "+room.area+" m²（墙中线）":width/1000+" × "+depth/1000+" 米"} · 每格 0.5 米 · 双指或滚轮缩放，点百分比复位 · 橙门蓝窗 · 请手动保存到本机</small>
    </>}
    </>}
  </dialog></PolyApiContext.Provider>;
}
