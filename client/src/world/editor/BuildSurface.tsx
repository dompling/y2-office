import {useLayoutEffect,useRef,useState} from "react";
import * as T from "three";
import type {Blueprint,Level,Point} from "../domain/blueprint";
import {prepareParcel} from "../runtime/parcel";
import {buildScene} from "./view";
import {finishDeck} from "../life/interior";
import {outline,segment,type Tool} from "./room";
import {flightFor} from "./storeys";
import {placement,type Placement} from "./PlanSurface";
import {buildRoom} from "./roomBuilder";
import {inside} from "./topology";
import {dimensions,pickItem} from "../furniture/catalog";

type Props={plan:Blueprint;revision:number;l:Level;floor:number;mode:Tool|"room"|"stairs";start?:Point;
  active?:Placement;step:number;orbit:boolean;finish:(a:Point,b:Point,dragged:boolean,p?:Placement)=>void;
  choose:(p:Placement)=>void;resetKey:string;onError:(s:string)=>void};
type Contact={x:number;y:number};
type Drag={pointer:number;start:Point;pixel:Contact;last:Contact;held?:Placement;origin?:Point;camera?:"pan"|"orbit";moved:boolean};
const point=(v:T.Vector3):Point=>[v.x*1000,v.z*1000];
const snap=(p:Point,step:number):Point=>p.map(v=>Math.round(v/step)*step) as Point;
const length=(a:Contact,b:Contact)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));

