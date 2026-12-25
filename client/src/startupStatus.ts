/** Only the very first visit uses the full-screen document shell. Map
 * changes and individual assets keep the in-world loading indicator.
 * Hosts that replace index.html still use the established React UI. */
export type StartupBytes={loaded:number;total:number};
export function showStartup(stage:string,detail:string,bytes?:StartupBytes) {
  const shell=document.getElementById("y2-startup");
  if(!shell||shell.hidden)return;
  const s=shell.querySelector("[data-boot-stage]"),d=shell.querySelector("[data-boot-detail]");
  if(s&&s.textContent!==stage)s.textContent=stage;
  if(d&&d.textContent!==detail)d.textContent=detail;
  const bar=shell.querySelector<HTMLProgressElement>("[data-boot-progress]");
  if(bar){
    const valid=!!bytes&&Number.isFinite(bytes.loaded)&&Number.isFinite(bytes.total)&&bytes.total>0&&bytes.loaded>=0&&bytes.loaded<=bytes.total;
    bar.hidden=!valid;
    if(valid){bar.max=bytes.total;bar.value=bytes.loaded;}
    else bar.removeAttribute("value");
  }
}
export function finishStartup(reason:"playable"|"application-error") {
  const shell=document.getElementById("y2-startup");
  if(shell){shell.dataset.bootResult=reason;shell.hidden=true;}
}

export function describeAsset(state:{id:string;phase:string;cacheHit?:boolean;transfer?:{kind:"http"|"module";loaded:number;total:number|null;elapsedMs:number}}) {
  const t=state.transfer,f=(n:number)=>n>=1048576?(n/1048576).toFixed(2)+" MiB":Math.round(n/1024)+" KiB";
  if(state.phase==="failed")return {detail:state.id+" · 资源获取失败；连接恢复后可重试",bytes:undefined};
  if(state.phase==="ready")return {detail:state.id+(state.cacheHit?" · 已校验缓存":" · 已校验并解析"),bytes:undefined};
  if(state.phase==="decoding")return {detail:state.id+" · "+(state.cacheHit?"缓存已校验，":"")+"正在准备模型与贴图",bytes:undefined};
  if(state.phase==="fetching"&&t?.kind==="http"){
    const valid=t.total!==null&&t.total>0&&t.loaded<=t.total;
    const rate=t.elapsedMs>=1000&&t.loaded>0?t.loaded/(t.elapsedMs/1000):0;
    const eta=valid&&rate>0?" · 预计 "+Math.ceil((t.total!-t.loaded)/rate)+" 秒":"";
    return {detail:state.id+" · 已读取 "+f(t.loaded)+(valid?" / "+f(t.total!):" · 总量未知")+(rate?" · "+f(rate)+"/s":"")+eta,
      bytes:valid?{loaded:t.loaded,total:t.total!}:undefined};
  }
  return {detail:state.id+" · "+(t?.kind==="module"?"请求内置资源，传输大小未知":"等待资源"),bytes:undefined};
}

/** Plan sizes are the generator's actual compressed resource file sizes.
 * They are NOT promised network transfer/decoded GPU bytes. The native
 * browser may serve ordinary HTTP or JS cache without exposing that fact.
 * Only integrity-checked cache records count as reused; unknown plans
 * retain unknown byte totals. */
export class StartupPackageLedger {
  private plan=new Map<string,number|undefined>();
  private completed=new Map<string,"memory"|"persistent"|"read">();
  constructor(resources:readonly {id:string;bytes?:number}[]){
    for(const r of resources)this.plan.set(r.id,r.bytes);
  }
  note(status:{id:string;phase:string;cacheSource?:"memory"|"persistent"}){
    if(status.phase==="ready"&&this.plan.has(status.id)&&!this.completed.has(status.id))this.completed.set(status.id,status.cacheSource??"read");
  }
  snapshot(){
    const counts={memory:0,persistent:0,read:0,pending:0};
    const totals:{memory:number|null;persistent:number|null;read:number|null;pending:number|null}={memory:0,persistent:0,read:0,pending:0};
    for(const [id,n] of this.plan){
      const category=this.completed.get(id)??"pending";counts[category]++;
      const prev=totals[category];totals[category]=prev===null||n===undefined?null:prev+n;
    }
    return {total:this.plan.size,verified:this.completed.size,counts,totals};
  }
  text(){
    const s=this.snapshot(),sum=(a:number|null,b:number|null)=>a===null||b===null?null:a+b,
      fmt=(n:number|null)=>n===null?"大小未知":(n/1048576).toFixed(2)+" MiB";
    return `资源包 ${s.verified}/${s.total} 已校验解析 · 缓存复用 ${s.counts.memory+s.counts.persistent} 包（${fmt(sum(s.totals.memory,s.totals.persistent))}） · 本次读取 ${s.counts.read} 包（${fmt(s.totals.read)}） · 待确认 ${s.counts.pending} 包（${fmt(s.totals.pending)}）。包体大小不是网络实传字节。`;
  }
}

/** Only a real covering document shell may suppress its invisible startup
 * preview. Actual playable submission, fallback/error UI, and ordinary
 * scene/map rendering must never be hidden behind this optimization. */
export function deferCoveredStartupDraw(worldActive:boolean,worldPlayable:boolean,shellVisible:boolean,mapPrepared:boolean,controlledReady:boolean){
  return worldActive&&!worldPlayable&&shellVisible&&!(mapPrepared&&controlledReady);
}
