import {useState} from "react";
import type {Item,Level,Wallpaper} from "../domain/blueprint";
import type {Command} from "../domain/draft";
import {Palette} from "./Palette";

const patterns=[["plain","纯色"],["stripe","细条纹"],["panel","护墙板"]] as const;

export function FinishPanel({level,item,name,preview,close}:{
  level:Level;item?:Item;name:string;preview:(changes:Command[],label:string)=>void;close:()=>void;
}){
  const [target,select]=useState(item?"item":"wall");
  const [color,setColor]=useState(item?.tint??"#27796e");
  const [paper,wall]=useState<Wallpaper>(level.wallpaper??{pattern:"plain",color:"#f4dfbc"});
  function submit(reset=false){
    if(target==="item"&&item)preview([{type:"tint",level:level.id,ids:[item.id],color:reset?null:color}],name+" · "+(reset?"恢复原色":"家具改色"));
    else preview([{type:"wallpaper",level:level.id,value:reset?null:paper}],"本层墙面 · "+(reset?"默认":patterns.find(([id])=>id===paper.pattern)![1]));
  }
  return <section aria-label="材质编辑" style={{background:"#ebefe6",padding:10,borderRadius:12,display:"grid",gap:8}}>
    <nav>
      <button aria-pressed={target==="wall"} onClick={()=>select("wall")}>本层墙面</button>
      <button disabled={!item} aria-pressed={target==="item"} onClick={()=>select("item")}>{item?name+"改色":"先轻点家具"}</button>
      <button style={{marginLeft:"auto"}} onClick={close}>返回工具</button>
    </nav>
    {target==="wall"&&<nav>
      <span role="img" aria-label="墙纸小样" style={{width:56,height:38,borderRadius:6,backgroundColor:paper.color,
        backgroundImage:paper.pattern==="stripe"?"repeating-linear-gradient(90deg,#0002 0 3px,transparent 3px 8px)":
          paper.pattern==="panel"?"linear-gradient(transparent 60%,#0004 60% 65%,#0002 65%)":"none"}}/>
      {patterns.map(([id,label])=><button key={id} aria-pressed={paper.pattern===id}
        onClick={()=>wall({...paper,pattern:id})}>{label}</button>)}
    </nav>}
    <Palette value={target==="wall"?paper.color:color} change={v=>target==="wall"?wall({...paper,color:v}):setColor(v)}/>
    <nav>
      <button className="primary" onClick={()=>submit()}>预览材质</button>
      <button onClick={()=>submit(true)}>预览原色</button>
      <small>{target==="item"?"只更改选中的这一件":"整层统一，进屋体验可看完整墙面"}</small>
    </nav>
  </section>;
}
