import {PolyStorePanel} from "./PolyStore";
import {studioSizes} from "../../../../server/src/world/dimensions";
import {kitSeats} from "../runtime/seats";
import {useEffect,useRef,useState} from "react";
import * as T from "three";
import type {Asset} from "../domain/assets";
import {validShelf} from "../domain/assets";
import {assetName,catalog,shelf} from "./catalog";
import {createPiece} from "./model";
import {importStatic,MAX_GLB} from "./import";

function Thumbnail({asset}:{asset:Asset}){
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const c=canvas.current!;
    // A shared 2D projection avoids allocating a new WebGL context per choice.
    const ctx=c.getContext("2d")!;
    ctx.clearRect(0,0,c.width,c.height);
    const model=createPiece(asset);
    const scale=108/Math.max(...asset.size)*1000;
    const triangles:{z:number;color:string;points:T.Vector3[]}[]=[];
    model.group.updateMatrixWorld();
    model.group.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      const g=obj.geometry as T.BufferGeometry;
      const a=g.getAttribute("position"),color=g.getAttribute("color");
      for(let i=0;i<(g.index?.count??a.count);i+=3){
        const index=(j:number)=>g.index?.getX(j)??j;
        const points=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(a,index(i+j))
          .applyMatrix4(obj.matrixWorld).add(new T.Vector3(0,-asset.size[1]/2000,0))
          .applyEuler(new T.Euler(.38,-.62,0,"YXZ")));
        const shade=color?new T.Color(color.getX(index(i)),color.getY(index(i)),color.getZ(index(i))):new T.Color(0xbb855b);
        const n=new T.Triangle(points[0]!,points[1]!,points[2]!).getNormal(new T.Vector3());
        triangles.push({z:points.reduce((s,p)=>s+p.z,0),points,color:shade.multiplyScalar(.55+.45*Math.abs(n.y)).getStyle()});
      }
    });
    for(const t of triangles.sort((a,b)=>a.z-b.z)){
      ctx.beginPath();ctx.fillStyle=t.color;
      t.points.forEach((p,i)=>i?ctx.lineTo(96+scale*p.x,80-scale*p.y):ctx.moveTo(96+scale*p.x,80-scale*p.y));
      ctx.closePath();ctx.fill();
    }
    model.dispose();
  },[asset]);
  return <canvas ref={canvas} width={192} height={160} style={{flex:"none",height:160,width:192}} aria-label="模型预览"/>;
}
export function Library({choose,close,assets}:{choose:(asset:Asset)=>void;close:()=>void;assets:Asset[]}){
  const [shop,setShop]=useState(false);
  const [query,setQuery]=useState(""),[error,setError]=useState("");
  const [current,setCurrent]=useState<Asset>(catalog[0]!.asset);
  const [dimensions,setDimensions]=useState([900,1800,350,5,24]);
  const valid=current.source!=="shelf"||validShelf(current);
  const builtins=["day-bed","bedside-lamp"].map(id=>{
    const asset:Asset={id,source:"studio",version:1,size:studioSizes[id]!};
    return {asset,name:assetName(asset)};
  });
  const options=[...builtins,...catalog,...assets.filter(a=>a.source==="local"||a.source==="shelf").map(a=>({asset:a,name:assetName(a)}))];
  if(shop)return <PolyStorePanel close={()=>setShop(false)} choose={choose}/>;
  return <section aria-label="家具目录" style={{overflow:"auto"}}>
    <header><strong style={{marginRight:"auto"}}>免费家具 · {options.length} 件</strong>
      <button onClick={()=>setShop(true)}>Poly Pizza 模型商店</button>
      <button onClick={close}>返回画布</button></header>
    <nav style={{margin:"10px 0"}}>
      <input type="search" placeholder="搜索家具" aria-label="搜索家具" value={query}
        style={{background:"white",padding:8,width:132}} onChange={e=>setQuery(e.target.value)}/>
      <button onClick={()=>{setCurrent(shelf(...dimensions as [number,number,number,number,number]));setError("");}}>自制书柜</button>
      <label>导入 GLB
        <input type="file" aria-label="导入 GLB" accept=".glb" style={{display:"block",maxWidth:200}} onChange={async e=>{
          const file=e.target.files?.[0];e.target.value="";if(!file)return;
          try{
            if(file.size>MAX_GLB)throw Error("文件不能超过 2 MB");
            setCurrent(importStatic(await file.arrayBuffer(),"local-"+crypto.randomUUID()));setError("");
          }catch{setError("导入失败，请使用 2 MB 内已应用变换的无贴图单网格 GLB，最多一万面。");}
        }}/>
      </label>
    </nav>
    {error&&<p role="alert">{error}</p>}
    <nav>{options.filter(o=>o.name.includes(query.trim())).map(o=>
      <button key={o.asset.id} aria-pressed={o.asset.id===current.id} onClick={()=>{setCurrent(o.asset);setError("");}}>{o.name}</button>)}</nav>
    {current.source==="shelf"&&<nav style={{marginTop:10}}>{["宽度","高度","深度","格数","板厚"].map((label,i)=>
      <label key={label}>{label}<input aria-label={label} type="number" value={dimensions[i]} style={{width:72,background:"white",padding:5}}
        onChange={e=>{
          const next=dimensions.slice();next[i]=Number(e.target.value);
          setDimensions(next);setCurrent(shelf(...next as [number,number,number,number,number]));
        }}/></label>)}</nav>}
    <nav style={{marginTop:12}}>
      {valid?<Thumbnail asset={current}/>:<p role="alert">请检查尺寸和层板间距，每格净高至少 100 毫米。</p>}
      <div><strong>{assetName(current)} · {current.size.join(" × ")} mm</strong>
        <p>{current.source==="kenney"?"Kenney · Furniture Kit · CC0 1.0":current.source==="local"?current.poly?<a href={current.poly.url} target="_blank" rel="noopener noreferrer">{current.poly.author} · CC0 1.0 · 模型来源 ↗</a>:"本机静态模型 · 请确认使用权":current.source==="studio"?"Y2 原创":"自制书柜"} · {current.id==="day-bed"?"可睡眠":current.id==="bedside-lamp"?"夜间照明":kitSeats(current.id).length?kitSeats(current.id).length+" 个坐位":"仅陈设"}</p>
        <button disabled={!valid} className="primary" onClick={()=>choose(current)}>选好去摆放</button></div>
    </nav>
    <small>模型放入房间后随蓝图保存。导入仅保留形状和尺寸，不保留材质及动画。</small>
  </section>;
}
