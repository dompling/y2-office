import * as T from "three";
import type {Asset} from "../domain/assets";
import {kit} from "./kenney";

const palette=[0xbf905e,0x684637,0x618553,0x424c49,0xffdda0,0xb96c50,0xc8b597,0x31383e].map(c=>new T.Color(c));
export function createPiece(asset:Asset){
  const [w,h,d]=asset.size.map(x=>x/1000) as [number,number,number];
  const group=new T.Group();
  const geometries:T.BufferGeometry[]=[];
  const material=new T.MeshLambertMaterial({side:T.DoubleSide});
  function panel(x:number,y:number,z:number,width:number,height:number,depth:number){
    const geo=new T.BoxGeometry(width,height,depth);
    geometries.push(geo);
    const block=new T.Mesh(geo,material);
    block.position.set(x,y,z);group.add(block);
  }
  if(asset.source==="studio"&&(asset.id==="day-bed"||asset.id==="bedside-lamp")){
    material.vertexColors=true;
    function part(color:number,x:number,y:number,z:number,width:number,height:number,depth:number){
      panel(x,y,z,width,height,depth);
      const g=geometries[geometries.length-1]!,c=new T.Color(color);
      const tint=new T.BufferAttribute(new Float32Array(g.getAttribute("position").count*3),3);
      for(let i=0;i<tint.count;i++)tint.setXYZ(i,c.r,c.g,c.b);
      g.setAttribute("color",tint);
    }
    if(asset.id==="day-bed"){
      part(0x83553e,0,.25,0,2.1,.14,1.05);
      for(const a of [-.94,.94])for(const b of [-.42,.42])part(0x684637,a,.09,b,.11,.18,.11);
      part(0xad7650,-1,.56,0,.1,.48,1.05);
      part(0xfff4dc,0,.39,0,1.9,.14,1);
      part(0xfff7ef,-.69,.505,0,.4,.09,.77);
      part(0x538e88,.31,.465,0,1.27,.018,1.01);
    }else{
      part(0x574738,0,.035,0,.34,.07,.34);
      part(0xb88953,0,.25,0,.065,.4,.065);
      part(0xffdea1,0,.525,0,.4,.25,.4);
    }
  }else if(asset.source==="studio"){
    const chair=asset.id==="work-chair",surface=chair ? .45 : h;
    material.color.setHex(chair?0x366e60:0xc29266);
    panel(0,surface-.035,0,w,.07,d);
    for(const i of [-1,1])for(const j of [-1,1])panel(i*(w/2-.07),(surface-.07)/2,j*(d/2-.07),.07,surface-.07,.07);
    if(chair)panel(0,.65,-.22,w,.4,.06);
  }else if(asset.source==="shelf"){
    const t=asset.board/1000;
    material.color.setHex(0xb57e51);
    for(const side of [-1,1])panel(side*(w-t)/2,h/2,0,t,h,d);
    for(let i=0;i<=asset.rows;i++)panel(0,t/2+i*(h-t)/asset.rows,0,w-2*t,t,d);
    panel(0,h/2,-d/2+t/2,w-2*t,h-2*t,t);
  }else{
    const raw=asset.source==="local"?asset.mesh:kit[asset.id]?.mesh;
    if(!raw){material.color.setHex(0x899a9e);panel(0,h/2,0,w,h,d);}
    else{
      const src=atob(raw),pos:number[]=[],colors:number[]=[];
      for(let i=0;i<src.length;i+=4){
        pos.push((src.charCodeAt(i)/255-.5)*w,src.charCodeAt(i+1)/255*h,(src.charCodeAt(i+2)/255-.5)*d);
        const c=palette[src.charCodeAt(i+3)]??palette[6]!;
        colors.push(c.r,c.g,c.b);
      }
      const geo=new T.BufferGeometry();
      geometries.push(geo);
      geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));
      geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
      geo.computeVertexNormals();material.vertexColors=true;
      group.add(new T.Mesh(geo,material));
    }
  }
  return {group,dispose(){material.dispose();geometries.forEach(g=>g.dispose());}};
}
