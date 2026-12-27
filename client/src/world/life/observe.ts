import {district} from "./district";
import {daylight} from "./daylight";
import {finishDeck} from "./interior";
import * as T from "three";
import {buildScene} from "../editor/view";
import type {Preview} from "../editor/room";
import {actors,type Life} from "./actors";

export type Lens={community:boolean;floor:number;focus:number;zoom:number;angle:number};
export function observe(canvas:HTMLCanvasElement,v:Preview,sim:Life,lens:Lens,select:(id:number)=>void,failed:()=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const world=buildScene(v,v.outlines![0]!),cast=actors(sim);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,110);
  const {x1:w,z1:d}=v.parcel.bounds;
  const releaseFinish=finishDeck(world.scene,v);
  world.scene.add(cast.display);
  const light=daylight(world.scene,v);
  let town:ReturnType<typeof district>|undefined;
  let ratio=0,last="",width=0,height=0,frame=0,previous=-1;
  function draw(){
    frame=requestAnimationFrame(draw);
    if(document.hidden)return;
    const {floor,focus,zoom,angle}=lens;
    const cw=canvas.clientWidth||1,ch=canvas.clientHeight||1;
    const target=sim.people[focus]!;
    const look=target.profile.look;
    const stamp=[look?.hair,look?.face,look?.coat,lens.community,sim.pet.simple,sim.time(),floor,focus,zoom,angle,cw,ch,target.status,sim.log[0]].join("/");
    if(stamp===last)return;
    last=stamp;
    const scale=Math.min(devicePixelRatio,sim.pet.simple?1:1.5);
    if(width!==cw||height!==ch||ratio!==scale){
      width=cw;height=ch;ratio=scale;renderer.setPixelRatio(scale);renderer.setSize(width,height,false);
    }
    if(lens.community){
      town??=district(sim);
      town.update(focus);
      const half=Math.max(10,12.6*ch/cw);
      camera.left=-half*cw/ch;camera.right=half*cw/ch;camera.top=half;camera.bottom=-half;
      camera.position.set(0,32,20);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
      renderer.render(town.scene,camera);canvas.dataset.scene="community";
      return;
    }
    if(town){town.dispose();town=undefined;}
    canvas.dataset.scene="home";
    if(previous!==floor){world.cutaway(floor);previous=floor;}
    light(sim.time(),floor,sim.pet.simple);
    cast.update(floor,focus);
    const c=Math.cos(angle),s=Math.sin(angle),aspect=cw/ch;
    const half=(zoom>1?4.1:Math.max((Math.abs(w*c)+Math.abs(d*s)+1)/aspect,
      (Math.abs(w*s)+Math.abs(d*c))*.77+3)/2);
    camera.left=-aspect*half;camera.right=aspect*half;camera.top=half;camera.bottom=-half;
    camera.updateProjectionMatrix();
    const track=zoom>1&&(target.floor===floor||target.status==="楼梯")&&(!target.trip||target.trip.phase==="出门");
    const [x,z]=track?target.at:[w/2,d/2],y=floor*3+.6;
    camera.position.set(x+24*s,y+28,z+24*c);camera.lookAt(x,y,z);
    renderer.render(world.scene,camera);
    canvas.dataset.floor=String(floor+1);canvas.dataset.focus=target.name;
    canvas.dataset.visible=String(cast.group.children.filter(o=>o.visible).length);
    canvas.dataset.calls=String(renderer.info.render.calls);
  }
  let start:number|undefined,angle=0,moved=false;
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);start=e.clientX;angle=lens.angle;moved=false;
  };
  canvas.onpointermove=e=>{
    if(start===undefined||!canvas.hasPointerCapture(e.pointerId))return;
    if(Math.abs(e.clientX-start)>5)moved=true;
    if(moved)lens.angle=angle+(e.clientX-start)*.009;
  };
  canvas.onlostpointercapture=()=>{start=undefined;};
  canvas.onpointerup=e=>{
    if(lens.community||moved||start===undefined)return;
    const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const hit=ray.intersectObject(cast.batch,false)[0];
    if(hit?.instanceId===undefined)return;
    const id=cast.owner(hit.instanceId);
    if(id!==undefined)select(id);
  };
  canvas.addEventListener("webglcontextlost",failed);
  function dispose(){
    cancelAnimationFrame(frame);canvas.removeEventListener("webglcontextlost",failed);
    canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onlostpointercapture=null;
    town?.dispose();cast.dispose();releaseFinish();world.dispose();renderer.dispose();
  }
  try{draw();}catch(e){dispose();throw e;}
  return dispose;
}
