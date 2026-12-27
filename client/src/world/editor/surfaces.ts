import * as T from "three";
import type {Wallpaper} from "../domain/blueprint";

// One small greyscale pattern per decorated floor, tinted by the material.
// All segments on that floor share it. No extra wall faces or network assets.
export function wallMaterial(paper:Wallpaper){
  const material=new T.MeshLambertMaterial({color:paper.color,side:T.DoubleSide});
  if(paper.pattern==="plain")return material;
  const n=128,data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const offset=(y*n+x)*4;
    const u=x%16;
    const value=paper.pattern==="stripe"?(u<6?190:255):
      y===46||y===3?120:y===47||y===4?255:y<46?(u===0?122:u===1?230:174):255;
    data[offset]=data[offset+1]=data[offset+2]=value;data[offset+3]=255;
  }
  const texture=new T.DataTexture(data,n,n);
  texture.generateMipmaps=true;texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.needsUpdate=true;
  material.map=texture;
  return material;
}
