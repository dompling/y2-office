import type {PolyApi} from "../furniture/PolyStore";
import {draftDifferences} from "./compare";
import {Sharing,type SharingApi} from "./Sharing";
import {useEffect,useRef,useState} from "react";
import type {Blueprint} from "../domain/blueprint";
import {privateDraft} from "../../../../server/src/world/validate";
import type {Request} from "../../../../server/src/world/revisions";
import {actionFields} from "@hatch/space-sdk/fields" with {type:"macro"};
import type {Actions} from "../../../../server/src/actions";

const FIELDS=actionFields<typeof Actions>();

export type WorldApi=SharingApi & Partial<PolyApi> & {
  readPrivateBlueprint:(args:{version:number})=>Promise<{version:number;content:string;created:number}>;
  appendPrivateBlueprint:(args:Request)=>Promise<{version:number;status:"saved"|"replayed"|"conflict"}>;
};
export function Sync({plan,api,restore}:{plan:Blueprint;api?:WorldApi;restore:(plan:Blueprint)=>void}){
  const [base,setBase]=useState<number>(),[target,setTarget]=useState(0);
  const [pending,setPending]=useState<Request>();
  const [message,setMessage]=useState("尚未读取云端修订");
  const [diff,compare]=useState<{version:number;result:ReturnType<typeof draftDifferences>}>();
  const [busy,setBusy]=useState(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const file=useRef<HTMLInputElement>(null);
  function exportFile(){
    const blob=new Blob([JSON.stringify(plan)],{type:"application/json"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);
    a.download="y2-workshop.json";a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async function run(fn:()=>Promise<void>){
    setBusy(true);
    try{await fn();}catch(e){
      setMessage((e instanceof Error?e.message:"操作失败")+" · 当前草稿保留，可另存到本机");
    }finally{setBusy(false);}
  }
  async function inspectCloud(version:number){
    compare(undefined);
    const row=await api!.readPrivateBlueprint({version});
    if(!row.version){setMessage("云端尚无修订");return;}
    if(version&&row.version!==version)throw Error("云档修订号不匹配");
    const remote=privateDraft(JSON.parse(row.content),true);
    compare({version:row.version,result:draftDifferences(plan,remote)});
    if(!version){
      if(base!==undefined&&row.version!==base&&!pending){
        setBase(undefined);
        setMessage("云端已有新修订。请先保存本机版本，再刷新云端基线。");
      }else setMessage("已对比，画布未变");
    }
  }
  function refresh(){
    return run(async()=>{
      const latest=await api!.readPrivateBlueprint({version:0});
      compare(undefined);setBase(latest.version);setTarget(latest.version);setPending(undefined);
      setMessage("已读取云端基线 v"+latest.version+"，画布未变");
    });
  }
  function write(restoreVersion:number){
    return run(async()=>{
      if(base===undefined)return;
      const content=restoreVersion?"":JSON.stringify(privateDraft(plan,true));
      const request=pending??{base,restore:restoreVersion,content,requestId:base+":"+crypto.randomUUID()};
      setPending(request);
      const response=await api!.appendPrivateBlueprint(request);
      setPending(undefined);
      if(response.status==="conflict"){
        compare(undefined);setBase(undefined);
        const warning="云端已更新到 v"+response.version+"，本次未写入。";
        setMessage(warning+"建议先保存本机版本，再刷新云端基线。");
        if(mounted.current&&response.version>0)try{
          await inspectCloud(response.version);
        }catch{setMessage(warning+"暂时无法读取差异，当前草稿保留。可重试对比最新云档。");}
        return;
      }
      compare(undefined);setBase(response.version);setTarget(response.version);
      if(response.status==="replayed"){
        setBase(undefined);
        setMessage("已确认原请求保存为 v"+response.version+"，未重复写入。请刷新云端基线。");
      }else setMessage("云端已保存 v"+response.version+"，当前画布未变");
    });
  }
  return <section aria-label="蓝图文件与云端" style={{padding:"10px 0",borderBlock:"1px solid #d0dcd3"}}>
    <nav>
      <button onClick={exportFile}>导出 JSON</button>
      <button disabled={busy} onClick={()=>file.current?.click()}>导入 JSON</button>
      <input hidden ref={file} type="file" accept=".json" aria-label="导入蓝图文件" onChange={e=>{
        const f=e.target.files?.[0];e.target.value="";
        if(f)void run(async()=>{
          if(f.size>2000000)throw Error("蓝图文件过大");
          const content=await f.text();
          if(mounted.current)restore(privateDraft(JSON.parse(content)));
        });
      }}/>
      {api&&<button disabled={busy} onClick={()=>run(()=>inspectCloud(0))}>对比最新云档</button>}
      {api&&<button disabled={busy} onClick={refresh}>刷新云端基线</button>}
    </nav>
    <p aria-live="polite">{busy?"正在处理…":message}</p>
    {diff&&<section aria-label="云档差异" style={{background:"#e1e9df",padding:10,borderRadius:10,overflowWrap:"anywhere"}}>
      <strong>云档 v{diff.version} · 仅本机 {diff.result.summary.localOnly} 件 · 仅云端 {diff.result.summary.remoteOnly} 件 · 同标识有变化 {diff.result.summary.changed} 件</strong>
      {diff.result.lines.length?<ul style={{margin:"6px 0",paddingLeft:20,maxHeight:"24dvh",overflow:"auto"}}>
        {diff.result.lines.map((line,i)=><li key={i}>{line}</li>)}
      </ul>:<p>布局与装修一致</p>}
      <small>对比只读，不会替换画布。刷新基线后仍需手动保存。</small>
    </section>}
    {api&&base!==undefined&&<nav>
      <button disabled={busy} onClick={()=>write(pending?.restore??0)}>{pending?"重试原请求":"保存到云端"}</button>
      {base>0&&<>
        <label>修订 <input aria-label="云端修订" type="number" {...FIELDS.readPrivateBlueprint.version} style={{width:70,background:"white"}}
          value={target} onChange={e=>setTarget(Number(e.target.value))}/></label>
        <button disabled={busy||!Number.isInteger(target)||target<1||target>base} onClick={()=>run(async()=>{
          const row=await api.readPrivateBlueprint({version:target});
          if(mounted.current)restore(privateDraft(JSON.parse(row.content),true));
        })}>载入到画布</button>
        <button disabled={busy||!!pending||!Number.isInteger(target)||target<1||target>=base}
          onClick={()=>write(target)}>将旧版另存为最新</button>
      </>}
    </nav>}
    {api&&!!base&&<Sharing api={api} target={target}/> }
    <small>导出含本机导入的模型。云端仅接受不含本机模型的草稿，保存不会发布场景。</small>
  </section>;
}
