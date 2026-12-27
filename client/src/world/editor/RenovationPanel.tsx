import * as T from "three";
import {useEffect,useRef,useState} from "react";
import {type Command} from "../domain/draft";
import type {Point,Blueprint} from "../domain/blueprint";
import {buildScene} from "./view";
import {finishDeck} from "../life/interior";
import {assetName} from "../furniture/catalog";
import {inspect,movePiece,previewChange} from "./placementPreview";

export function Renovate({base,apply,close,initial,inLife=false}:{base:{blueprint:Blueprint;revision:number};
  inLife?:boolean;apply:(op:Command[]|"undo")=>void;close:()=>void;initial:number}){
  const [floor,level]=useState(initial),[id,pick]=useState(""),[error,warn]=useState("");
  const [pending,stage]=useState<ReturnType<typeof previewChange>>();
  const [count,commits]=useState(0);
  const canvas=useRef<HTMLCanvasElement>(null);
  const l=base.blueprint.levels[floor]!,item=l.items.find(i=>i.id===id);
  function attempt(fn:()=>void){
    try{warn("");fn();}catch(e){warn(e instanceof Error?e.message:"无法更新");}
  }
  useEffect(()=>{
    const el=canvas.current!;
    let clean:(()=>void)|undefined;
    attempt(()=>{
      const v=pending?.preview??inspect(base);
      const renderer=new T.WebGLRenderer({canvas:el,antialias:true});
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
      el.onpointerdown=e=>{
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
        drag.position.set(Math.round(next.x*4)/4,origin.y,Math.round(next.z*4)/4);
        selection.setFromObject(drag);render();
      };
      function reset(){
        if(drag&&origin)drag.position.copy(origin);
        selection.visible=false;drag=undefined;render();
      }
      el.onpointercancel=el.onlostpointercapture=reset;
      el.onpointerup=e=>{
        if(!drag||!origin||!el.hasPointerCapture(e.pointerId))return;
        const key=drag.userData.item,changed=!origin.equals(drag.position);
        const at:Point=[drag.position.x*1000,drag.position.z*1000];
        reset();
        if(changed)attempt(()=>stage(movePiece(base,floor,key,at)));
      };
      clean=()=>{
        observer.disconnect();el.onpointerdown=el.onpointermove=el.onpointerup=null;
        el.onpointercancel=el.onlostpointercapture=null;
        selection.dispose();release();model.dispose();renderer.dispose();
      };
    });
    return ()=>clean?.();
  },[base,floor,pending]);
  return <>
    <header><strong style={{marginRight:"auto"}}>{inLife?"生活暂停 · ":""}三维装修 · 修订 {base.revision}</strong>
      <button onClick={close}>{inLife?"返回生活":"返回建造"}</button></header>
    <nav>{base.blueprint.levels.map((a,i)=><button key={a.id} disabled={!!pending} aria-pressed={i===floor}
      onClick={()=>{level(i);pick("");}}>{i+1}F</button>)}
      <button disabled={!item||!!pending} onClick={()=>attempt(()=>stage(movePiece(base,floor,id,item!.at,true)))}>旋转 90°</button>
      <button disabled={!count||!!pending} onClick={()=>attempt(()=>{apply("undo");commits(n=>n-1);})}>撤销装修</button>
      {["oak","walnut","stone"].map((finish,i)=><button key={finish} disabled={!!pending||l.floorFinish===finish}
        onClick={()=>attempt(()=>stage(previewChange(base,[{type:"finish",level:l.id,finish}])))}>{["浅橡木","胡桃木","浅石灰"][i]}</button>)}
    </nav>
    <canvas ref={canvas} aria-label="拖动家具" style={{minHeight:300}}/>
    {error&&<span role="alert">{error}</span>}
    <nav>{item&&<strong>{assetName(base.blueprint.assets.find(a=>a.id===item.asset)!)}</strong>}
      {pending?<><button className="primary" onClick={()=>attempt(()=>{apply(pending.commands);stage(undefined);commits(n=>Math.min(40,n+1));})}>应用装修</button>
        <button onClick={()=>stage(undefined)}>放弃预览</button></>:<small>拖动家具预览位置，轻点选择后可旋转。每格 25 厘米。</small>}</nav>
  </>;
}
