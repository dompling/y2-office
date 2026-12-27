import {appearance} from "./profiles";
import * as T from "three";
import type {life} from "./simulation";
export type Life=ReturnType<typeof life>;
type Resident=Life["people"][number];

export function placement(p:Resident){
  const seated=p.claim?.occupied?p.claim.seat:null;
  const climb=p.status==="楼梯";
  const d=(p.floor?p.remaining/2.6:1-p.remaining/2.6)*4.4;
  const height=climb?Math.min(3,Math.max(0,(d-.4)/1.2)):p.floor*3;
  return {seated,height,inside:!p.trip||p.trip.phase==="出门",climb};
}

const coats=[0xd75e46,0x3a8874,0xe6aa47,0x586da9,0x97669b,0x437f9c,0xbe7353];
export function actors(sim:Life){
  const sphere=new T.SphereGeometry(1,9,6);
  const ring=new T.RingGeometry(.39,.46,32);
  const materials=new Map<number,T.MeshLambertMaterial>();
  function add(parent:T.Object3D,color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    if(!materials.has(color))materials.set(color,new T.MeshLambertMaterial({color,flatShading:true}));
    const obj=new T.Mesh(sphere,materials.get(color)!);
    obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);
    return obj;
  }
  const markerMaterial=new T.MeshBasicMaterial({color:0xffed80,side:T.DoubleSide});
  const group=new T.Group();
  const fabric=coats.map(color=>new T.MeshLambertMaterial({color}));
  const figures=sim.people.map(p=>{
    const root=new T.Group(),hips=new T.Group();
    root.userData.person=p.id;root.name=p.name;
    group.add(root);root.add(hips);

    const shirt=coats[p.id]!,pants=0x35475a,hair=[0x3e302a,0x6d4029,0x292939,0x533533][p.id%4]!;
    const skin=[0xefbe94,0xbf855e,0xffd2ac][p.id%3]!;
    const jacket=add(hips,shirt,0,.245,0,.236,.335,.157);
    add(hips,0xf4e5c6,0,.46,.025,.152,.06,.142);
    const head=new T.Group();hips.add(head);head.position.y=.725;
    const face=add(head,skin,0,0,0,.234,.25,.226);
    add(head,hair,0,.115,-.035,.253,.194,.243);
    const bun=add(head,hair,0,.28,-.17,.138,.14,.138);
    const bob=add(head,hair,0,-.04,-.105,.262,.231,.18);
    const fringe=add(head,hair,-.105,.128,.13,.155,.077,.105);
    fringe.rotation.z=.49;
    add(head,0x964c42,0,-.09,.213,.037,.01,.012);
    const sleeves=[jacket];
    const eyes:T.Mesh[]=[];
    const limbs=[-1,1].map(side=>{
      eyes.push(add(head,0x302925,side*.089,-.014,.209,.021,.029,.016));
      add(head,skin,side*.223,-.035,0,.046,.058,.042);
      const leg=new T.Group(),shin=new T.Group(),arm=new T.Group();
      hips.add(leg,arm);leg.add(shin);
      leg.position.x=side*.102;shin.position.y=-.365;arm.position.set(side*.235,.415,0);
      add(leg,pants,0,-.166,0,.092,.235,.095);
      add(shin,pants,0,-.155,0,.079,.21,.08);
      add(shin,0x403a38,0,-.34,.055,.088,.07,.14);
      sleeves.push(add(arm,shirt,0,-.133,0,.085,.213,.092));
      const forearm=add(arm,skin,0,-.366,0,.067,.136,.071);
      return {side,leg,shin,arm,forearm};
    });
    const bowl=add(hips,0xfaf0ce,-.08,.23,.315,.145,.08,.144);
    const food=add(hips,0xd48737,-.08,.28,.315,.128,.046,.125);
    const spoon=add(hips,0xe4e8df,0,0,0,.032,.022,.088);
    const handle=add(hips,0x817362,0,0,0,.085,.012,.012);
    const down=new T.Vector3(0,-1,0),grip=new T.Vector3(),axis=new T.Vector3(),elbow=new T.Vector3();
    bowl.name="bowl";spoon.name="spoon";
    const inverse=new T.Quaternion();
    let applied:null|typeof p.profile.look=null;
    let previous=sim.time(),heading=0;
    let x=p.at[0],z=p.at[1],phase=0;
    return {root,update(floor:number){
      if(applied!==p.profile.look){
        applied=p.profile.look;
        const look=appearance(p.id,applied);
        bun.visible=look.hair===1;bob.visible=look.hair===2;fringe.visible=look.hair===3;
        face.scale.set(look.face===2 ? .252:.234,look.face===1 ? .278:.25,.226);
        for(const piece of sleeves)piece.material=fabric[look.coat]!;
      }
      const now=sim.time(),dt=Math.max(0,(now-previous)/2);
      previous=now;
      const {seated,height,inside,climb}=placement(p);
      const dx=p.at[0]-x,dz=p.at[1]-z,dist=Math.hypot(dx,dz);
      x=p.at[0];z=p.at[1];
      root.visible=inside&&(climb||floor===p.floor);

      root.position.set(x,height,z);
      const walking=climb||p.status==="寻路"&&p.waiting===undefined&&p.path.length>0;
      if(seated)heading=root.rotation.y=seated.yaw;
      else if(walking&&dist>.0001){
        phase+=dist*5.5;heading=Math.atan2(dx,dz);
      }
      if(!seated){
        const delta=heading-root.rotation.y;
        root.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-14*dt));
      }
      const swing=walking?Math.sin(phase):0;
      hips.position.y=seated?seated.support[1]-height+.075:.775+Math.abs(swing)*.035;
      const gesture=Math.sin(now*2.3+p.id);
      const sleeping=p.status==="睡眠",eating=p.status==="用餐";
      const blink=(now+p.id*1.43)%7.4;
      for(const eye of eyes)eye.scale.y=sleeping ? .005:.029-.024*Math.max(0,1-Math.abs(blink-.16)/.16);
      hips.rotation.y=walking?swing*.083:0;
      jacket.scale.y=.335+(walking||sleeping?0:.006*gesture);
      hips.rotation.z=sleeping?Math.PI/2:0;
      if(sleeping){
        hips.position.y=seated!.support[1]-height+.205+.008*gesture;
        hips.position.x=.08;
      }else hips.position.x=0;
      handle.visible=bowl.visible=food.visible=spoon.visible=eating;
      const lift=(1+gesture)/2;
      spoon.position.set(-.05*(1-lift),.325+lift*.29,.315-lift*.07);
      handle.position.copy(spoon.position);handle.position.x+=.078;
      head.rotation.x=eating ? .13*(1-lift):walking?Math.abs(swing)*.047:gesture*.024;
      head.rotation.y=p.status==="交谈"?gesture*.42:0;
      for(const {side,leg,shin,arm,forearm} of limbs){
        const stride=swing*side;
        arm.rotation.set(0,0,0);
        forearm.position.set(0,-.366,0);forearm.quaternion.identity();
        if(sleeping){
          leg.rotation.x=-.38;shin.rotation.x=.74;arm.rotation.x=-.53;
          continue;
        }
        leg.rotation.x=seated?-Math.PI/2:-stride*.49-(climb ? .28:0);
        shin.rotation.x=seated?Math.PI/2:Math.max(0,stride)*.38+(climb ? .36:0);
        if(eating){
          // Solve the elbow in a downward bending plane. The wrist meets
          // the spoon handle or the underside of the bowl at every phase.
          if(side===1)grip.copy(handle.position).x+=.055;
          else grip.set(-.11,.15,.29);
          grip.sub(arm.position);
          const length=grip.length();
          axis.copy(grip).normalize();
          elbow.copy(down).addScaledVector(axis,-down.dot(axis)).normalize()
            .multiplyScalar(Math.sqrt(Math.max(0,.26**2-length**2/4))).addScaledVector(grip,.5);
          arm.quaternion.setFromUnitVectors(down,elbow.normalize());
          axis.copy(grip).applyQuaternion(inverse.copy(arm.quaternion).invert());
          forearm.position.copy(axis).addScaledVector(down,.26).multiplyScalar(.5);
          forearm.quaternion.setFromUnitVectors(down,axis.addScaledVector(down,-.26).normalize());
        }else arm.rotation.x=seated?(p.status==="工作"?-1.28+gesture*.09:
          p.status==="交谈"?-.85+gesture*.35:-.57):stride*.44;
      }
    }};
  });
  // Keep articulated joints for posing but submit all visible body parts
  // together. The per-instance lookup also identifies the picked resident.
  const parts=figures.map(({root})=>{
    const meshes:T.Mesh<T.SphereGeometry,T.MeshLambertMaterial>[]=[];
    root.traverse(node=>{if(node instanceof T.Mesh&&node.geometry===sphere)meshes.push(node);});
    return meshes;
  });
  const batchMaterial=new T.MeshLambertMaterial();
  const batch=new T.InstancedMesh(sphere,batchMaterial,parts.flat().length);
  batch.frustumCulled=false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const highlight=new T.Mesh(ring,markerMaterial);
  highlight.rotation.x=-Math.PI/2;
  const display=new T.Group();display.add(batch,highlight);
  const ids:number[]=[];
  return {group,display,batch,owner:(index:number)=>ids[index],
    update(floor:number,focus:number){
      let count=0;
      highlight.visible=false;
      for(const [id,f] of figures.entries()){
        f.update(floor);
        if(!f.root.visible)continue;
        if(id===focus){
          highlight.visible=true;
          highlight.position.copy(f.root.position);highlight.position.y+=.023;
        }
        f.root.updateMatrixWorld(true);
        for(const mesh of parts[id]!){
          if(!mesh.visible)continue;
          batch.setMatrixAt(count,mesh.matrixWorld);
          batch.setColorAt(count,mesh.material.color);
          ids[count++]=id;
        }
      }
      ids.length=batch.count=count;
      batch.boundingSphere=null;
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    },
    dispose(){display.removeFromParent();batch.dispose();batchMaterial.dispose();group.removeFromParent();sphere.dispose();ring.dispose();markerMaterial.dispose();materials.forEach(m=>m.dispose());fabric.forEach(m=>m.dispose());}};
}
