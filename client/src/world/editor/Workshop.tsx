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
import {assetName,catalog,dimensions,pickItem} from "../furniture/catalog";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {uses,type Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {rectangle,adjust,selectPart,assignUse,draw,outline,sample,segment,workshop,type Tool} from "./room";
import {copyStorey,prepareBuilding} from "./storeys";
import {ArchivePanel} from "./ArchivePanel";
import {mountWalk} from "./view";
import {createPortal} from "react-dom";
import {BuildSurface} from "./BuildSurface";
import {buildRoom} from "./roomBuilder";
import {inside} from "./topology";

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
  const screen=useRef<HTMLElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const [planar,setPlanar]=useState(false),[orbit,setOrbit]=useState(false),[palette,setPalette]=useState(false);
  // Some touch engines suppress the compatibility click after a captured
  // canvas drag. A short, stationary toolbar tap must still select its tool.
  // Never turn a scrolling/dragging gesture into a command, and de-dupe the
  // compatibility click if the engine does deliver it.
  const toolbarTap=useRef<{id:number;x:number;y:number;button:HTMLButtonElement}|undefined>(undefined);
  const touchClick=useRef<{button:HTMLButtonElement;x:number;y:number;until:number}|undefined>(undefined);
  const pendingTap=useRef<{button:HTMLButtonElement;timer:number}|undefined>(undefined);
  const [session]=useState(workshop);
  const [snapshot,setSnapshot]=useState(()=>session.read());
  const [tool,setTool]=useState<Tool>("wall");
  const [selected,setSelected]=useState("");
  const [use,setUse]=useState<typeof uses[number]>("客厅");
  const [box,quick]=useState(true),[step,snap]=useState(250),[repeat,stamp]=useState(false);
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
  // A top-level Space mode, not a dialog. Escape the HUD's stacking context
  // and keep the previous scene mounted (its existing buildingOpen pause flag).
  useLayoutEffect(()=>{
    const root=screen.current!;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:undefined;
    const siblings=Array.from(document.body.children).filter((el):el is HTMLElement=>el instanceof HTMLElement&&el!==root&&!el.inert);
    const overflow=document.body.style.overflow;
    siblings.forEach(el=>{el.inert=true;});
    document.body.style.overflow="hidden";root.focus({preventScroll:true});
    const reset=()=>keys.current.clear();window.addEventListener("blur",reset);
    return ()=>{window.removeEventListener("blur",reset);siblings.forEach(el=>{el.inert=false;});
      document.body.style.overflow=overflow;if(pendingTap.current)window.clearTimeout(pendingTap.current.timer);
      pendingTap.current=undefined;previous?.focus({preventScroll:true});};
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
        edit(planar?rectangle(l,at,to):buildRoom(plan,l,at,to));quick(false);setTool(planar?"door":"adjust");return;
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
      if(!planar&&tool==="chair"){
        if(!room||!inside(room.points,to[0]/1000,to[1]/1000))throw Error("请把椅子放在房间里");
        const asset=plan.assets.find(a=>a.id==="demo-chair")!;
        placement(plan,l,room.points,{asset,id:"",yaw},to);
      }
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
  // Removing a contextual button can leave the screen without a keyboard target.
  useLayoutEffect(()=>{
    if(screen.current&&document.activeElement===document.body)screen.current.focus({preventScroll:true});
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
  const toolbarTouch=!walking&&!archive&&!library&&!living&&!renovating&&!proposing&&!confirmExit;
  const direct=!planar&&!group.open&&toolbarTouch;
  function chooseAsset(asset:Asset){
    cancel();setPiece(asset);setYaw(0);setPalette(false);
  }
  function togglePlan(){
    cancel();setPalette(false);setOrbit(false);setPlanar(!planar);setTool(planar?"adjust":"wall");
    if(planar&&!l.walls.length)quick(true);
  }
  return createPortal(<PolyApiContext.Provider value={api}><main ref={screen} tabIndex={-1} aria-label="自由建造"
    data-testid="world-build-screen" className={"y2-workshop"+(direct?" world-build-full":"")}
    onPointerDownCapture={e=>{
      if(!toolbarTouch||e.pointerType!=="touch")return;
      touchClick.current=undefined;
      const button=(e.target as Element).closest("button");
      if(button instanceof HTMLButtonElement&&!button.disabled)toolbarTap.current={id:e.pointerId,x:e.clientX,y:e.clientY,button};
      else toolbarTap.current=undefined;
    }}
    onPointerMoveCapture={e=>{const tap=toolbarTap.current;if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8)toolbarTap.current=undefined;}}
    onPointerCancelCapture={()=>{toolbarTap.current=undefined;}}
    onPointerUpCapture={e=>{
      const tap=toolbarTap.current;toolbarTap.current=undefined;
      if(!toolbarTouch||e.pointerType!=="touch"||!tap||tap.id!==e.pointerId||tap.button.disabled||
         Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8||document.elementFromPoint(e.clientX,e.clientY)?.closest("button")!==tap.button)return;
      // Preserve ordinary trusted browser clicks. Only synthesize an activation
      // when a complete stationary touch has no compatibility click.
      if(pendingTap.current)window.clearTimeout(pendingTap.current.timer);
      const x=e.clientX,y=e.clientY;
      pendingTap.current={button:tap.button,timer:window.setTimeout(()=>{
        pendingTap.current=undefined;
        if(!tap.button.isConnected||tap.button.disabled)return;
        touchClick.current={button:tap.button,x,y,until:performance.now()+600};tap.button.click();
      },75)};
    }}
    onClickCapture={e=>{
      const native=e.nativeEvent as MouseEvent&{pointerType?:string;sourceCapabilities?:{firesTouchEvents:boolean}};
      if(pendingTap.current?.button.contains(e.target as Node)){
        window.clearTimeout(pendingTap.current.timer);pendingTap.current=undefined;
      }
      const recent=touchClick.current;
      if(recent&&performance.now()<recent.until&&native.isTrusted&&e.detail>0&&
         (native.pointerType==="touch"||native.sourceCapabilities?.firesTouchEvents)&&
         (recent.button.contains(e.target as Node)||Math.hypot(e.clientX-recent.x,e.clientY-recent.y)<12)){
        e.preventDefault();e.stopPropagation();touchClick.current=undefined;
      }
    }}
    onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}
    onKeyDown={e=>{
      e.stopPropagation();
      const k=e.key.toLowerCase();
      if(k==="escape"){e.preventDefault();exit();return;}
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
      .y2-workshop{position:fixed;inset:0;z-index:100000;box-sizing:border-box;width:100%;height:100dvh;
        max-width:none;max-height:none;margin:0;background:#f7f6ef;color:#203937;border:0;border-radius:0;
        display:flex;flex-direction:column;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right))
        max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));gap:8px;
        font:14px/1.45 system-ui;pointer-events:auto;overflow:auto;outline:none;isolation:isolate;overscroll-behavior:contain;}
      .y2-workshop.world-build-full{overflow:hidden;background:#badbdc;}
      .world-build-full>header,.world-build-full>.world-build-tools,.world-build-full>.world-build-caption{z-index:2;position:relative;}
      .world-build-full>header{background:#fbfaf2ed;padding:7px 9px;border-radius:12px;max-width:fit-content;box-shadow:0 3px 15px #20393724;}
      .world-build-full>.world-build-stage{position:absolute;inset:0;z-index:0;}
      .world-build-full>.world-build-stage>canvas{display:block;width:100%;height:100%;border-radius:0;min-height:0;touch-action:none;}
      .world-build-full>.world-build-tools{margin-top:auto;align-self:center;width:min(100%,820px);max-height:38dvh;overflow:auto;background:#fbfaf2ed;
        padding:8px;box-sizing:border-box;border-radius:14px;box-shadow:0 4px 24px #20393730;display:grid;gap:5px;overscroll-behavior:contain;}
      .world-build-full>.world-build-caption{background:#fbfaf2ed;border-radius:10px;padding:4px 9px;align-self:center;max-width:100%;}
      .world-build-reset{position:absolute;right:max(10px,env(safe-area-inset-right));top:max(84px,calc(env(safe-area-inset-top) + 76px));}
      .world-build-ghost{position:absolute;top:25%;left:50%;transform:translateX(-50%);background:#fffbeeeb;color:#174842;
        font-weight:700;padding:4px 9px;border-radius:8px;pointer-events:none;white-space:nowrap;max-width:92%;white-space:normal;}
      .world-build-full details{padding:4px;background:#eaece0;border-radius:7px;}
      .world-build-full summary{cursor:pointer;font-weight:700;padding:4px;}
      .world-build-full .furniture-palette{flex-wrap:nowrap;overflow-x:auto;padding:3px 0;scrollbar-width:thin}
      .world-build-full .furniture-palette button{flex:none;}
      .world-build-full .material-strip{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
      .world-build-full .material-strip select{max-width:145px;background:#f3f7ed;border:1px solid #839b8d;border-radius:9px;padding:7px;color:#203937;}
      @media(max-width:600px){
        .world-build-full>.world-build-tools{max-height:36dvh;padding:5px;border-radius:10px;gap:4px;}
        .world-build-full>header{width:100%;max-width:none;box-sizing:border-box;}
        .world-build-full>header strong{font-size:12px;}
        .world-build-full>.world-build-caption{font-size:11px;line-height:1.35;}
        .world-build-full .build-tools{flex-wrap:nowrap;overflow-x:auto;}
      }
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
      .y2-workshop.world-build-full .build-tools{flex-wrap:nowrap;overflow-x:auto;}
      .y2-workshop.world-build-full .build-tools button{flex:none;touch-action:manipulation;}
      @media(min-width:801px){
        .world-build-full>.world-build-tools{position:absolute;left:max(8px,env(safe-area-inset-left));top:74px;bottom:auto;
          margin-top:0;align-self:auto;width:min(25vw,340px);max-height:calc(100dvh - 126px);}
        .y2-workshop.world-build-full .build-tools{flex-wrap:wrap;overflow:visible;}
        .world-build-full>.world-build-caption{margin-top:auto;}
      }
      @media(max-width:600px){
        .y2-workshop.world-build-full>header strong{flex-basis:100%;font-size:12px;}
        .y2-workshop.world-build-full>header button{flex:1;font-size:12px;padding:8px 6px;min-height:42px;}
        .world-build-reset{top:max(114px,calc(env(safe-area-inset-top) + 106px));}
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
    <header><strong style={{marginRight:"auto"}}>{plan.name} · {walking?"漫游":direct?"全屏建造":"自由建造"}</strong>
      {group.open&&<><button onClick={()=>history("undo")}>撤销</button><button onClick={()=>history("redo")}>重做</button></>}
      {!walking&&!group.open&&<button onClick={enterLife}>居民生活</button>}
      {!walking&&!group.open&&<button className="primary" onClick={()=>{setError("");setWalking(true);}}>进屋体验</button>}
      {!walking&&!group.open&&<button onClick={togglePlan}>{planar?"三维建造":"二维平面图"}</button>}
      <button onClick={()=>walking||group.open?exit():(!upper&&!l.walls.length&&!l.items.length?onExit():setConfirmExit(true))}>{walking?"返回编辑":group.open?"返回":"退出"}</button></header>
    {walking?<><canvas tabIndex={-1} ref={canvas} aria-label="第一人称漫游"/>
      <nav>{([["a","左转"],["w","前进"],["s","后退"],["d","右转"]] as const).map(([key,title])=>
        <button key={key} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);keys.current.add(key);}}
          onPointerUp={()=>keys.current.delete(key)} onPointerCancel={()=>keys.current.delete(key)}
          onLostPointerCapture={()=>keys.current.delete(key)}>{title}</button>)}
        <button className="primary" disabled={action==="靠近椅子正面"||action==="楼梯通行中"} onClick={()=>keys.current.add("e")}>{action}</button>
      </nav><small>点椅子自动入座 · 拖动画面环顾 · 按住屏幕按钮或 WASD 移动 · E 交互 · 靠近梯口上下楼</small>
    </>:<>
      <div className="world-build-tools">{group.open?group.controls:<>
      {direct&&<nav className="build-tools" aria-label="三维快捷工具">
        <button aria-pressed={orbit} onClick={()=>{cancel();setOrbit(!orbit);}}>{orbit?"结束镜头操作":"镜头"}</button>
        <button aria-pressed={palette} onClick={()=>{setOrbit(false);setPalette(!palette);}}>家具</button>
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{edit([{type:"restore",level:"L0",blueprint:grovePlan()}]);switchLevel(0);setTool("adjust");setOrbit(false);}}>森间模板</button>}
        {!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{edit(sample());switchLevel(0);setTool("adjust");}}>示例书房</button>}
        <button onClick={()=>history("undo")}>撤销</button><button onClick={()=>history("redo")}>重做</button>
      </nav>}
      {direct&&palette&&<nav className="furniture-palette" aria-label="现有本地家具">
        {catalog.map(v=><button key={v.asset.id} onClick={()=>chooseAsset(v.asset)}>{v.name}</button>)}
      </nav>}
      <details open={!direct?true:undefined}><summary>{direct?"楼层、蓝图及更多工具":"高级工具"}</summary><nav>
        <button disabled={!room} onClick={()=>{clearPiece();renovate(true);}}>三维装修</button>
        <button disabled={!room} onClick={()=>setProposing(true)}>摆放提案</button>
        <button onClick={()=>setLibrary(true)}>免费家具</button>
        <button disabled={!l.items.length} onClick={()=>{cancel();setPlanar(true);group.reset(true);}}>多选家具</button>
        <button onClick={()=>setArchive(true)}>本机蓝图</button>
        <button aria-pressed={floor===0} onClick={()=>switchLevel(0)}>一层</button>
        {upper?<><button aria-pressed={floor===1} onClick={()=>switchLevel(1)}>二层</button>
          <button aria-pressed={stairMode} onClick={()=>{clearPiece();setStairMode(!stairMode);setStart(undefined);setSelected("");setError("");}}>楼梯</button>
          {stairMode&&<><button onClick={()=>setAxis(axis==="x"?"z":"x")}>{axis==="x"?"楼梯朝右":"楼梯朝上"} ↻</button>
            {stair&&<button onClick={()=>edit([{type:"stair",level:"L0",stair:null}])}>拆除楼梯</button>}</>}
          {floor===1&&<button onClick={()=>{edit([{type:"upper",level:"L0",floor:null}]);switchLevel(0);}}>移除二层和楼梯</button>}
        </>:<button disabled={!room} onClick={addFloor}>复制到二层</button>}
      </nav></details>
      <nav className="build-tools">
        {(direct||!l.walls.length)&&<button aria-pressed={box} onClick={()=>{cancel();setOrbit(false);quick(true);}}>矩形房间</button>}
        {(Object.keys(tools) as Tool[]).map(k=><button key={k} aria-pressed={!piece&&mode===k}
        onClick={()=>{clearPiece();setOrbit(false);quick(false);setStairMode(false);setTool(k);setSelected("");setStart(undefined);setError("");}}>{tools[k]}</button>)}

        {!direct&&<><button onClick={()=>history("undo")}>撤销</button><button onClick={()=>history("redo")}>重做</button></>}
        {!direct&&!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{
          edit([{type:"restore",level:"L0",blueprint:grovePlan()}]);switchLevel(0);setTool("adjust");
        }}>森间模板</button>}
        {!direct&&!upper&&!l.walls.length&&!l.items.length&&<button onClick={()=>{edit(sample());switchLevel(0);setTool("erase");}}>示例书房</button>}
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
      {direct&&room&&<div className="material-strip">
        <label>地板 <select aria-label="切换地板材质" value={l.floorFinish??"oak"} onChange={e=>{try{edit([{type:"finish",level:l.id,finish:e.target.value}]);}catch(e){setError(message(e));}}}>
          {["oak","walnut","stone","terracotta","slate"].map((v,i)=><option key={v} value={v}>{["浅橡木","胡桃木","浅石灰","陶土砖","青石砖"][i]}</option>)}
        </select></label>
        <label>墙色 <select aria-label="切换墙面颜色" value={l.wallpaper?.color??"#f4dfbc"} onChange={e=>{try{edit([{type:"wallpaper",level:l.id,value:{pattern:l.wallpaper?.pattern??"plain",color:e.target.value}}]);}catch(e){setError(message(e));}}}>
          {["#f4dfbc","#5184ae","#e4e6da","#b4513c"].map((v,i)=><option key={v} value={v}>{["奶油","雾蓝","浅灰","陶红"][i]}</option>)}
        </select></label>
      </div>}
      <div role="status">{error?<span role="alert" style={{color:"#a73924"}}>{error}</span>:piece?(moving?"移动":"摆放")+assetName(piece)+" · 点选空位或拖到目标，红框不能放":box?(direct?"直接拖出房间 · 可贴着旧墙扩建，自动共享墙及开门":"拖出房间或点选两个对角，松手后自动切换装门"):stairMode?"点击楼梯中心，两层均需预留 5 × 1.1 米，箭头指向上层":instructions[tool]}</div>
      </>}</div>
      {direct?<BuildSurface plan={plan} revision={snapshot.revision} l={l} floor={floor} mode={mode as Exclude<typeof mode,"batch">}
        start={start} active={active} orbit={orbit} step={step} choose={choose} finish={finish} onError={setError}
        resetKey={[mode,start?.join(),active?.id,active?.asset.id,yaw,orbit,step].join("/")}/>:<PlanSurface group={group.open?group:undefined} key={width+"/"+depth} tool={[snapshot.revision,floor,mode,group.action,start?.join(),piece?.id,moving,yaw,step].join("/")}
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
      </PlanSurface>}
      <small className="world-build-caption">{room?room.rooms.length+" 间 · "+room.area+" m²（墙中线）":width/1000+" × "+depth/1000+" 米"} · 每格 0.5 米 · {direct?"右拖环绕 · 双指平移/缩放":"双指或滚轮缩放，点百分比复位"} · 橙门蓝窗 · 请手动保存到本机</small>
    </>}
    </>}
  </main></PolyApiContext.Provider>,document.body);
}
