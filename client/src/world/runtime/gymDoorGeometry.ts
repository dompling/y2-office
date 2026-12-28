import * as THREE from "three";
import {expansionFence} from "../../../../server/src/world/expansion";
import {gymFence} from "../../../../server/src/world/gymExpansion";

type PortalBounds={readonly x0:number;readonly x1:number;readonly y0:number;readonly y1:number;readonly z0:number;readonly z1:number};
export const gymPortalBounds:PortalBounds=gymFence.portal;
type Vertex={world:THREE.Vector3;values:number[][]};
const names=["f01travertinecreammicrocement","f10champagnebrass","f07walnutedge"];
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"");

function split(poly:Vertex[],axis:"x"|"y"|"z",at:number,direction:number){
  const inside:Vertex[]=[],outside:Vertex[]=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i]!,b=poly[(i+1)%poly.length]!;
    const da=(a.world[axis]-at)*direction,db=(b.world[axis]-at)*direction;
    if(da>=0)inside.push(a);else outside.push(a);
    if((da>=0)!==(db>=0)){
      const t=da/(da-db),v={world:a.world.clone().lerp(b.world,t),values:a.values.map((p,k)=>p.map((x,j)=>x+(b.values[k]![j]!-x)*t))};
      inside.push(v);outside.push(v);
    }
  }
  return {inside,outside};
}
/** Same audited convex subtraction as the original center doorway, with
 * explicit support for the non-indexed result of that first subtraction.
 * Only the three named private ground envelope meshes are ever modified. */
function cutGymPortal(mesh:THREE.Mesh,door:PortalBounds){
  const source=mesh.geometry;
  const position=source.getAttribute("position"),count=source.index?.count??position?.count??0;
  if(mesh instanceof THREE.InstancedMesh||source.morphAttributes.position?.length||Array.isArray(mesh.material)||
    source.groups.length>0||source.drawRange.start!==0||source.drawRange.count<count||count===0||count%3!==0)
    throw Error("健身门原墙几何格式变化，拒绝切门");
  const attributes=Object.keys(source.attributes),attrs=attributes.map(n=>source.getAttribute(n));
  if(!position||position.itemSize!==3||attrs.some(a=>a instanceof THREE.InterleavedBufferAttribute||a.normalized||a.itemSize<1||a.itemSize>4||a.count!==position.count))throw Error("健身门原墙属性格式变化，拒绝切门");
  const planes=[["x",door.x0,1],["x",door.x1,-1],["y",door.y0,1],["y",door.y1,-1],["z",door.z0,1],["z",door.z1,-1]] as const;
  const output=attrs.map(()=>[] as number[]);
  function point(k:number):Vertex{
    const i=source.index?source.index.getX(k):k;
    return {world:new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld),
      values:attrs.map(a=>Array.from({length:a.itemSize},(_,j)=>a.array[i*a.itemSize+j]!))};
  }
  function emit(poly:Vertex[]){
    for(let i=1;i+1<poly.length;i++){
      const v=[poly[0]!,poly[i]!,poly[i+1]!];
      if(v[1]!.world.clone().sub(v[0]!.world).cross(v[2]!.world.clone().sub(v[0]!.world)).lengthSq()<1e-14)continue;
      for(const a of v)for(let k=0;k<attrs.length;k++)output[k]!.push(...a.values[k]!);
    }
  }
  for(let k=0;k<count;k+=3){
    let remainder=[point(k),point(k+1),point(k+2)];
    for(const [axis,at,direction] of planes){
      if(remainder.length<3)break;
      const s=split(remainder,axis,at,direction);emit(s.outside);remainder=s.inside;
    }
  }
  const result=new THREE.BufferGeometry();
  attributes.forEach((n,i)=>result.setAttribute(n,new THREE.Float32BufferAttribute(output[i]!,attrs[i]!.itemSize)));
  if(result.getAttribute("normal"))result.normalizeNormals();
  result.computeBoundingBox();result.computeBoundingSphere();
  return result;
}
type RayPoint=readonly [number,number];
const rays=(root:THREE.Object3D,points:readonly RayPoint[])=>{
  const sides=new Map<THREE.Material,THREE.Side>();
  root.traverse(n=>{if(n instanceof THREE.Mesh)for(const m of Array.isArray(n.material)?n.material:[n.material]){
    if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}
  }});
  try{return points.map(([x,y])=>new THREE.Raycaster(new THREE.Vector3(x,y,6.31),new THREE.Vector3(0,0,1),0,.7)
    .intersectObject(root,true).filter(h=>h.object instanceof THREE.Mesh).length);}
  finally{for(const [m,side] of sides)m.side=side;}
};
export type GymDoorProof={before:number[];after:number[];outsideBefore:number[];outsideAfter:number[];changed:string[]};
/** Verify the whole narrow opening and keep the existing artwork, adjacent
 * wall, upper floor and the original center doorway exactly as found.
 * A failed proof restores the original geometry references atomically. */
