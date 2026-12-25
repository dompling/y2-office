import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api,"getAutonomyState">;
export type AutonomyCommand = NonNullable<State["command"]>;
export type AutonomyMap = AutonomyCommand["mapId"];
export type AutonomyReceipt = {id:string;mapId:AutonomyMap;status:"executing"|"completed"|"failed"|"cancelled";station?:string;zone?:string;detail?:string};
export type AutonomyScene = {mapId:AutonomyMap;ready:boolean};
const localDay=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
function newTabId(){
  try{
    if(typeof globalThis.crypto?.randomUUID==="function")return globalThis.crypto.randomUUID();
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]!&15)|64;bytes[8]=(bytes[8]!&63)|128;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
  }catch{return "";}
}
export function useAutonomy(owner:boolean,paused:boolean,controlledId:number) {
  const [clientId]=useState(newTabId);
  const qc=useQueryClient();
  const [scene,setScene]=useState<AutonomyScene|null>(null);
  const state=useQuery({queryKey:["autonomy-state",clientId],queryFn:()=>api.getAutonomyState({clientId}),enabled:owner&&!!clientId,refetchInterval:owner&&clientId?5000:false});
  useEffect(()=>{
    if(owner)return;
    // Do not keep owner-only responses in the shared QueryClient after
    // viewer permissions change. Late in-flight reads are discarded.
    void qc.cancelQueries({queryKey:["autonomy-state"]});
    void qc.cancelQueries({queryKey:["autonomy-calendar"]});
    qc.removeQueries({queryKey:["autonomy-state"]});
    qc.removeQueries({queryKey:["autonomy-calendar"]});
  },[owner,qc]);
  const inFlight=useRef(false);
  const args=useRef({owner,paused,controlledId,scene,state});args.current={owner,paused,controlledId,scene,state};
  useEffect(()=>{
    if(!owner||!clientId)return;
    const tick=async()=>{
      const a=args.current;
      if(inFlight.current||!a.owner||a.paused||!a.scene?.ready||document.visibilityState!=="visible"||!a.state.data?.settings.enabled)return;
      if(a.state.data.settings.nextAt>Date.now()&&!a.state.data.settings.busy)return;
      inFlight.current=true;
      try{await api.autonomyTick({clientId,mapId:a.scene.mapId,controlledId:a.controlledId});}
      catch{/* fail is shown by state/calendar; a network failure cannot prove completion */}
      finally{inFlight.current=false;if(args.current.owner)void args.current.state.refetch();}
    };
    const timer=setInterval(()=>void tick(),15000);void tick();return()=>clearInterval(timer);
  },[owner,clientId]);
  const report=async(receipt:AutonomyReceipt)=>{
    if(!args.current.owner)return false;
    try{
      const result=await api.reportAutonomyScene({...receipt,clientId});
      if(!args.current.owner)return false;
      if(receipt.status==="executing"&&result.accepted){
        // An accepted response may have been delayed by transport while
        // another owner tab disabled the feature. Do not release scene
        // motion until a new server round-trip confirms the same lease.
        const fresh=await args.current.state.refetch();
        const command=fresh.data?.command;
        if(!args.current.owner)return false;
        if(fresh.isError){
          try{await api.reportAutonomyScene({id:receipt.id,mapId:receipt.mapId,clientId,status:"failed",detail:"执行前复核活动租约失败，未启动移动。"});}catch{/* the server expiry remains an explicit failure path */}
          return false;
        }
        return fresh.data?.settings.enabled===true&&command?.id===receipt.id&&command.mapId===receipt.mapId&&command.status==="executing"&&command.expiresAt>Date.now();
      }
      void args.current.state.refetch();return result.accepted;
    }catch{return false;}
  };
  return {state,scene,setScene,report,available:!!clientId,command:owner&&state.data?.settings.enabled?state.data.command:null};
}
type AutonomyState=ReturnType<typeof useAutonomy>;
export function AutonomyPanel({autonomy,members}:{autonomy:AutonomyState;members:{id:number;name:string}[]}) {
  const server=autonomy.state.data?.settings;
  // Opening an already-loaded panel must not briefly present the old
  // default checkbox or interval before the synchronization effect runs.
  const [enabled,setEnabled]=useState(()=>server?.enabled??false),[minutes,setMinutes]=useState(()=>server?.intervalMinutes??10);
  const [day,setDay]=useState(localDay),[member,setMember]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState("");
  useEffect(()=>{if(server){setEnabled(server.enabled);setMinutes(server.intervalMinutes);}},[server?.enabled,server?.intervalMinutes]);
  const from=new Date(day+"T00:00:00").getTime(),end=new Date(day+"T00:00:00");end.setDate(end.getDate()+1);
  const calendar=useQuery({queryKey:["autonomy-calendar",day,member],queryFn:()=>api.getAutonomyCalendar({from,to:end.getTime(),...(member===""?{}:{memberId:Number(member)})}),enabled:Number.isFinite(from),refetchInterval:5000});
  const states:Record<string,string>={thinking:"AI 思考中",planned:"等待执行",executing:"场景行动中",completed:"已完成",failed:"失败",cancelled:"已取消",skipped:"已跳过"};
  const sources:Record<string,string>={timer:"定时自由发挥",task:"任务",recorded:"历史发言"};
  const mapNames:Record<string,string>={"y2-office":"Y2 事务所","qingyu-island":"晴屿度假岛","lumen-station":"星环观测站"};
  return <div className="space-y-4" data-autonomy-panel>
    <section className="space-y-3 rounded-2xl bg-[var(--surface-alt)] p-4">
      <p className="text-sm font-semibold">AI 自由发挥</p>
      <p className="text-xs leading-relaxed opacity-80">主人打开并进入游戏、页面可见时定时执行。关闭网页不补跑；正在开会或处理任务时跳过。由 Muse 真实推理生成岗位角色的行动意图，非各成员账号的直接回话；无权限会记录失败，不能假装执行。</p>
      <p className="text-xs leading-relaxed opacity-80">开启后，Muse 推理会读取当前任务、近期成员发言和已确认的活动原话作为背景，不会把信息发给其他成员账号或外部系统。活动记录持久保存。</p>
      {!autonomy.available&&<p role="alert" className="text-sm text-[var(--danger-ink)]">当前浏览器无法建立安全的活动会话，AI 自由发挥不可用。</p>}
      {autonomy.state.isError&&<p role="alert" className="break-all text-sm text-[var(--danger-ink)]">读取设置失败：{String(autonomy.state.error)}</p>}
      <label className="flex items-center gap-3 text-sm font-bold"><input type="checkbox" checked={enabled} disabled={!server||saving} onChange={e=>setEnabled(e.target.checked)}/>开启 AI 自由发挥</label>
      <label className="flex flex-wrap items-center gap-2 text-sm">每 <input aria-label="触发间隔（分钟）" type="number" {...FIELDS.setAutonomySettings.intervalMinutes} className="w-24 rounded-lg border border-[var(--control-border)] bg-[var(--input)] px-3 py-2" value={minutes||""} onChange={e=>setMinutes(Number(e.target.value))} disabled={saving||!server}/> 分钟一次</label>
      <div className="flex flex-wrap items-center gap-2"><button type="button" className="rounded-full bg-[#1f2d38] px-4 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={!server||saving||!Number.isInteger(minutes)||minutes<1||minutes>120||(minutes===server.intervalMinutes&&enabled===server.enabled)} onClick={async()=>{
        setSaving(true);setError("");try{await api.setAutonomySettings({enabled,intervalMinutes:minutes});await autonomy.state.refetch();void calendar.refetch();}catch(e){setError(String(e));}finally{setSaving(false);}
      }}>{saving?"正在保存…":"保存设置"}</button>
      <span role="status" className="text-xs opacity-80">{!server?"正在读取设置":server.enabled?(server.busy?"已有一位成员活动中":("已开启 · 下次 "+new Date(server.nextAt).toLocaleTimeString())):"当前关闭"}</span></div>
      {error&&<p role="alert" className="break-all text-sm text-[var(--danger-ink)]">{error}</p>}
    </section>
    <section className="space-y-3">
      <h3 className="font-black">活动日历</h3>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className="min-w-0">日期<input aria-label="活动日期" type="date" className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--control-border)] bg-[var(--input)] p-2" value={day} onChange={e=>setDay(e.target.value)}/></label>
        <label className="min-w-0">成员<select aria-label="活动成员" className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--control-border)] bg-[var(--input)] p-2" value={member} onChange={e=>setMember(e.target.value)}><option value="">全部成员</option><option value="0">安静</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      </div>
      {calendar.isError?<p role="alert" className="break-all text-sm text-[var(--danger-ink)]">日历读取失败：{String(calendar.error)}</p>:calendar.isPending?<p className="text-sm">加载中…</p>:calendar.data?.activities.length===0?<p className="rounded-xl bg-[var(--surface-alt)] p-3 text-sm">这一天没有活动记录。</p>:null}
      {calendar.data?.limited&&<p className="text-xs opacity-80">仅显示最新 100 条，请按成员缩小范围。</p>}
      {calendar.data?.activities.map(row=><article key={row.id} className="min-w-0 break-words rounded-xl bg-[var(--surface-alt)] p-3 text-sm" data-autonomy-activity={row.status}>
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{row.memberName}</strong><span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs">{states[row.status]}</span></div>
        <p className="mt-1 text-xs opacity-80">{new Date(row.at).toLocaleString()} · {sources[row.source]} · {row.role||"—"}</p>
        <p className="mt-2 font-semibold">{row.action}</p>
        <p className="text-xs opacity-80">{[mapNames[row.mapId]||row.mapId,row.target].filter(Boolean).join(" · ")||"地点未记录"}</p>
        {row.speech&&<p className="mt-2 whitespace-pre-wrap break-words">“{row.speech}”</p>}
        {row.proposedSpeech&&<p className="mt-2 text-xs opacity-75">AI 原拟发言（未确认说出）：{row.proposedSpeech}</p>}
        <p className="mt-2 text-xs opacity-80">{row.detail}</p>
      </article>)}
    </section>
  </div>;
}
