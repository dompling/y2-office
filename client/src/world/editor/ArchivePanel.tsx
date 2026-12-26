import {workshop} from "./room";
import {Sync,type WorldApi} from "./Sync";
import {useEffect,useState} from "react";
import type {Blueprint} from "../domain/blueprint";
import {historyOnDevice,restorePlot,type Revision} from "./archive";

export function ArchivePanel({plan,restore,close,api,localKey}:{localKey:string;api?:WorldApi;
  plan:Blueprint;restore:(data:Blueprint,localKey?:string)=>void;close:()=>void;
}){
  const [rows,setRows]=useState<Revision[]>([]),[name,setName]=useState(plan.name);
  const [busy,setBusy]=useState(true),[ready,setReady]=useState(false);
  const [error,setError]=useState(""),[result,setResult]=useState("");
  function fail(e:unknown){
    setError(e instanceof Error?e.message:"存储不可用，请检查浏览器权限");
    setBusy(false);
  }
  useEffect(()=>{
    let live=true;
    historyOnDevice().then(data=>{if(live){setRows(data);setReady(true);setBusy(false);}},
      e=>{if(live)fail(e);});
    return ()=>{live=false;};
  },[]);
  async function run(save:boolean){
    setBusy(true);setResult("");setError("");
    try{
      const data=await historyOnDevice(save?{localKey,expected:rows[0]?.version??0,name,plan}:undefined);
      setRows(data);setReady(true);setBusy(false);
      if(save)setResult("已保存版本 "+data[0]!.version);
    }catch(e){fail(e);}
  }
  return <section aria-label="本机蓝图" style={{overflow:"auto"}}>
    <h3>本机蓝图</h3>
    <p>仅保存在当前浏览器的此站点，清除站点数据后会丢失。每次保存都会新增版本，列出最近 30 条。</p>
    <nav>
      <input aria-label="蓝图名" maxLength={40} value={name} style={{background:"white",padding:8,width:"10em"}}
        onChange={e=>setName(e.target.value)}/>
      <button className="primary" disabled={busy||!ready} onClick={()=>run(true)}>保存新版本</button>
      <button disabled={busy} onClick={()=>run(false)}>刷新版本列表</button>
      <button disabled={busy} onClick={close}>返回画布</button>
    </nav>
    <details>
      <summary>切换本机世界</summary>
      <p>先保存当前草稿。新建与复制会建立独立的生活档案，保存新版本后出现在这里。</p>
      <nav>
        <button disabled={busy} onClick={()=>restore(workshop().read().blueprint)}>新建空地</button>
        <button disabled={busy} onClick={()=>restore(restorePlot(plan))}>复制建筑到新世界</button>
        {rows.filter((r,i)=>!r.localKey||rows.findIndex(t=>t.localKey===r.localKey)===i).map(r=>
          <button key={r.version} disabled={busy} onClick={()=>{
            try{restore(restorePlot(r.blueprint),r.localKey??"legacy-"+r.version);}catch{setError("世界损坏或不兼容");}
          }}>打开 {r.name} #{r.version}</button>)}
      </nav>
    </details>
    {busy&&<p>正在读写…</p>}
    {error&&<p role="alert" style={{color:"#a73924"}}>{error}</p>}
    {result&&<p role="status">{result}</p>}
    <Sync plan={plan} api={api} restore={restore}/>
    <p>恢复只替换当前草稿，可以撤销。确认后再保存为新版本。</p>
    {rows.slice(0,30).map(row=><nav key={row.version} style={{padding:"8px 0",borderTop:"1px solid #cfdbcf"}}>
      <strong style={{marginRight:"auto"}}>#{row.version} · {typeof row.name==="string"?row.name:"未知"}</strong>
      <small>{new Date(Number(row.created)).toLocaleString()}</small>
      <button disabled={busy} onClick={()=>{
        try{restore(restorePlot(row.blueprint),row.localKey??"legacy-"+row.version);}catch{setResult("");setError("蓝图损坏或不兼容，当前草稿已保留");}
      }}>恢复版本 {row.version}</button>
    </nav>)}
  </section>;
}
