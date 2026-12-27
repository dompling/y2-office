import {useEffect,useRef,useState} from "react";
import type {Grant,drawing} from "../../../../server/src/world/sharing";

const members=["多啦A","Hana","Ziggy","恒恒的 Muse"] as const;
type Member=typeof members[number];
export type SharingApi={
  inspectWorldAccess:(r:{member:Member})=>Promise<Grant>;
  setWorldAccess:(r:{member:Member;base:number;version:number})=>Promise<Grant>;
  visitWorld:(r:Record<string,never>)=>Promise<{drawing:string}>;
};
export function Sharing({api,target}:{api:SharingApi;target:number}){
  const [member,choose]=useState<Member>(members[0]);
  const [grant,set]=useState<Grant>(),[busy,wait]=useState(false),[error,warn]=useState("");
  async function run(version?:number){
    wait(true);warn("");
    try{
      set(version===undefined?await api.inspectWorldAccess({member}):
        await api.setWorldAccess({member,base:grant!.epoch,version}));
    }catch{set(undefined);warn("权限未确认，请重新查询");}
    finally{wait(false);}
  }
  return <details>
    <summary>私有分享 · 只读平面图</summary>
    <p>仅分享所选云端修订的尺寸、墙线和家具轮廓。撤销会阻止后续读取，无法收回已看到的内容。</p>
    <nav>
      <select aria-label="分享成员" disabled={busy} value={member} onChange={e=>{
        choose(e.target.value as Member);set(undefined);warn("");
      }}>{members.map(m=><option key={m}>{m}</option>)}</select>
      <button disabled={busy} onClick={()=>run()}>查询权限</button>
      {grant&&<>
        <span>{grant.version?"已授权 v"+grant.version:"未授权"}</span>
        <button disabled={busy||!Number.isInteger(target)||target<1||target===grant.version}
          onClick={()=>run(target)}>确认分享 v{target} 给{member}</button>
        {!!grant.version&&<button disabled={busy} onClick={()=>run(0)}>撤销访问</button>}
      </>}
    </nav>{error}
  </details>;
}
export function GuestView({api}:{api:Pick<SharingApi,"visitWorld">}){
  const [view,set]=useState<ReturnType<typeof drawing>>(),[status,note]=useState("");
  const generation=useRef(0);
  useEffect(()=>{
    function hide(){
      if(document.hidden){generation.current++;set(undefined);note("");}
    }
    document.addEventListener("visibilitychange",hide);
    return ()=>{generation.current++;document.removeEventListener("visibilitychange",hide);};
  },[]);
  async function open(){
    const ticket=++generation.current;
    note("读取中");
    try{
      const result=await api.visitWorld({});
      if(ticket!==generation.current||document.hidden)return;
      set(JSON.parse(result.drawing));note("");
    }
    catch{if(ticket===generation.current){set(undefined);note("暂无可用的共享平面图");}}
  }
  return <div>
    <button disabled={status==="读取中"} onClick={()=>view?set(undefined):open()}>
      {view?"关闭平面图":"查看受邀平面图"}</button>
    <small>{status}</small>
    {view?.levels.map((level,i)=><svg key={i} aria-label={i+1+"F 只读平面图"}
      style={{width:"100%",background:"#faf4e5"}} viewBox={`-100 -100 ${view.width+200} ${view.depth+200}`}>
      {level.walls.map(([a,b],j)=><line key={j} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#29493e" strokeWidth={120}/>)}
      {level.items.map(({at,width,depth,yaw},j)=><rect key={j} transform={`translate(${at.join(" ")}) rotate(${yaw})`}
        x={-width/2} y={-depth/2} width={width} height={depth} fill="#bc845c"/>)}
    </svg>)}
  </div>;
}
