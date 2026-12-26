import {useState} from "react";
import {jobs,likes,record,type Profile} from "./profiles";
import type {life} from "./simulation";

export function ResidentCard({sim,id,save}:{sim:ReturnType<typeof life>;id:number;save:()=>void}){
  const p=sim.people[id]!,card=p.profile;
  const [note,setNote]=useState(""),[index,setIndex]=useState<number>();
  return <details>
    <summary>{p.name} 的游戏档案 · {card.job} · 经验 {card.experience}</summary>
    <p>仅限游戏角色。记忆只存此浏览器，不会写入真实员工资料或导出文件。</p>
    <nav>
      <label>职业 <select aria-label="职业" value={card.job} onChange={e=>{
        card.job=e.target.value as Profile["job"];save();
      }}>{jobs.map(j=><option key={j}>{j}</option>)}</select></label>
      <label>偏好 <select aria-label="偏好" value={card.likes} onChange={e=>{
        card.likes=e.target.value as Profile["likes"];save();
      }}>{likes.map(j=><option key={j}>{j}</option>)}</select></label>
    </nav>
    <p>熟悉度 · {sim.people.filter(q=>q.id!==id).map(q=>q.name+" "+Math.round(sim.relationships[id]![q.id]!)).join(" / ")}</p>
    {card.notes.map((entry,i)=><nav key={i}>
      <span style={{overflowWrap:"anywhere"}}>{entry}</span>
      <button onClick={()=>{setNote(entry);setIndex(i);}}>更正</button>
      <button onClick={()=>{record(card,i,"");setNote("");setIndex(undefined);save();}}>删除记忆</button>
    </nav>)}
    <nav><input aria-label="游戏记忆" placeholder="记录游戏事件" maxLength={80} value={note}
      style={{padding:8,background:"white"}} onChange={e=>setNote(e.target.value)}/>
      <button disabled={!note.trim()||index===undefined&&card.notes.length>=10} onClick={()=>{
        record(card,index??card.notes.length,note);setIndex(undefined);setNote("");save();
      }}>{index===undefined?"记录记忆":"保存更正"}</button>
    </nav>
  </details>;
}
