import {useEffect,useRef,useState} from "react";
import {noticeDuration,type Notice} from "./noticeQueue";
export function NoticeCard({notice,hidden,onDismiss}:{notice:Notice;hidden:boolean;onDismiss:(id:number)=>void}){
  const [expanded,setExpanded]=useState(false),[focused,setFocused]=useState(false),[hovered,setHovered]=useState(false),[copyStatus,setCopyStatus]=useState<"idle"|"success"|"failed">("idle");
  const remaining=useRef(noticeDuration(notice.text));
  const long=Array.from(notice.text).length>70||/\n/.test(notice.text);
  const paused=hidden||expanded||focused||hovered;
  useEffect(()=>{
    if(paused)return;
    const started=performance.now();
    const timer=window.setTimeout(()=>onDismiss(notice.id),remaining.current);
    return ()=>{window.clearTimeout(timer);remaining.current=Math.max(0,remaining.current-(performance.now()-started));};
  },[notice.id,onDismiss,paused]);
  return <div hidden={hidden} className="office-toast-host" aria-hidden={hidden||undefined}>
    <section className="office-toast-card toast-in" data-office-toast="" data-notice-id={notice.id}
      onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
      onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
      <div role={notice.kind==="error"?"alert":"status"} className="office-toast-copy">
        <span aria-hidden="true" className={notice.kind==="error"?"text-[var(--danger-ink)]":"text-[var(--mint)]"}>{notice.kind==="error"?"!":"✓"}</span>
        <div className="min-w-0">
          <div data-toast-text="" data-office-toast-control={expanded?"":undefined} className={"office-toast-text "+(long&&!expanded?"office-toast-summary":"")}
            tabIndex={expanded?0:undefined}>{notice.text}</div>
          {notice.count>1&&<div className="text-xs text-[var(--dim)]">重复 {notice.count} 次</div>}
          {notice.omitted>0&&<div className="text-xs text-[var(--dim)]">另有 {notice.omitted} 条普通通知已合并</div>}
        </div>
      </div>
      <button type="button" data-office-toast-control="" aria-label="关闭通知" className="office-toast-close" onClick={()=>onDismiss(notice.id)}>×</button>
      {long&&<div className="office-toast-actions">
        <button type="button" data-office-toast-control="" aria-label={expanded?"收起通知全文":"查看通知全文"} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"收起":"全文"}</button>
        {expanded&&<button type="button" data-office-toast-control="" onClick={()=>{if(!navigator.clipboard){setCopyStatus("failed");return;}void navigator.clipboard.writeText(notice.text).then(()=>setCopyStatus("success"),()=>setCopyStatus("failed"));}}>{copyStatus==="success"?"已复制":"复制"}</button>}
        {copyStatus==="failed"&&<span role="status" className="text-xs text-[var(--danger-ink)]">复制不可用，请选择原文</span>}
      </div>}
    </section>
  </div>;
}
