import {useState} from "react";
import {jobs,likes,record,appearance,styles,type Look,type Profile} from "./profiles";
import type {life} from "./simulation";

export function ResidentCard({sim,id,save}:{sim:ReturnType<typeof life>;id:number;save:()=>void}){
  const p=sim.people[id]!,card=p.profile;
  const [note,setNote]=useState(""),[index,setIndex]=useState<number>();
  const look=appearance(id,card.look);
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
    <nav aria-label="角色造型">
      {(["hair","face","coat"] as (keyof Look)[]).map((k,i)=>{
        const label=["发型","脸型","衣色"][i];
        return <label key={k}>{label} <select aria-label={label} value={look[k]} onChange={e=>{
          card.look={...look,[k]:Number(e.target.value)};save();
        }}>{styles[k].map((v,j)=><option key={v} value={j}>{v}</option>)}</select></label>;
      })}
      <button onClick={()=>{delete card.look;save();}}>恢复造型</button>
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
