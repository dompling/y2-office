import {useState} from "react";
import type {Blueprint,Level,Point} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {dimensions,pickItem} from "../furniture/catalog";
import {inside,outline} from "./topology";
import {groupChange} from "./layoutGroup";
import {Palette} from "./Palette";
import {inspect,previewChange} from "./placementPreview";

type Action="select"|"room"|"move"|"copy"|"color";
export function useGroup(plan:Blueprint,l:Level,room:ReturnType<typeof outline>|null,
  revision:number,edit:(commands:Command[])=>void){
  const [open,setOpen]=useState(false),[ids,select]=useState<string[]>([]);
  const [action,set]=useState<Action>("select"),[offset,move]=useState<Point>();
  const [error,warn]=useState(""),[color,paint]=useState("#27796e");
  const selection=new Set(ids);
  const items=open?l.items.filter(i=>selection.has(i.id)):[],anchor=items[0]?.at;
  const tooMany=ids.length>256;
  const placing=action==="move"||action==="copy";
  function mode(next:Action){set(next);move(undefined);warn("");}
  function reset(on=false){setOpen(on);select([]);mode("select");}
  function position(delta:Point){
    warn("");
    if(!delta[0]&&!delta[1]){move(undefined);return;}
    move(delta);
    try{groupChange(plan,l,ids,delta,action==="copy",room?.points);}catch(e){warn((e as Error).message);}
  }
  const arrows=[["←","向左","ArrowLeft",-1,0],["↑","向上","ArrowUp",0,-1],["↓","向下","ArrowDown",0,1],["→","向右","ArrowRight",1,0]] as const;
  function nudge(key:string){
    const arrow=arrows.find(a=>a[2]===key);
    if(!arrow||!placing)return false;
    position([(offset?.[0]??0)+250*arrow[3],(offset?.[1]??0)+250*arrow[4]]);
    return true;
  }
  function hit(a:Point,b:Point,dragged:boolean){
    warn("");
    if(placing&&anchor){
      const delta:Point=[Math.round((b[0]-anchor[0])/250)*250,Math.round((b[1]-anchor[1])/250)*250];
      position(delta);
      return;
    }
    if(action==="color")return;
    if(action==="room"){
      const area=room?.rooms.find(r=>inside(r.points,b[0]/1000,b[1]/1000));
      if(!area){warn("请点在已闭合的房间内");return;}
      const next=l.items.filter(i=>inside(area.points,i.at[0]/1000,i.at[1]/1000)).map(i=>i.id);
      mode("select");select(next);
      if(!next.length)warn("这间房还没有家具");
      return;
    }
    if(dragged){
      const next=l.items.filter(i=>i.at.every((v,j)=>v>=Math.min(a[j]!,b[j]!)&&v<=Math.max(a[j]!,b[j]!))).map(i=>i.id);
      select(next);if(!next.length)warn("请框住家具中心");return;
    }
    const item=pickItem(plan,l,b);
    if(!item){warn("点选家具，或按住空白处拖出选框");return;}
    select(ids.includes(item.id)?ids.filter(id=>id!==item.id):[...ids,item.id]);
  }
  function commit(tint:string|null=color){
    try{
      if(action==="color")edit([{type:"tint",level:l.id,ids,color:tint}]);
      else if(placing&&offset){
        const result=groupChange(plan,l,ids,offset,action==="copy",room?.points);
        // Keep unfinished drafts editable. Preserve playability when the source was playable.
        const base={blueprint:plan,revision};
        let playable=false;
        if(room)try{inspect(base);playable=true;}catch{/* incomplete draft */}
        if(playable)previewChange(base,result.commands);
        edit(result.commands);select(result.ids);
      }
      mode("select");
    }catch(e){warn((e as Error).message);}
  }
  const distance=offset?.map((v,i)=>v?(i?(v>0?"下":"上"):(v>0?"右":"左"))+Math.abs(v)/1000+" 米":"").filter(Boolean).join(" · ");
  const status=action==="select"&&tooMany?"移动或复制每次最多 256 件，请缩小选区。仍可整组改色。":action==="select"&&l.items.length+ids.length>512?"复制后将超过本层 512 件上限，请减少选中数量。":placing?(distance?"绿色为新位置 · "+distance:"点选橙点的新位置，或用方向键微调"):action==="room"?"点选房间内部，选中该房所有家具":
    action==="color"?"色板仅预览，应用后生效":"点选增减，拖动框选，或选择整间家具";
  const controls=<>
    <nav className="build-tools" aria-label="成组编辑">
      <strong>已选 {ids.length} 件</strong>
      {action==="select"?<>
        <button onClick={()=>reset()}>完成多选</button>
        <button disabled={!room} onClick={()=>mode("room")}>选整间</button>
        <button disabled={!ids.length||tooMany} onClick={()=>mode("move")}>整组移动</button>
        <button disabled={!ids.length||tooMany||l.items.length+ids.length>512} onClick={()=>mode("copy")}>复制布局</button>
        <button disabled={!ids.length} onClick={()=>mode("color")}>家具改色</button>
        <button disabled={!ids.length} onClick={()=>reset(true)}>清空选择</button>
      </>:<>
        <button onClick={()=>mode("select")}>返回选择</button>
        {placing&&<button className="primary" disabled={!offset||!!error} onClick={()=>commit()}>确认{action==="move"?"移动":"复制"}</button>}
        {action==="color"&&<>
          <button className="primary" onClick={()=>commit()}>应用颜色</button>
          <button onClick={()=>commit(null)}>恢复原色</button>
        </>}
      </>}
    </nav>
    {placing&&<nav className="build-tools" aria-label="微调位置">
      {arrows.map(([arrow,name,key])=><button key={key} aria-label={name+"微调"} onClick={()=>nudge(key)}>{arrow}</button>)}
      <small>每步 25 厘米</small>
      <button disabled={!offset} onClick={()=>mode(action)}>重置偏移</button>
    </nav>}
    {action==="color"&&<Palette value={color} change={paint}/>}
    <div role="status">{error?<span role="alert" style={{color:"#a73924"}}>{error}</span>:status}</div>
  </>;
  const overlay=<g pointerEvents="none">{items.map((i,index)=>{
    const [w,d]=dimensions(plan.assets.find(a=>a.id===i.asset)!,i.yaw);
    return <g key={i.id} transform={`translate(${i.at.join(" ")})`}>
      <rect data-selected={i.id} x={-w/2-35} y={-d/2-35} width={w+70} height={d+70}
        stroke="#005aca" strokeWidth={45} fill={action==="color"?color:"#58aeff"} fillOpacity={action==="color" ? .9:.2}/>
      {!index&&placing&&<circle r={115} fill="#e96722" stroke="white" strokeWidth={28}/>}
      {!index&&offset&&<line x1="0" y1="0" x2={offset[0]} y2={offset[1]} stroke={error?"#a73924":"#005744"} strokeWidth={38} strokeDasharray="90 65"/>}
      {offset&&<rect transform={`translate(${offset.join(" ")})`} x={-w/2} y={-d/2} width={w} height={d}
        fill={error?"#c43b23":"#148065"} stroke={error?"#ac311c":"#005744"} strokeWidth="50" fillOpacity=".65"/>}
    </g>;
  })}</g>;
  return {open,reset,nudge,controls,hit,overlay,action,back:()=>action==="select"?reset():mode("select")};
}
