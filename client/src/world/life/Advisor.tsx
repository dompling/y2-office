import {useState} from "react";
import {deviceModel,suggest} from "./decision";
import type {Life} from "./actors";
export function Advisor({sim,id,refresh}:{sim:Life;id:number;refresh:()=>void}){
  const [idea,set]=useState<Awaited<ReturnType<typeof suggest>>>(),[busy,wait]=useState(false);
  const p=sim.people[id]!;
  return <details>
    <summary>居民活动建议</summary>
    <small>只使用当前需求分值和偏好。优先使用已就绪的设备模型，超时或不可用时按本地规则建议。不会读取记忆、下载模型或发送消息。</small>
    <nav>
      <button disabled={busy} onClick={async()=>{
        wait(true);set(undefined);
        try{set(await suggest(p,deviceModel()));}finally{wait(false);}
      }}>{busy?"思考中…":"获取建议"}</button>
      {idea&&<>
        <span>{idea.source} · 补充{idea.need}</span>
        <button disabled={!!p.trip||p.hold||p.status==="楼梯"} onClick={()=>{
          if(!p.trip&&!p.hold&&p.status!=="楼梯"){sim.direct(id,idea.need);refresh();}
          set(undefined);
        }}>安排活动</button>
        <button onClick={()=>set(undefined)}>忽略建议</button>
      </>}
    </nav>
  </details>;
}
