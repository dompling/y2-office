import {createContext,useContext,useEffect,useRef,useState} from "react";
import {actionFields} from "@hatch/space-sdk/fields" with {type:"macro"};
import type {Actions} from "../../../../server/src/actions";

const FIELDS=actionFields<typeof Actions>();
import type {Asset,PolyCredit,PolyRow} from "../../../../server/src/world/assets";
import type {Vec3} from "../domain/blueprint";

// Type imports only: the browser neither imports the HTTP adapter nor receives the token.
export interface PolyApi{
  searchPolyFurniture(args:{keyword:string;page:number}):Promise<{rows:PolyRow[];hasMore:boolean}>;
  previewPolyFurniture(args:{id:string}):Promise<{image:string}>;
  importPolyFurniture(args:{id:string}):Promise<{credit:PolyCredit;mesh:string;size:Vec3;faces:number;rescaled:boolean}>;
}
export const PolyApiContext=createContext<Partial<PolyApi>|undefined>(undefined);
const errorText=(e:unknown)=>e instanceof Error?e.message:"请求失败，请重试。";
export function PolyStorePanel({choose,close}:{choose:(a:Asset)=>void;close:()=>void}){
  const api=useContext(PolyApiContext),seq=useRef(0),previewSeq=useRef(0);
  const [input,type]=useState(""),[keyword,setKeyword]=useState(""),[page,setPage]=useState(0);
  const [rows,list]=useState<PolyRow[]>([]),[selected,select]=useState<PolyRow>(),[more,setMore]=useState(false);
  const [busy,setBusy]=useState<""|"search"|"import">(""),[error,setError]=useState("");
  const [image,setImage]=useState(""),[previewNote,note]=useState("");
  async function browse(term:string,p:number){
    const serial=++seq.current;++previewSeq.current;
    list([]);select(undefined);setMore(false);setError("");setBusy("search");setKeyword(term);setPage(p);
    try{
      if(!api?.searchPolyFurniture)throw Error("当前环境未连接模型商店。没有在线搜索结果；仍可使用内置家具。");
      const found=await api.searchPolyFurniture({keyword:term,page:p});
      if(serial!==seq.current)return;
      list(found.rows);setMore(found.hasMore);select(found.rows[0]);
    }catch(e){if(seq.current===serial)setError(errorText(e));}
    finally{if(seq.current===serial)setBusy("");}
  }
  useEffect(()=>{void browse("",0);return ()=>{++seq.current;++previewSeq.current;};},[api]);
  useEffect(()=>{
    const serial=++previewSeq.current;
    setImage("");note(selected?"正在获取官方预览…":"");
    if(selected){
      if(!api?.previewPolyFurniture){note("当前环境不能加载预览");return;}
      void api.previewPolyFurniture({id:selected.id}).then(r=>{
        if(serial===previewSeq.current){setImage(r.image);note("");}
      }).catch(e=>{if(serial===previewSeq.current)note(errorText(e));});
    }
    return ()=>{++previewSeq.current;};
  },[api,selected]);
  async function take(){
    if(!selected||busy)return;
    const serial=++seq.current;setBusy("import");setError("");
    try{
      if(!api?.importPolyFurniture)throw Error("此环境没有模型导入服务");
      const a=await api.importPolyFurniture({id:selected.id});
      if(serial!==seq.current)return;
      choose({id:"local-poly-"+a.credit.id,version:1,source:"local",size:a.size,mesh:a.mesh,poly:a.credit});
    }catch(e){if(serial===seq.current)setError(errorText(e));}
    finally{if(serial===seq.current)setBusy("");}
  }
  const blocked=selected&&(selected.animated?"暂不支持动画模型":selected.triangles>10000?"超过 10000 面，不能导入":"");
  return <section className="poly-shop" aria-label="Poly Pizza 模型商店">
    <style>{`
.poly-shop{--ink:#123d3a;--muted:#465f59;--paper:#fffdf7;--line:#ccd9ca;overflow:auto;min-height:0;max-width:100%;padding:4px;color:var(--ink);font:15px/1.45 system-ui,sans-serif}.poly-shop *{box-sizing:border-box}.poly-shop .shop-banner{display:flex;align-items:start;gap:12px;padding:clamp(14px,3vw,25px);border-radius:17px;background:#173f3d;color:#fff9e9}.shop-banner>div{flex:1}.shop-banner small{color:#f3c68e;letter-spacing:.12em}.shop-banner h2{font-size:clamp(21px,3vw,31px);margin:3px 0}.shop-banner p{margin:0;color:#e5e9dd}.poly-shop form{display:flex;gap:8px;align-items:stretch;margin:14px 0}.poly-shop input{width:0;min-width:0;flex:1;padding:9px 12px;color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:10px}.y2-workshop .poly-shop button{min-height:44px;cursor:pointer}.poly-shop .shop-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:14px}.poly-shop .shop-results{display:flex;align-content:start;align-items:stretch;flex-direction:column;gap:6px}.poly-shop .shop-results button{text-align:left;overflow-wrap:anywhere}.shop-results b,.shop-results small{display:block}.poly-shop .shop-detail,.poly-shop .shop-state{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:14px;overflow-wrap:anywhere}.shop-detail figure{margin:0;min-height:110px;display:grid;place-items:center;border-radius:11px;background:#e8ede4}.shop-detail img{display:block;max-width:100%;height:clamp(120px,22vh,190px);object-fit:contain}.shop-detail h3{font-size:20px;line-height:1.2;margin:14px 0 4px}.shop-detail p{margin:5px 0 10px}.shop-detail a,.poly-shop footer a{color:#155e53;text-decoration:underline}.shop-detail .primary{width:100%}.poly-shop .shop-status{color:#882f18;background:#fff0e6;border:1px solid #d9ad90;border-radius:10px;padding:10px}.poly-shop nav{margin:12px 0}.poly-shop footer{border-top:1px solid var(--line);margin-top:14px;padding:10px 0;color:var(--muted)}@media(max-width:600px){.poly-shop .shop-grid{grid-template-columns:1fr}.poly-shop .shop-results{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-height:190px;overflow:auto}.shop-banner p{font-size:13px}.poly-shop .shop-banner{flex-wrap:nowrap}.shop-detail figure{min-height:80px}.shop-detail img{height:106px}}
`.trim()}</style>
    <div className="shop-banner"><div><small>Y2 WORKSHOP · MODEL LIBRARY</small><h2>Poly Pizza 模型商店</h2><p>从家具与装饰开始，为你的空间添一件新物品。</p></div>
      <button onClick={close} aria-label="返回免费家具">返回目录</button></div>
    <form onSubmit={e=>{e.preventDefault();if(!busy)void browse(input.trim(),0);}}>
      <input aria-label="搜索 Poly 模型" placeholder="搜索模型，如 chair、lamp" {...FIELDS.searchPolyFurniture.keyword} value={input} onChange={e=>type(e.target.value)}/>
      <button className="primary" disabled={!!busy}>搜索</button></form>
    {error&&<p className="shop-status" role="alert">{error}</p>}
    {busy==="search"&&<p role="status">正在从 Poly Pizza 查询…</p>}
    {!busy&&!error&&!rows.length&&<p className="shop-state" role="status">本页没有符合条件的免费 CC0 模型。试试英文名称或翻页。</p>}
    {rows.length>0&&<div className="shop-grid"><div className="shop-results" aria-label="搜索结果">{rows.map(r=>
      <button key={r.id} type="button" disabled={busy==="import"} aria-pressed={r.id===selected?.id} onClick={()=>{setError("");select(r);}}><b>{r.title}</b><small>{r.author} · {r.triangles.toLocaleString()} 面</small></button>)}</div>
      {selected&&<article className="shop-detail" aria-label="模型详情"><figure>{image?<img alt={selected.title+" 官方预览"} src={image}/>:<small>{previewNote}</small>}</figure>
        <h3>{selected.title}</h3><p>{selected.author} · {selected.licence} · {selected.triangles.toLocaleString()} 面 · <a href={selected.url} target="_blank" rel="noopener noreferrer">原作 ↗</a></p>
        <button className="primary" disabled={!!busy||!!blocked} onClick={()=>void take()}>{busy==="import"?"校验并转换中…":blocked||"导入并摆放"}</button></article>}</div>}
    {(page>0||more)&&<nav aria-label="商店翻页"><button disabled={!!busy||page===0} onClick={()=>void browse(keyword,page-1)}>上一页</button>
      <span>第 {page+1} 页</span><button disabled={!!busy||!more} onClick={()=>void browse(keyword,page+1)}>下一页</button></nav>}
    <footer><b>只收录免费 CC0。</b> 导入支持 2 MiB、1 万面以内的静态无贴图 GLB。保留形状、近似色和署名；超 3 米等比缩小。摆放后请保存到本机蓝图。
      <br/><a href="https://poly.pizza/explore/Furniture-and-Decor" target="_blank" rel="noopener noreferrer">浏览 Poly Pizza 官网 ↗</a>（官网可能含付费作品，不会自动导入）</footer>
  </section>;
}
