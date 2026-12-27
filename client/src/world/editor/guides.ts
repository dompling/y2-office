import type {Level,Point} from "../domain/blueprint";
import {segment} from "./topology";

// Snap to the finished wall face, never to the centre of an opening.
export function align(l:Level,at:Point,size:Point,id:string){
  const result:Point=[...at],guides:[number?,number?]=[];
  for(const axis of [0,1] as const){
    const along=axis===0?1:0;
    let nearest=101;
    function offer(value:number,line:number){
      const delta=Math.abs(value-at[axis]);
      if(delta>=nearest)return;
      nearest=delta;result[axis]=value;guides[axis]=line;
    }
    for(const wall of l.walls){
      const s=segment(l,wall);
      if(s.a[axis]!==s.b[axis])continue;
      const u=s.project(at);
      if(u<0||u>s.length||l.openings.some(o=>o.wall===wall.id&&Math.abs(o.offset-u)<(o.width+size[along])/2))continue;
      const side=Math.sign(at[axis]-s.a[axis]);
      if(!side)continue;
      const face=s.a[axis]+side*wall.thickness/2;
      offer(s.a[axis]+side*Math.ceil((wall.thickness+size[axis])/2),face);
    }
    if(guides[axis]===undefined)for(const other of l.items)
      if(other.id!==id)offer(other.at[axis],other.at[axis]);
  }
  return {at:result,guides};
}
