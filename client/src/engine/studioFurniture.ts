import * as T from "three";
import {chairs,shiftRow} from "../maps/studioLayout";

// Run after the original six conference chair upholstery replacements,
// before display indexing and static batching. Only the active V2 GLB is edited.
export function furnishStudio(root:T.Object3D){
  const work=root.getObjectByName("011__shared_bench_&_studio_workstations");
  const room=root.getObjectByName("021__round_review_room");
  const seats=room?.children.filter(o=>o.name.startsWith("Source__Conference_Chair_69"));
  const desks=work?.children.filter(o=>/^(Source__Desk_10|Oak_desk_screen_24_inch|Source__Office_Chair_12)/.test(o.name));
  if(!room||!work||seats?.length!==5||desks?.length!==18)throw Error("森间家具节点与模型不匹配");
  for(const desk of desks){
    const d=shiftRow(desk.position.z);
    desk.position.x+=d.x;
    desk.position.z+=d.z;
  }
  // The shared brass and enamel primitives also contain pendant lighting.
  for(const o of work.children){
    if(!(o instanceof T.Mesh)||!/^custom_F(04|06|10)__/.test(o.name))continue;
    const g=o.geometry as T.BufferGeometry, p=g.getAttribute("position");
    for(let i=0;i<p.count;i++){
      if(p.getY(i)>1.5)continue;
      const d=shiftRow(p.getZ(i));
      p.setXYZ(i,p.getX(i)+d.x,p.getY(i),p.getZ(i)+d.z);
    }
    p.needsUpdate=true;
    g.computeBoundingBox();g.computeBoundingSphere();
  }
  chairs.forEach((s,i)=>{
    const seat=seats[i]??seats[0]!.clone();
    if(!seat.parent)room.add(seat);
    seat.name="StudioForum_"+i;
    seat.position.set(s.x,.034,s.z);
    seat.rotation.set(0,s.yaw,0);
  });
  root.updateMatrixWorld(true);
}
