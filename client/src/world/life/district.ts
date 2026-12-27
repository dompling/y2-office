import * as T from "three";
import type {Trip} from "./community";
import type {Life} from "./actors";

export function destination(t:Trip){
  const f=t.phase==="通勤"?1-t.remaining/6:t.phase==="返程"?t.remaining/6:t.phase==="值班"?1:0;
  const distance=Math.max(0,Math.min(1,f))*18;
  return [Math.min(distance,12)-6,Math.max(0,distance-12)*(t.to==="商街"?1:-1)] as const;
}
export function district(sim:Life){
  const scene=new T.Scene(),cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,12,8);
  const mats=new Map<number,T.MeshLambertMaterial>();
  function box(x:number,z:number,w:number,d:number,h:number,color:number,y=0,round=false){
    if(!mats.has(color))mats.set(color,new T.MeshLambertMaterial({color}));
    const o=new T.Mesh(round?ball:cube,mats.get(color)!);
    o.scale.set(w,h,d).multiplyScalar(round ? .5:1);
    o.position.set(x,y+h/2,z);scene.add(o);return o;
  }
  scene.background=new T.Color(0xbcd8cc);
  scene.add(new T.HemisphereLight(0xfff7ec,0xd1e8df,1.95));
  const sun=new T.DirectionalLight(0xffeac4,1.6);sun.position.set(8,14,7);scene.add(sun);
  box(0,0,65,65,.1,0x8daf83,-.12);
  box(-.55,0,11.1,2,.08,0xf0dbad,-.08);box(6,0,2,13.5,.08,0xf0dbad,-.08);
  for(const [x,z,c] of [[-9,0,0x578c75],[9,6,0xbc754a],[9,-6,0x557c97]] as const){
    box(x,z,4.2,4,2.6,0xfff0cc);box(x,z,4.6,4.4,.35,c,2.6);
    box(x,z+2.01,.95,.08,2,c);
    for(const side of [-1,1])box(x+side*1.32,z+2.01,.96,.08,1,0x83b7bd,.9);
  }
  for(const [x,z] of [[-5,4],[0,-5],[-7,-6],[2,5],[-2,5],[1,-7]] as const){
    box(x,z,.28,.28,1.2,0x855d42);box(x,z,2,2,2.35,0x477859,1,true);
  }
  const tokens=sim.people.map(()=>box(0,0,.74,.74,.9,0xc05538,0,true));
  return {scene,update(focus:number){
    for(const [i,o] of tokens.entries()){
      const t=sim.people[i]!.trip;
      o.visible=!!t&&t.phase!=="出门";
      if(!o.visible||!t)continue;
      const [x,z]=destination(t);
      o.position.set(x+(i%3-1)*.45,.52+Math.floor(i/3)*.45,z);
      o.scale.setScalar(i===focus ? .56:.34);
    }
  },dispose(){cube.dispose();ball.dispose();mats.forEach(m=>m.dispose());scene.clear();}};
}
