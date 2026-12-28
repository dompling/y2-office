import * as THREE from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Lightweight original fixtures: local origin at floor, +Z front. Every
 * mesh is indexed and uses position/normal/uv, ready for the shared per-item
 * vertex-colour merge. All dimensions are metres from the approved catalogue.
 * No textures, remote assets, animation, timers or global materials. */
export function buildGymEquipment(holder:THREE.Group,assetId:string,w:number,h:number,d:number):THREE.Material[]{
  const dimensions:Record<string,readonly number[]>={
    "gym-treadmill":[.9,1.25,1.4],"gym-strength-rack":[1.6,1.05,.6],
    "gym-strength-pad":[1.3,.035,1.4],"gym-yoga":[1.15,.035,1.9],
    "gym-lockers":[1.5,2,.55],"gym-bench":[1.35,.45,.55],"gym-water":[.55,1.25,.55],
  };
  const expected=dimensions[assetId];
  if(!expected)throw Error("未知健身器材："+assetId);
  if([w,h,d].some((v,i)=>!Number.isFinite(v)||Math.abs(v-expected[i]!)>1e-6))throw Error("健身器材尺寸与目录不匹配");
  const colors={
    cream:0xf0e7d6,oak:0xc9a176,walnut:0x80624d,navy:0x344b61,
    graphite:0x424e50,rubber:0x566460,teal:0x658f8c,mint:0xa9cbc0,
    sand:0xd9c9ae,brass:0xbca36f,light:0xe6f2e8,slate:0x738791,
    sky:0x82bdd0,blue:0x557e96,rose:0xc38a76,
  } as const;
  type Finish=keyof typeof colors;
  const materials=new Map<Finish,THREE.MeshStandardMaterial>();
  const mat=(finish:Finish)=>{
    let m=materials.get(finish);
    if(!m){m=new THREE.MeshStandardMaterial({color:colors[finish],roughness:.76,metalness:0});m.name="gym-"+finish;materials.set(finish,m);}
    return m;
  };
  function mesh(name:string,g:THREE.BufferGeometry,x:number,y:number,z:number,finish:Finish){
    // RoundedBoxGeometry is non-indexed; add explicit indices so all parts
    // can be merged with ordinary boxes and cylinders in a single draw.
    if(!g.index)g.setIndex(Array.from({length:g.getAttribute("position").count},(_,i)=>i));
    const m=new THREE.Mesh(g,mat(finish));m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;
    holder.add(m);return m;
  }
  function box(name:string,x:number,y:number,z:number,ww:number,hh:number,dd:number,finish:Finish,r=0){
    const g=r>0?new RoundedBoxGeometry(ww,hh,dd,1,r):new THREE.BoxGeometry(ww,hh,dd);
    return mesh(name,g,x,y,z,finish);
  }
  function cyl(name:string,x:number,y:number,z:number,r:number,hh:number,finish:Finish,axis:"x"|"y"|"z"="y",segments=10){
    const m=mesh(name,new THREE.CylinderGeometry(r,r,hh,segments),x,y,z,finish);
    if(axis==="x")m.rotation.z=Math.PI/2;
    if(axis==="z")m.rotation.x=Math.PI/2;
    return m;
  }
  switch(assetId){
    case "gym-treadmill":
      // Low full-footprint rounded base. The tread top is the calibrated
      // .13m support; there is no raised console or crossbar over the actor.
      box("treadmill-base",0,.053,0,w,.106,d,"navy",.04);
      box("running-tread",0,.118,0,w-.16,.024,d-.18,"graphite",.008);
      for(const x of [-1,1]){
        box("deck-side-trim",x*(w/2-.037),.114,0,.058,.016,d-.07,"cream",.006);
        box("front-upright",x*.32,.59,.535,.055,.96,.06,"slate",.024);
        box("front-grip",x*.32,1.035,.41,.085,.075,.34,"navy",.03);
      }
      box("front-motor",0,.177,.575,.71,.22,.21,"cream",.045);
      box("console-case",0,1.178,.56,.62,.144,.22,"navy",.037);
      box("console-display",0,1.181,.438,.42,.075,.022,"teal",.011);
      box("console-button-left",-.245,1.16,.437,.035,.035,.024,"mint",.01);
      box("console-button-right",.245,1.16,.437,.035,.035,.024,"brass",.01);
      break;
    case "gym-strength-rack":
      // Squat rack used as a decorative free-weight shelf (not a climbable
      // object). Dumbbells remain within its collision footprint.
      box("rack-plinth",0,.055,0,w,.11,d,"navy",.025);
      for(const x of [-.72,.72]){
        box("rack-post",x,.54,0,.08,.91,.46,"oak",.022);
        box("rack-post-cap",x,1.015,0,.11,.07,.49,"navy",.018);
      }
      for(const y of [.36,.78]){
        box("shelf-deck",0,y-.055,0,1.36,.11,.49,"walnut",.022);
        box("shelf-lip",0,y+.005,.227,1.34,.045,.045,"cream",.008);
        for(let i=0;i<3;i++){
          const x=(i-1)*.43,r=(y===.36?.086:.072)+i*.006,z=-.015;
          cyl("weight-grip",x,y+r*.95,z,.025,.22,"slate","x");
          for(const side of [-1,1]){
            cyl("weight-disc",x+side*.118,y+r*.96,z,r,.045,y===.36?"graphite":"navy","x",12);
            cyl("weight-collar",x+side*.147,y+r*.96,z,r*.45,.012,"teal","x",8);
          }
        }
      }
      break;
    case "gym-strength-pad":
      box("training-pad-base",0,.012,0,w,.024,d,"graphite",.009);
      box("training-pad-flat-top",0,.029,0,w-.035,.012,d-.035,"rubber",.004);
      // Inset decorative edge stripes live below the calibrated support.
      for(const x of [-1,1])box("pad-edge-marker",x*(w/2-.009),.013,0,.015,.012,d-.07,"mint",.003);
      break;
    case "gym-yoga":
      box("yoga-mat-base",0,.012,0,w,.024,d,"teal",.009);
      box("yoga-flat-support",0,.029,0,w-.028,.012,d-.08,"mint",.005);
      // Rounded contrasting ends suggest rolled rubber edging, but remain
      // strictly below .035m and never protrude into the pose support.
      for(const z of [-1,1]){
        box("yoga-end-rib",0,.024,z*(d/2-.019),w-.045,.02,.028,"teal",.009);
        box("yoga-edge-band",0,.017,z*(d/2-.037),w-.06,.009,.02,"sand",.003);
      }
      break;
    case "gym-lockers":
      // Warm wood carcass, six individually framed pastel locker doors;
      // handles and ventilation relief stay inside the catalogue bounds.
      box("locker-carcass",0,h/2,-.025,w,h,d-.05,"oak",.035);
      const doorW=(w-.15)/3,doorH=.895;
      for(let row=0;row<2;row++)for(let col=0;col<3;col++){
        const x=(col-1)*(doorW+.02),y=.536+row*.94;
        box("locker-door",x,y,.214,doorW,doorH,.072,(row+col)%3===0?"navy":"cream",.018);
        const handleX=x+doorW*.34;
        box("locker-handle",handleX,y,.263,.026,.17,.024,"brass",.008);
        box("locker-label",x,y+.235,.256,.105,.04,.014,"oak",.006);
        for(let vent=0;vent<3;vent++)box("locker-vent",x,y+.095-vent*.033,.251,.145,.012,.009,(row+col)%3===0?"slate":"sand");
      }
      break;
    case "gym-bench":
      // Backless, flat central seat exactly .45m for existing sit clips.
      for(const x of [-.48,.48])for(const z of [-.165,.165]){
        box("bench-leg",x,.18,z,.08,.36,.075,"walnut",.017);
        box("bench-foot",x,.019,z,.115,.038,.1,"navy",.012);
      }
      box("bench-cross-brace",0,.155,0,1.04,.065,.10,"oak",.013);
      box("bench-frame",0,.359,0,w-.065,.07,d-.045,"oak",.018);
      box("bench-seat",0,.403,0,w,.094,d,"navy",.03);
      break;
    case "gym-water":
      box("water-plinth",0,.04,0,w,.08,d,"navy",.025);
      box("dispenser-body",0,.445,-.032,w-.035,.75,d-.075,"cream",.035);
      box("dispenser-top",0,.825,-.026,w-.055,.13,d-.075,"oak",.025);
      box("drip-shelf",0,.54,.202,w-.075,.055,.146,"navy",.017);
      box("dispense-panel",0,.69,.226,.36,.19,.075,"slate",.018);
      cyl("water-tap-cold",-.07,.602,.237,.026,.075,"blue");
      cyl("water-tap-hot",.07,.602,.237,.026,.075,"rose");
      box("status-light",0,.737,.265,.095,.024,.014,"mint",.008);
      // Opaque stylised blue reservoir works with vertex-colour batching.
      cyl("reservoir-neck",0,.919,-.032,.092,.075,"blue","y",12);
      cyl("reservoir",0,1.085,-.032,.186,.26,"sky","y",16);
      cyl("reservoir-cap",0,1.2325,-.032,.103,.035,"cream","y",12);
      break;
  }
  return Array.from(materials.values());
}
