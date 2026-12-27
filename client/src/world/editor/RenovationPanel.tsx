import {FinishPanel} from "./FinishPanel";
import {Library} from "../furniture/Library";
import type {Asset} from "../domain/assets";
import {divide,removeDivider} from "./construction";
import * as T from "three";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {type Command} from "../domain/draft";
import type {Point,Blueprint} from "../domain/blueprint";
import {buildScene} from "./view";
import {finishDeck} from "../life/interior";
import {assetName,furnish} from "../furniture/catalog";
import {inspect,movePiece,previewChange} from "./placementPreview";

export function Renovate({base,apply,close,initial,inLife=false}:{base:{blueprint:Blueprint;revision:number};
  inLife?:boolean;apply:(op:Command[]|"undo")=>void;close:()=>void;initial:number}){
  const [floor,level]=useState(initial),[id,pick]=useState(""),[error,warn]=useState("");
  const [pending,stage]=useState<ReturnType<typeof previewChange>>();
  const [count,commits]=useState(0);
  const canvas=useRef<HTMLCanvasElement>(null);
  const l=base.blueprint.levels[floor]!,item=l.items.find(i=>i.id===id);
  const [styling,style]=useState(false),[label,describe]=useState("");
  const [library,open]=useState(false),[tool,setTool]=useState<"move"|"place"|"divide"|"remove">("move");
  const [asset,choose]=useState<Asset>(),[yaw,rotate]=useState(0),[door,autoDoor]=useState(true);
  const [start,begin]=useState<Point>();
  const cursor=useRef({tool,asset,yaw,door,start,styling});
  const mark=useRef<((at?:Point)=>void)|undefined>(undefined);
  useLayoutEffect(()=>{
    cursor.current={tool,asset,yaw,door,start,styling};mark.current?.(start);
  },[tool,asset,yaw,door,start,styling]);
  function mode(next:typeof tool){
    style(false);describe("");setTool(next);pick("");warn("");begin(undefined);rotate(0);
  }
  function attempt(fn:()=>void){
    try{warn("");fn();}catch(e){warn(e instanceof Error?e.message:"无法更新");}
  }
  // Keep the GL renderer for this canvas across preview, discard, apply and undo.
  const engine=useRef<T.WebGLRenderer|undefined>(undefined);
  useEffect(()=>{
    if(library)return;
    const el=canvas.current!;
    let clean:(()=>void)|undefined;
    attempt(()=>{
      const v=pending?.preview??inspect(base);
      const renderer=engine.current??=new T.WebGLRenderer({canvas:el,antialias:true});
      const model=buildScene(v,v.outlines![0]!);
      model.cutaway(floor);
      const release=finishDeck(model.scene,v);
      const {x1:w,z1:d}=v.parcel.bounds;
      const camera=new T.OrthographicCamera(-1,1,1,-1,.1,100);
      camera.position.set(w/2,30+3*floor,d/2+12);camera.lookAt(w/2,3*floor,d/2);
      const objects=model.scene.children.filter(o=>o.visible&&o.userData.item);
      let drag:T.Object3D|undefined,origin:T.Vector3|undefined,anchor:T.Vector3|undefined;
      const selection=new T.BoxHelper(new T.Group(),0xff8231);
      selection.visible=false;model.scene.add(selection);
      function render(){renderer.render(model.scene,camera);}
      function resize(){
        const width=el.clientWidth||1,height=el.clientHeight||1,aspect=width/height;
        const half=Math.max(d+1,(w+1)/aspect)/2;
        camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(width,height,false);render();
      }
      const observer=new ResizeObserver(resize);observer.observe(el);resize();
      const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),-floor*3);
      function ground(e:PointerEvent){
        const r=el.getBoundingClientRect();
        ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
        return ray.ray.intersectPlane(plane,new T.Vector3())!;
      }
      const dot=new T.Mesh(new T.SphereGeometry(.15,10,6),new T.MeshBasicMaterial({color:0xff7733,depthTest:false}));
      dot.renderOrder=100;dot.visible=false;model.scene.add(dot);
      mark.current=at=>{
        if(!at&&!dot.visible)return;
        dot.visible=!!at;
        if(at)dot.position.set(at[0]/1000,floor*3+.35,at[1]/1000);
        render();
      };
      mark.current(cursor.current.start);
      let tap:{pointer:number;x:number;y:number}|undefined;
      el.onpointerdown=e=>{
        if(cursor.current.styling)return;
        if(!e.isPrimary||e.button!==0){tap=undefined;return;}
        if(!pending&&cursor.current.tool!=="move"){
          tap={pointer:e.pointerId,x:e.clientX,y:e.clientY};
          el.setPointerCapture(e.pointerId);return;
        }
        if(drag||pending)return;
        anchor=ground(e);
        let hit=ray.intersectObjects(objects,true)[0]?.object;
        while(hit&&!hit.userData.item)hit=hit.parent??undefined;
        if(!hit)return;
        drag=hit;origin=hit.position.clone();
        el.setPointerCapture(e.pointerId);pick(hit.userData.item);warn("");
        selection.visible=true;selection.setFromObject(hit);render();
      };
      el.onpointermove=e=>{
        if(!drag||!anchor||!origin||!el.hasPointerCapture(e.pointerId))return;
        const next=ground(e).sub(anchor).add(origin);
        const x=Math.round(next.x*4)/4,z=Math.round(next.z*4)/4;
        if(drag.position.x===x&&drag.position.z===z)return;
        drag.position.set(x,origin.y,z);
        selection.setFromObject(drag);render();
      };
      function reset(){
        tap=undefined;
        if(!drag)return;
        if(origin)drag.position.copy(origin);
        selection.visible=false;drag=undefined;render();
      }
      el.onpointercancel=el.onlostpointercapture=reset;
      el.onpointerup=e=>{
        if(tap?.pointer===e.pointerId){
          const down=tap;tap=undefined;
          if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>9)return;
          const p=ground(e),c=cursor.current;
          const grid=c.tool==="place"?250:c.tool==="remove"?1:500;
          const at:Point=[p.x,p.z].map(n=>Math.round(n*1000/grid)*grid) as Point;
          attempt(()=>{
            let commands:Command[];
            if(c.tool==="divide"){
              if(!c.start){begin(at);return;}
              commands=divide(l,c.start,at,c.door);
            }else if(c.tool==="remove")commands=removeDivider(l,at);
            else if(c.tool==="place"&&c.asset)commands=furnish(base.blueprint,l,c.asset,at,c.yaw);
            else return;
            stage(previewChange(base,commands));begin(undefined);
          });
          return;
        }
        if(!drag||!origin||!el.hasPointerCapture(e.pointerId))return;
        const key=drag.userData.item,changed=!origin.equals(drag.position);
        const at:Point=[drag.position.x*1000,drag.position.z*1000];
        reset();
        if(changed)attempt(()=>stage(movePiece(base,floor,key,at)));
      };
      clean=()=>{
        observer.disconnect();el.onpointerdown=el.onpointermove=el.onpointerup=null;
        el.onpointercancel=el.onlostpointercapture=null;
        mark.current=undefined;dot.geometry.dispose();dot.material.dispose();
        selection.dispose();release();model.dispose();renderer.renderLists.dispose();
      };
    });
    return ()=>clean?.();
  },[base,floor,pending,library]);
  // On unmount, release scene geometry and textures before disposing the renderer.
  useEffect(()=>()=>{
    engine.current?.dispose();engine.current=undefined;
  },[library]);
  if(library)return <Library assets={base.blueprint.assets} close={()=>open(false)}
    choose={a=>{mode("place");choose(a);open(false);}}/>;
  const help=tool==="divide"?(start?"橙点为起点，点对面墙完成隔断":"依次点两面墙，间隔 50 厘米，自动对齐"):
    tool==="remove"?"点选内隔墙，预览会同时拆掉墙上门窗":
    tool==="place"&&asset?assetName(asset)+" · 点地面预览，每格 25 厘米":"拖动家具预览位置，轻点选择后可旋转。每格 25 厘米。";
  return <>
    <header><strong style={{marginRight:"auto"}}>{inLife?"生活暂停 · ":""}三维装修 · 修订 {base.revision}</strong>
      <button onClick={close}>{inLife?"返回生活":"返回建造"}</button></header>
    {!styling&&<nav>{base.blueprint.levels.map((a,i)=><button key={a.id} disabled={!!pending} aria-pressed={i===floor}
      onClick={()=>{level(i);mode("move");}}>{i+1}F</button>)}
      <button disabled={!item||!!pending} onClick={()=>attempt(()=>stage(movePiece(base,floor,id,item!.at,true)))}>旋转 90°</button>
      <button disabled={!count||!!pending} onClick={()=>attempt(()=>{apply("undo");mode("move");commits(n=>n-1);})}>撤销装修</button>
      {["oak","walnut","stone","terracotta","slate"].map((finish,i)=><button key={finish} disabled={!!pending||l.floorFinish===finish}
        onClick={()=>{mode("move");attempt(()=>stage(previewChange(base,[{type:"finish",level:l.id,finish}])));}}>{["浅橡木","胡桃木","浅石灰","陶土砖","青石砖"][i]}</button>)}
    </nav>}
    {styling&&<div style={{display:pending?"none":"contents"}}><FinishPanel level={l} item={item} name={item?assetName(base.blueprint.assets.find(a=>a.id===item.asset)!):""}
      close={()=>{style(false);describe("");warn("");}} preview={(commands,title)=>attempt(()=>{
        stage(previewChange(base,commands));describe(title);
      })}/></div>}
    {!styling&&!pending&&<nav aria-label="三维工具">
      <button onClick={()=>{if(tool!=="move")mode("move");style(true);warn("");}}>墙纸与配色</button>
      <button aria-pressed={tool==="move"} onClick={()=>mode("move")}>移动家具</button>
      <button aria-pressed={tool==="place"} onClick={()=>open(true)}>添加家具</button>
      <button aria-pressed={tool==="divide"} onClick={()=>mode("divide")}>建隔墙</button>
      <button aria-pressed={tool==="remove"} onClick={()=>mode("remove")}>拆隔墙</button>
      {tool==="divide"&&<button aria-pressed={door} onClick={()=>autoDoor(!door)}>居中开门</button>}
      {tool==="place"&&<button onClick={()=>rotate((yaw+90)%360)}>朝向 {["↓","→","↑","←"][yaw/90]} ↻</button>}
      {tool!=="move"&&<button onClick={()=>mode("move")}>取消操作</button>}
    </nav>}
    <canvas ref={canvas} aria-label="拖动家具" style={{minHeight:300}}/>
    {error&&<span role="alert">{error}</span>}
    <nav>{item&&<strong>{assetName(base.blueprint.assets.find(a=>a.id===item.asset)!)}</strong>}
      {pending?<><small>{styling?label:tool==="remove"?"待拆除 · 隔墙及其门窗":tool==="divide"?(door?"待建 · 带门隔墙":"待建 · 隔墙"):
        tool==="place"&&asset?"待放置 · "+assetName(asset):"预览中"}</small><button className="primary" onClick={()=>attempt(()=>{apply(pending.commands);mode("move");stage(undefined);commits(n=>Math.min(40,n+1));})}>应用装修</button>
        <button onClick={()=>stage(undefined)}>放弃预览</button></>:!styling&&<small>{help}</small>}</nav>
  </>;
}
