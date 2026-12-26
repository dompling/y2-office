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
  if(asset.source==="studio"){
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
