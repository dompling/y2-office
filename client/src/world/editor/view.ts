import {wallMaterial} from "./surfaces";
import {finishDeck} from "../life/interior";
import {createPiece} from "../furniture/model";
import * as T from "three";
import {walker,type Preview} from "./room";
import type {Point} from "../domain/blueprint";

export function buildScene({parcel,flight,outlines}:Preview,points:Point[]){
  const scene=new T.Scene();
  scene.background=new T.Color(0xbadbdc);
  const cube=new T.BoxGeometry();
  const materials=new Map<number,T.MeshLambertMaterial>();
  function material(color:number){
    if(!materials.has(color))materials.set(color,new T.MeshLambertMaterial({color,side:T.DoubleSide}));
    return materials.get(color)!;
  }
  function box(parent:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,color:number){
    const mesh=new T.Mesh(cube,material(color));
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);return mesh;
  }
  box(scene,parcel.bounds.x1/2,-.06,parcel.bounds.z1/2,90,.1,90,0x83a386);
  const slabs:T.BufferGeometry[]=[];
  function slab(loop:Point[],height:number,roof=false){
    const shape=new T.Shape(loop.map(([x,z])=>new T.Vector2(x/1000,-z/1000)));
    if(!roof&&height>0&&flight){
      const hole=new T.Path();
      const corners=[flight.point(-1.8,-.5),flight.point(1.8,-.5),flight.point(1.8,.5),flight.point(-1.8,.5)];
      corners.forEach(([x,z],i)=>i?hole.lineTo(x,-z):hole.moveTo(x,-z));
      hole.closePath();shape.holes.push(hole);
    }
    const geo=new T.ExtrudeGeometry(shape,{depth:.1,bevelEnabled:false});
    slabs.push(geo);
    const mesh=new T.Mesh(geo,material(roof?0xd6ddcf:0xd6aa79));
    mesh.rotation.x=-Math.PI/2;mesh.position.y=roof?height:height-.1;
    mesh.userData.floor=height/3;
    mesh.name=roof?"roof":"deck";scene.add(mesh);
  }
  const loops=outlines??[points];
  loops.forEach((loop,i)=>{if(loop.length>=3)slab(loop,i*3);});
  const roofLoop=loops[loops.length-1];
  if(roofLoop&&roofLoop.length>=3)slab(roofLoop,loops.length*3,true);
  if(flight){
    const east=flight.axis==="x";
    for(let i=0;i<18;i++){
      const [x,z]=flight.point(-1.7+i*.2),h=(i+1)/6;
      box(scene,x,h/2,z,east ? .2:1,h,east?1:.2,i%2?0xb88655:0xc4976c);
    }
    for(const side of [-.49,.49]){
      const [x,z]=flight.point(0,side);
      box(scene,x,3.48,z,east?3.6:.04,.96,east ? .04:3.6,0x376661).name="guard";
      box(scene,x,1.5,z,east?3.6:.04,3,east ? .04:3.6,0xdbd8be).name="guard";
    }
    const [x,z]=flight.point(-1.8);
    box(scene,x,3.48,z,east ? .04:1,.96,east?1:.04,0x376661).name="guard";
  }
  const papers=parcel.levels.map(l=>l.wallpaper?wallMaterial(l.wallpaper):null);
  for(const s of parcel.solids){
    if(s.kind!=="wall")continue;
    const wall=box(scene,(s.x0+s.x1)/2,(s.bottom+s.top)/2,(s.z0+s.z1)/2,
      s.x1-s.x0,s.top-s.bottom,s.z1-s.z0,s.x1-s.x0>.12?0xfff1d6:0xdce5d9);
    wall.material=papers[s.floor]??wall.material;
    wall.userData.floor=s.floor;wall.userData.wall=s.id;
    wall.name="wall";
  }
  const models=new Map<string,ReturnType<typeof createPiece>>();
  for(const {asset,at,yaw,id,tint} of parcel.furniture){
    if(asset.source==="fixture")continue;
    if(!models.has(asset.id))models.set(asset.id,createPiece(asset));
    const obj=models.get(asset.id)!.group.clone();
    if(tint){
      const coat=material(Number.parseInt(tint.slice(1),16));
      obj.traverse(node=>{if(node instanceof T.Mesh)node.material=coat;});
    }
    obj.userData.floor=at[1]/3;obj.userData.item=id;obj.position.set(...at);obj.rotation.y=yaw;scene.add(obj);
  }
  const fixtures=new Map(parcel.furniture.filter(f=>f.asset.source==="fixture").map(f=>[f.id,f.tint]));
  for(const {support:[x,y,z],yaw,item} of parcel.slots){
    if(!fixtures.has(item))continue;
    const chair=new T.Group();
    chair.userData.floor=Math.floor(y/3);chair.userData.item=item;chair.position.set(x,y-.45,z);chair.rotation.y=yaw;scene.add(chair);
    const tint=fixtures.get(item),paint=tint?Number.parseInt(tint.slice(1),16):undefined;
    box(chair,0,.4,0,.5,.1,.5,paint??0x197a73);
    box(chair,0,.65,-.22,.5,.4,.06,paint??0x26756e);
    for(const a of [-.2,.2])for(const b of [-.2,.2])box(chair,a,.175,b,.05,.35,.05,0x784431);
  }
  scene.add(new T.HemisphereLight(0xffffff,0xf3d7bb,1.8));
  const sun=new T.DirectionalLight(0xfff3d9,1.5);
  sun.position.set(4,8,3);scene.add(sun);
  // Cut only the visual walls. Collision solids and seat positions remain intact.
  function cutaway(floor:number){
    for(const obj of scene.children){
      if(obj.name==="guard")obj.visible=false;
      if(obj.userData.floor===undefined)continue;
      obj.visible=obj.name!=="roof"&&obj.userData.floor===floor;
      if(obj.name==="wall"){
        const base=floor*3;
        const bottom=obj.position.y-obj.scale.y/2;
        obj.visible=obj.visible&&bottom<base+.32;
        if(obj.visible){
          obj.scale.y=Math.min(obj.scale.y,base+.32-bottom);
          obj.position.y=bottom+obj.scale.y/2;
        }
      }
    }
  }
  return {scene,cutaway,dispose(){papers.forEach(m=>{m?.map?.dispose();m?.dispose();});models.forEach(m=>m.dispose());cube.dispose();slabs.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}

export function mountWalk(canvas:HTMLCanvasElement,preview:Preview,points:Point[],
    keys:Set<string>,status:(s:string)=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  const model=buildScene(preview,points),player=walker(preview);
  const releaseFinish=finishDeck(model.scene,preview);
  const camera=new T.PerspectiveCamera(72,1,.035,60);
  let frame=0,last=performance.now(),pitch=-.14,label="";
  function resize(){
    const w=canvas.clientWidth||1,h=canvas.clientHeight||1;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  const observer=new ResizeObserver(resize);
  function render(now:number){
    const dt=Math.min(.05,(now-last)/1000);last=now;
    const axis=(a:string,b:string)=>Number(keys.has(a))-Number(keys.has(b));
    player.move(axis("w","s")*1.9*dt,axis("a","d")*2*dt);
    if(keys.delete("e"))player.interact();
    player.advance(dt);
    const p=player.pose();
    canvas.dataset.floor=String(player.floor()+1);
    camera.position.set(p.x,p.y,p.z);
    camera.rotation.set(pitch,p.yaw,0,"YXZ");
    const next=player.walkingToSeat()?"取消前往":player.climbing()?"楼梯通行中":player.stairReady()?(player.floor()?"下楼":"上楼"):p.seated?"起身":p.canSit?"坐下":"靠近椅子正面";
    if(next!==label){label=next;status(label);}
    renderer.render(model.scene,camera);
    frame=requestAnimationFrame(render);
  }
  let drag:Point|undefined,origin:Point|undefined;
  canvas.onpointerup=e=>{
    if(!origin||Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>6)return;
    const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const first=ray.intersectObjects(model.scene.children,true)[0];
    if(!first)return;
    let node:T.Object3D|null=first.object;
    while(node&&!node.userData.item)node=node.parent;
    if(node)player.goToSeat(node.userData.item,first.point.x,first.point.z);
  };
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);origin=drag=[e.clientX,e.clientY];};
  canvas.onlostpointercapture=()=>{origin=drag=undefined;};
  canvas.onpointermove=e=>{
    if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
    player.move(0,(drag[0]-e.clientX)*.006);
    pitch=Math.max(-1.3,Math.min(1.3,pitch+(drag[1]-e.clientY)*.006));
    drag=[e.clientX,e.clientY];
  };
  function dispose(){
    cancelAnimationFrame(frame);observer.disconnect();keys.clear();
    canvas.onpointerdown=null;canvas.onpointermove=null;canvas.onlostpointercapture=null;
    canvas.onpointerup=null;player.dispose();releaseFinish();model.dispose();renderer.dispose();
  }
  try{resize();observer.observe(canvas);render(last);}catch(error){dispose();throw error;}
  return dispose;
}