export function openAuthoredGymDoor(building:THREE.Object3D):GymDoorProof{
  const door=gymPortalBounds;
  if(door.x0!==-7.65||door.x1!==-6.50||door.y0!==0||door.y1!==2.4||door.z0!==6.45||door.z1!==6.78)throw Error("健身门围栏未经几何认证");
  building.updateMatrixWorld(true);
  const ground:THREE.Object3D[]=[];
  building.traverse(n=>{if(normalize(n.name).startsWith("01ground"))ground.push(n);});
  if(ground.length!==1)throw Error("原楼一层结构变化");
  const env=ground[0]!.children.filter(n=>normalize(n.name)==="envelope1");
  if(env.length!==1)throw Error("原楼外墙结构变化");
  const targets=names.map(n=>env[0]!.children.filter((o):o is THREE.Mesh=>o instanceof THREE.Mesh&&!Array.isArray(o.material)&&normalize(o.material.name)===n));
  if(targets.some(t=>t.length!==1))throw Error("健身门外墙/包边材料不匹配");
  const opening=[-7.62,-7.45,-7.25,-7.075,-6.9,-6.7,-6.53].flatMap(x=>[.03,.3,1.1,1.8,2.15,2.37].map(y=>[x,y] as const));
  const outside:RayPoint[]=[[-7.70,1.1],[-7.70,.08],[-6.47,1.1],[-6.4,2.1],[-5.9,2.1],[-5.4,1.1],[-7.075,2.55],
    [-7.075,4.15],[-7.075,5.5],[-6.4,6.1],[-.7,.3],[0,1.1],[.7,1.8],[-2,1.1],[2,1.1],[0,2.7]];
  const before=rays(building,opening),outsideBefore=rays(building,outside);
  if(before.some(n=>n<1)||outsideBefore.slice(0,7).some(n=>n<1))throw Error("健身门原墙不是已认证连续墙");
  const changes:{mesh:THREE.Mesh;old:THREE.BufferGeometry;next:THREE.BufferGeometry}[]=[];
  try{
    for(const mesh of targets.flat())changes.push({mesh,old:mesh.geometry,next:cutGymPortal(mesh,door)});
    for(const c of changes)c.mesh.geometry=c.next;
    building.updateMatrixWorld(true);
    const after=rays(building,opening),outsideAfter=rays(building,outside);
    if(after.some(n=>n!==0)||outsideAfter.some((n,i)=>n!==outsideBefore[i]))throw Error("健身门穿透认证失败或误伤邻近墙体");
    const retained=new Set<THREE.BufferGeometry>();building.traverse(n=>{if(n instanceof THREE.Mesh)retained.add(n.geometry);});
    for(const g of new Set(changes.map(c=>c.old)))if(!retained.has(g))g.dispose();
    return {before,after,outsideBefore,outsideAfter,changed:changes.map(c=>c.mesh.name)};
  }catch(err){
    for(const c of changes){c.mesh.geometry=c.old;c.next.dispose();}
    building.updateMatrixWorld(true);throw err;
  }
}
export type ExpansionPortalId="cardroom"|"gym";
export type ExpansionPortalVisual={root:THREE.Group;frame:THREE.Group;leaves:THREE.Group[];setOpenness(openness:number):void};
/** Real swing doors, local hinge axes, exact fixed portal dimensions.
 * Both leaves swing toward +Z (annex) and never swing into the office.
 * Frames sit outside the cut's x bounds and above the head clearance.
 * Caller owns interaction/collision state and normal map disposal. */