// The editor uses the real draft parcel, not a second visual-only room model.
// Preview and camera moves are transient; only pointer-up executes a draft command.
export function BuildSurface(props:Props){
  const canvas=useRef<HTMLCanvasElement>(null);
  const latest=useRef(props);latest.current=props;
  const [hint,describe]=useState("");
  const runtime=useRef<{rebuild:()=>void;cancel:()=>void;home:()=>void}|undefined>(undefined);
  useLayoutEffect(()=>{
    const el=canvas.current!;
    let renderer:T.WebGLRenderer;
    try{renderer=new T.WebGLRenderer({canvas:el,antialias:true});}
    catch(e){latest.current.onError(e instanceof Error?e.message:"无法创建三维画布");return;}
    const camera=new T.OrthographicCamera(-1,1,1,-1,.05,250);
    const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);
    const proj=new T.Matrix4(),scratch=new T.Vector3(),target=new T.Vector3();
    let world:ReturnType<typeof buildScene>|undefined,release:undefined|(()=>void),grid:T.LineSegments|undefined;
    let ghost:T.Mesh<T.BoxGeometry,T.MeshBasicMaterial>|undefined;
    let yaw=.46,pitch=.98,zoom=1,frame=0,disposed=false,footprint="";
    let drag:Drag|undefined,blocked=false,lastHint="";
    const contacts=new Map<number,Contact>();
    const info=(s:string)=>{if(s!==lastHint){lastHint=s;describe(s);}};
    function home(){const {width,depth}=latest.current.plan.footprint;
      target.set(width/2000,latest.current.floor*3,depth/2000);zoom=1;yaw=.46;pitch=.98;queue();}
    function projection(){
      const {width,depth}=latest.current.plan.footprint;
      const w=el.clientWidth||1,h=el.clientHeight||1,aspect=w/h;
      // Fit the whole plot in the unobstructed part of the fullscreen view,
      // above the tool dock. Rotation/zoom remains under the user's control.
      const plotWidth=width/1000,plotDepth=depth/1000;
      const desktop=w>800;
      const extentX=Math.cos(.46)*plotWidth+Math.sin(.46)*plotDepth;
      const extentY=Math.sin(.98)*(Math.sin(.46)*plotWidth+Math.cos(.46)*plotDepth);
      // The default fit accounts for the left desktop tool panel or the
      // lower mobile dock, but the fit scale never changes just from orbiting.
      const half=Math.max(extentX/(aspect*(desktop ? .69 : .91)),extentY/(desktop ? .78 : .53))*.5/zoom;
      const shiftX=desktop ? .24 : 0,shiftY=desktop ? 0 : .30;
      camera.left=-half*aspect*(1+shiftX);camera.right=half*aspect*(1-shiftX);
      camera.top=half*(1-shiftY);camera.bottom=-half*(1+shiftY);
      camera.position.copy(target).add(scratch.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(45));
      camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      el.dataset.projection=JSON.stringify(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray());
    }
    let rendered=0;
    function render(){frame=0;if(disposed||!world)return;projection();renderer.render(world.scene,camera);
      el.dataset.renderCount=String(++rendered);el.dataset.drawCalls=String(renderer.info.render.calls);
    }
    function queue(){if(!disposed&&!frame)frame=requestAnimationFrame(render);}
    function resize(){renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(el.clientWidth||1,el.clientHeight||1,false);queue();}
    function disposeModel(){
      world?.scene.children.forEach(obj=>{if(obj.name==="build-opening"&&obj instanceof T.Mesh)(obj.material as T.Material).dispose();});
      if(ghost){ghost.geometry.dispose();ghost.material.dispose();ghost=undefined;}
      if(grid){grid.geometry.dispose();(grid.material as T.Material).dispose();grid=undefined;}
      release?.();release=undefined;world?.dispose();world=undefined;renderer.renderLists.dispose();
    }
    function clear(){drag=undefined;blocked=false;contacts.clear();hide();}
    function hide(){if(ghost)ghost.visible=false;info("");queue();}
    function rebuild(){
      clear();disposeModel();
      const {plan,revision,floor}=latest.current;
      const size=plan.footprint.width+"/"+plan.footprint.depth;
      if(size!==footprint){footprint=size;home();}
      try{
        const preview=prepareParcel(true,{blueprint:plan,revision})!;
        const loops=plan.levels.map(l=>{try{return outline(l).points;}catch{return [];}});
        const building={...preview,outlines:loops,...(plan.stair?{flight:flightFor(plan.stair)}:{})};
        world=buildScene(building,loops[0]??[]);world.cutaway(floor);
        release=finishDeck(world.scene,building);
        const geometry=new T.BufferGeometry(),positions:number[]=[];
        const w=plan.footprint.width/1000,d=plan.footprint.depth/1000,y=floor*3+.012;
        // Lines mark the actual 0.5m snapping grid. No texture/download needed.
        for(let x=0;x<=w;x+=.5)positions.push(x,y,0,x,y,d);
        for(let z=0;z<=d;z+=.5)positions.push(0,y,z,w,y,z);
        geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
        grid=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0x537f73,transparent:true,opacity:.5}));
        world.scene.add(grid);
        ghost=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0x0b9a75,transparent:true,opacity:.36,depthWrite:false}));
        ghost.visible=false;world.scene.add(ghost);
        // Door/window markers are only edit aids, not extra collision solids.
        for(const o of plan.levels[floor]!.openings){
          const line=segment(plan.levels[floor]!,plan.levels[floor]!.walls.find(w=>w.id===o.wall)!);
          const p=line.at(o.offset),marker=new T.Mesh(ghost.geometry,ghost.material.clone());
          marker.material.color.setHex(o.type==="door"?0xd88938:0x4e9cc6);
          marker.material.opacity=.75;marker.position.set(p[0]/1000,floor*3+.34,p[1]/1000);
          marker.scale.set(line.a[0]===line.b[0] ? .17 : o.width/1000,.04,line.a[0]===line.b[0]?o.width/1000:.17);
          marker.name="build-opening";world.scene.add(marker);
        }
        el.dataset.revision=String(revision);
        el.dataset.roomCount=String(loops[floor]?.length?outline(plan.levels[floor]!).rooms.length:0);
        target.y=floor*3;plane.constant=-floor*3;
        queue();
      }catch(e){latest.current.onError(e instanceof Error?e.message:"无法绘制草稿");}
    }
    // Return a point on the actual editing floor. Furniture and wall clicks
    // resolve actual visible 3D geometry before falling back to ground.
    function getRay(c:Contact){
      const r=el.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2(2*(c.x-r.left)/r.width-1,1-2*(c.y-r.top)/r.height),camera);
    }
    function ground(c:Contact){getRay(c);return ray.ray.intersectPlane(plane,new T.Vector3());}
    function meshHit(c:Contact){
      getRay(c);
      const objects=world?.scene.children.filter(o=>o.visible&&(o.userData.item||o.userData.wall))??[];
      const hit=ray.intersectObjects(objects,true)[0];
      let obj:T.Object3D|undefined=hit?.object;
      while(obj&&!obj.userData.item&&!obj.userData.wall)obj=obj.parent??undefined;
      return obj&&hit?{obj,at:point(hit.point)}:undefined;
    }
    function coords(d:Drag|undefined,raw:Point){
      const p=latest.current,held=d?.held??p.active;
      const a=p.start??snap(d?.start??raw,500);
      let b=snap(raw,held?p.step:p.mode==="stairs"?100:500);
      if(held&&d?.origin)b=snap([d.origin[0]+raw[0]-d.start[0],d.origin[1]+raw[1]-d.start[1]],p.step);
      if(!held&&p.mode==="wall"&&(p.start||d?.moved)){
        if(Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1]))b[1]=a[1];else b[0]=a[0];
      }
      return {a,b,held};
    }
    function preview(d:Drag|undefined,raw:Point){
      if(!ghost)return;
      const p=latest.current,{a,b,held}=coords(d,raw);
      let w=0,h=0,x=0,z=0,err="",label="";
      if(held){
        [w,h]=dimensions(held.asset,held.yaw);[x,z]=b;
        try{let loop:Point[]|undefined;try{loop=outline(p.l).points;}catch{}
          placement(p.plan,p.l,loop,held,b);
        }catch(e){err=(e as Error).message;}
        label=w/1000+" × "+h/1000+" 米";
      }else if(p.mode==="chair"){
        const asset=p.plan.assets.find(a=>a.id==="demo-chair")!;
        [w,h]=dimensions(asset,0);[x,z]=b;
        try{const loop=outline(p.l).points;
          if(!inside(loop,x/1000,z/1000))throw Error("请把椅子放在房间里");
          placement(p.plan,p.l,loop,{asset,id:"",yaw:0},b);
        }catch(e){err=(e as Error).message;}
        label="椅子 · 留出起身空间";
      }else if((p.mode==="room"||p.mode==="wall")&&(p.start||d?.moved)){
        w=Math.abs(a[0]-b[0]);h=Math.abs(a[1]-b[1]);x=(a[0]+b[0])/2;z=(a[1]+b[1])/2;
        if(p.mode==="room"){try{buildRoom(p.plan,p.l,a,b);}catch(e){err=(e as Error).message;}}
        label=p.mode==="room"?w/1000+" × "+h/1000+" 米":(w+h)/1000+" 米";
      }else{hide();return;}
      ghost.visible=true;ghost.material.color.setHex(err?0xb73c3c:0x0b9a75);
      ghost.scale.set(Math.max(.085,w/1000),.065,Math.max(.085,h/1000));
      ghost.position.set(x/1000,p.floor*3+.055,z/1000);
      info(err||label);queue();
    }
    function pan(a:Contact,b:Contact){
      const u=ground(a),v=ground(b);if(u&&v){target.add(u.sub(v));target.y=latest.current.floor*3;projection();queue();}
    }
    function cameraMove(d:Drag,c:Contact){
      if(d.camera==="pan")pan(d.last,c);
      else{yaw-=(c.x-d.last.x)*.007;pitch=clamp(pitch+(c.y-d.last.y)*.005,.4,1.42);projection();queue();}
      d.last=c;
    }
    function both(a:Contact,b:Contact){
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:length(a,b),angle:Math.atan2(b.y-a.y,b.x-a.x)};
    }
    function down(e:PointerEvent){
      if(e.button!==0&&e.button!==1&&e.button!==2)return;
      e.preventDefault();e.stopPropagation();el.setPointerCapture(e.pointerId);
      const c={x:e.clientX,y:e.clientY};contacts.set(e.pointerId,c);
      if(contacts.size>1){blocked=true;drag=undefined;hide();return;}
      const hit=ground(c);if(!hit)return;
      const p=latest.current,raw=point(hit),mesh=meshHit(c);
      const cameraMode=e.button===1?"pan":e.button===2||p.orbit?"orbit":undefined;
      if(!cameraMode&&mesh?.obj.userData.wall&&["adjust","door","window","erase"].includes(p.mode))raw.splice(0,2,...mesh.at);
      drag={pointer:e.pointerId,start:raw,pixel:c,last:c,camera:cameraMode,moved:false};
      if(!cameraMode&&!p.active&&p.mode==="adjust"){
        const item=p.l.items.find(i=>i.id===mesh?.obj.userData.item)??pickItem(p.plan,p.l,raw);
        if(item){drag.held={asset:p.plan.assets.find(a=>a.id===item.asset)!,id:item.id,yaw:item.yaw};drag.origin=item.at;}
      }
      if(!cameraMode)preview(drag,raw);
    }
    function move(e:PointerEvent){
      const c={x:e.clientX,y:e.clientY},old=contacts.get(e.pointerId);
      if(contacts.size===2&&old){
        const [a,b]=[...contacts.values()];
        const before=both(a!,b!);contacts.set(e.pointerId,c);
        const [u,v]=[...contacts.values()];const after=both(u!,v!);
        if(before.dist>8&&after.dist>8){
          pan(before,after);zoom=clamp(zoom*after.dist/before.dist,.45,6);
          yaw+=Math.atan2(Math.sin(after.angle-before.angle),Math.cos(after.angle-before.angle));projection();queue();
        }
        return;
      }
      if(old)contacts.set(e.pointerId,c);
      if(blocked)return;
      const d=drag;
      if(d&&d.pointer!==e.pointerId)return;
      if(d&&!d.moved)d.moved=length(c,d.pixel)>6;
      if(d?.camera){if(d.moved)cameraMove(d,c);return;}
      if(!d&&!latest.current.active&&!latest.current.start&&latest.current.mode!=="chair")return;
      const v=ground(c);if(v)preview(d,point(v));
    }
    function end(e:PointerEvent){
      contacts.delete(e.pointerId);
      if(blocked){if(!contacts.size){blocked=false;hide();}return;}
      const d=drag;drag=undefined;
      if(!d||d.pointer!==e.pointerId||d.camera){hide();return;}
      const p=latest.current,c={x:e.clientX,y:e.clientY};const v=ground(c);
      if(!v){hide();return;}
      let raw=point(v);const mesh=meshHit(c);
      d.moved=d.moved||length(c,d.pixel)>6;
      if(!d.moved&&mesh?.obj.userData.wall&&["adjust","door","window","erase"].includes(p.mode))raw=mesh.at;
      if(!d.moved&&mesh?.obj.userData.item&&p.mode==="erase")raw=p.l.items.find(i=>i.id===mesh.obj.userData.item)?.at??raw;
      const {a,b,held}=coords(d,raw);hide();
      if(d.held&&!d.moved){p.choose(d.held);return;}
      if(!held&&d.moved&&!["room","wall","adjust"].includes(p.mode))return;
      if(d.moved&&p.mode==="adjust"&&!held)p.finish(d.start,b,true);
      else if((p.mode==="door"||p.mode==="window")&&!held&&!d.moved)p.finish(raw,snap(raw,500),false);
      else p.finish(p.mode==="erase"||p.mode==="adjust"&&!held&&!d.moved?raw:a,b,d.moved,held);
    }
    function cancel(e:PointerEvent){if(contacts.has(e.pointerId)){contacts.delete(e.pointerId);blocked=contacts.size>0;drag=undefined;hide();}}
    const wheel=(e:WheelEvent)=>{e.preventDefault();e.stopPropagation();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.45,6);projection();queue();};
    const context=(e:Event)=>e.preventDefault();
    const observer=new ResizeObserver(resize);observer.observe(el);
    el.addEventListener("pointerdown",down);el.addEventListener("pointermove",move);el.addEventListener("pointerup",end);
    el.addEventListener("pointercancel",cancel);el.addEventListener("lostpointercapture",cancel);el.addEventListener("wheel",wheel,{passive:false});el.addEventListener("contextmenu",context);
    runtime.current={rebuild,cancel:clear,home};home();resize();rebuild();
    return ()=>{
      disposed=true;runtime.current=undefined;cancelAnimationFrame(frame);observer.disconnect();
      el.removeEventListener("pointerdown",down);el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",end);
      el.removeEventListener("pointercancel",cancel);el.removeEventListener("lostpointercapture",cancel);el.removeEventListener("wheel",wheel);el.removeEventListener("contextmenu",context);
      disposeModel();renderer.dispose();
    };
  },[]);
  const first=useRef(true);
  useLayoutEffect(()=>{if(first.current){first.current=false;return;}runtime.current?.rebuild();},[props.plan,props.floor,props.revision]);
  useLayoutEffect(()=>runtime.current?.cancel(),[props.resetKey]);
  return <div className="world-build-stage">
    <canvas ref={canvas} aria-label="建造三维场景" data-testid="world-build-canvas" style={{cursor:props.orbit?"grab":"crosshair"}}/>
    <button type="button" className="world-build-reset" aria-label="复位建造镜头" onClick={()=>runtime.current?.home()}>◎ 复位视角</button>
    {hint&&<span className="world-build-ghost" role="status">{hint}</span>}
  </div>;
}
