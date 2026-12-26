import {useState} from "react";
import {proposal,examples} from "./proposal";

export function ProposalPanel({base,apply,close}:{
  base:Parameters<typeof proposal>[0];apply:(p:ReturnType<typeof proposal>)=>void;close:()=>void;
}){
  const [text,setText]=useState<string>(examples[0]!);
  const [result,setResult]=useState<ReturnType<typeof proposal>>(),[error,setError]=useState("");
  function change(s:string){setResult(undefined);setText(s);setError("");}
  const {width,depth}=base.blueprint.footprint;
  return <>
    <header><strong style={{marginRight:"auto"}}>摆放提案 · 本地规则</strong><button onClick={close}>取消</button></header>
    <small>支持盆栽、茶几、落地灯、书架、沙发和单椅。仅新增家具，不自动拆墙、发布或调用外部模型。</small>
    <nav>{examples.map(s=><button key={s} onClick={()=>change(s)}>{s}</button>)}</nav>
    <nav><input aria-label="摆放要求" value={text} maxLength={50} style={{padding:10,flex:1,minWidth:120,background:"white"}}
      onChange={e=>change(e.target.value)}/>
      <button onClick={()=>{try{setResult(proposal(base,text));setError("");}catch(e){setError((e as Error).message);}}}>预览提案</button>
    </nav>
    {error&&<p role="alert">{error}</p>}
    {result&&<>
      <p>{result.floor+1}F · 新增 {result.positions.length} 件{result.name} · 已检查通行 · 整组可撤销</p>
      <svg viewBox={`0 0 ${width} ${depth}`} aria-label="提案预览">
        <polygon points={result.points.map(p=>p.join()).join(" ")} fill="#f3d7ac"/>
        {base.blueprint.levels[result.floor]!.walls.map(w=>{
          const v=base.blueprint.levels[result.floor]!.vertices,a=v[w.from]!,b=v[w.to]!;
          return <line key={w.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#23463d" strokeWidth={w.thickness}/>;
        })}
        {base.blueprint.levels[result.floor]!.items.map(i=><circle key={i.id} cx={i.at[0]} cy={i.at[1]} r={180} fill="#926442"/>)}
        {result.positions.map(([x,z],i)=><circle key={i} cx={x} cy={z} r={240} fill="#0a8060" stroke="white" strokeWidth={40}/>)}
      </svg>
      <button className="primary" onClick={()=>{try{apply(result);}catch{setError("草稿已改变，请重新预览");setResult(undefined);}}}>确认整组摆放</button>
    </>}
  </>;
}