export function buildExpansionPortal(id:ExpansionPortalId,openness=1):ExpansionPortalVisual{
  if(id!=="cardroom"&&id!=="gym")throw Error("未知扩建门");
  const b:PortalBounds=id==="cardroom"?expansionFence.doorway:gymPortalBounds;
  const width=b.x1-b.x0,height=b.y1-b.y0,half=width/2,center=(b.x0+b.x1)/2,z=(b.z0+b.z1)/2;
  const root=new THREE.Group();root.name="expansion-door-"+id;root.userData.portalId=id;root.position.set(center,b.y0,z);
  const frame=new THREE.Group();frame.name="door-frame";root.add(frame);
  const m=(color:number,roughness=.68,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const oak=m(0xc9a173),walnut=m(0x8d6846),brass=m(0xc3a06b,.4,.45),panel=m(0xe4d7bd);
  const glass=new THREE.MeshStandardMaterial({color:0x9dbfc0,transparent:true,opacity:.56,roughness:.22,depthWrite:false});
  const box=(parent:THREE.Group,name:string,x:number,y:number,zz:number,w:number,h:number,d:number,mat:THREE.Material)=>{
    const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.name=name;o.position.set(x,y,zz);o.castShadow=o.receiveShadow=true;parent.add(o);return o;
  };
  const jamb=.035;
  for(const side of [-1,1])box(frame,"portal-jamb",side*(half+jamb/2),height/2,0,jamb,height,b.z1-b.z0,walnut);
  box(frame,"portal-header",0,height+.025,0,width+2*jamb,.05,b.z1-b.z0,walnut);
  const double=id==="cardroom",sides=double?[-1,1]:[-1],leaves:THREE.Group[]=[];
  for(const side of sides){
    const pivot=new THREE.Group();pivot.name="door-leaf-"+(side===-1?"left":"right");root.add(pivot);leaves.push(pivot);
    pivot.position.set(side*(half-.035),0,0);
    const sign=-side;
    const leafWidth=double?half-.035:width-.07;
    const low=.018,high=height-.025,hh=high-low,mid=(low+high)/2,t=.045,rail=.075;
    box(pivot,"leaf-hinge-stile",sign*rail/2,mid,0,rail,hh,t,oak);
    box(pivot,"leaf-latch-stile",sign*(leafWidth-rail/2),mid,0,rail,hh,t,oak);
    // Side rails do not overlap other coplanar surfaces. Lower opaque panel
    // and a real translucent upper pane leave a visibly framed door.
    const inside=leafWidth-2*rail,x=sign*leafWidth/2,split=1.065;
    box(pivot,"leaf-bottom-rail",x,low+rail/2,0,inside,rail,t,oak);
    box(pivot,"leaf-top-rail",x,high-rail/2,0,inside,rail,t,oak);
    box(pivot,"leaf-mid-rail",x,split,0,inside,rail,t,walnut);
    const lower0=low+rail,lower1=split-rail/2,upper0=split+rail/2,upper1=high-rail;
    box(pivot,"leaf-lower-panel",x,(lower0+lower1)/2,0,inside,lower1-lower0,.035,panel);
    box(pivot,"leaf-upper-pane",x,(upper0+upper1)/2,0,inside,upper1-upper0,.018,glass);
    for(const zz of [-.034,.034])box(pivot,"leaf-handle",sign*(leafWidth-.040),1.00,zz,.030,.135,.022,brass);
    // Small exposed hinge plates visually anchor the rotation on the jamb.
    for(const y of [.32,1.95])box(pivot,"leaf-hinge",sign*.015,y,0,.025,.11,.054,brass);
  }
  const setOpenness=(value:number)=>{
    if(!Number.isFinite(value)||value<0||value>1)throw Error("无效扩建门开度");
    for(let i=0;i<leaves.length;i++)leaves[i]!.rotation.y=sides[i]!*Math.PI/2*value;
    root.updateMatrixWorld(true);
  };
  setOpenness(openness);
  return {root,frame,leaves,setOpenness};
}
