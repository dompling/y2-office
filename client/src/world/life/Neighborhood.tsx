import {useState} from "react";
import type {life} from "./simulation";

export function Neighborhood({sim,id,save}:{sim:ReturnType<typeof life>;id:number;save:()=>void}){
  const [msg,setMsg]=useState("");
  const p=sim.people[id]!,t=p.trip;
  const x=t?t.phase==="出门"?42:t.phase==="通勤"?42+176*(1-t.remaining/6):t.phase==="值班"?218:42+176*t.remaining/6:42;
  const y=t?.to==="研究所"?85:34;
  return <details>
    <summary>社区 · {sim.book.balance} 枚游戏币</summary>
    <small>参观可自由选择目的地，不结算工资。每人每日最多一次值班收入和一次餐食支出，不涉及真实支付。</small>
    <svg viewBox="0 0 300 120" aria-label="社区通勤路线" style={{height:150,minHeight:120}}>
      <path d="M42 58H135V34H218M135 58V85H218" fill="none" stroke="#c7ab86" strokeWidth="8"/>
      <rect x="10" y="37" width="70" height="42" rx="8" fill="#558274"/>
      <rect x="210" y="12" width="84" height="42" rx="8" fill="#986044"/>
      <rect x="210" y="66" width="84" height="42" rx="8" fill="#45638a"/>
      <g fill="white" textAnchor="middle" fontSize="12">
        <text x="45" y="63">住宅</text><text x="252" y="37">商街</text><text x="252" y="91">研究所</text>
      </g>
      <circle cx={x} cy={x<135?58:y} r="5" fill="#fbcd57" stroke="#4d3824"/>
    </svg>
    <p>{p.name} · {t?t.to+" · "+t.phase:"本地"} · {msg}</p>
    <nav>
      {(["商街","研究所"] as const).map(to=><button key={to} disabled={!!t}
        onClick={()=>{setMsg(sim.commute(id,to));save();}}>参观{to}</button>)}
      <button disabled={!!t} onClick={()=>{setMsg(sim.commute(id));save();}}>出门值班</button>
      <button disabled={!!t} onClick={()=>{setMsg(sim.buyMeal(id));save();}}>购买餐食</button>
    </nav>
    {sim.book.events.slice(0,5).map(e=><p key={e}>{e}</p>)}
  </details>;
}
