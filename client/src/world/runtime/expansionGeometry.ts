import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {expansionFence,type CompiledExpansion} from "../../../../server/src/world/expansion";
import type {Solid} from "../domain/compile";
import {buildGymEquipment} from "./gymEquipment";
import {gymFence} from "../../../../server/src/world/gymExpansion";

type Vertex={world:THREE.Vector3;values:number[][]};
const door=expansionFence.doorway;
const planes=[["x",door.x0,1],["x",door.x1,-1],["y",door.y0,1],["y",door.y1,-1],["z",door.z0,1],["z",door.z1,-1]] as const;
function splitPolygon(poly:Vertex[],axis:"x"|"y"|"z",at:number,direction:number){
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
/** Cut only the fixed doorway box from a known authored mesh, preserving
 * all interpolated attributes and material. No global clipping plane. */
function cutPortal(mesh:THREE.Mesh){
  const source=mesh.geometry;
  if(mesh instanceof THREE.InstancedMesh||!source.index||source.morphAttributes.position?.length||
    Array.isArray(mesh.material)||source.groups.length>0||source.drawRange.start!==0||
    source.drawRange.count<source.index.count)throw Error("原墙几何格式变化，拒绝切门");
  const names=Object.keys(source.attributes);
  const attrs=names.map(n=>source.getAttribute(n));
  if(attrs.some(a=>a instanceof THREE.InterleavedBufferAttribute||a.normalized||a.itemSize<1||a.itemSize>4)||
     !names.includes("position")||attrs[names.indexOf("position")]?.itemSize!==3)
    throw Error("原墙属性格式变化，拒绝切门");
  const output=attrs.map(()=>[] as number[]);
  function vertex(i:number):Vertex{
    const p=new THREE.Vector3().fromBufferAttribute(source.getAttribute("position"),i).applyMatrix4(mesh.matrixWorld);
    return {world:p,values:attrs.map(a=>Array.from({length:a.itemSize},(_x,k)=>a.array[i*a.itemSize+k]!))};
  }
  function emit(poly:Vertex[]){
    for(let i=1;i+1<poly.length;i++){
      const vs=[poly[0]!,poly[i]!,poly[i+1]!];
      if(vs[1]!.world.clone().sub(vs[0]!.world).cross(vs[2]!.world.clone().sub(vs[0]!.world)).lengthSq()<1e-14)continue;
      for(const v of vs)for(let k=0;k<attrs.length;k++)output[k]!.push(...v.values[k]!);
    }
  }
  for(let k=0;k<source.index.count;k+=3){
    let remainder=[vertex(source.index.getX(k)),vertex(source.index.getX(k+1)),vertex(source.index.getX(k+2))];
    for(const [axis,at,direction] of planes){
      if(remainder.length<3)break;
      const s=splitPolygon(remainder,axis,at,direction);
      emit(s.outside);remainder=s.inside;
    }
  }
  const next=new THREE.BufferGeometry();
  for(let i=0;i<names.length;i++)next.setAttribute(names[i]!,new THREE.Float32BufferAttribute(output[i]!,attrs[i]!.itemSize));
  if(next.getAttribute("normal"))next.normalizeNormals();
  next.computeBoundingBox();next.computeBoundingSphere();
  return next;
}
function rayCount(root:THREE.Object3D,x:number,y:number){
  const ray=new THREE.Raycaster(new THREE.Vector3(x,y,6.31),new THREE.Vector3(0,0,1),0,.7);
  const sides=new Map<THREE.Material,THREE.Side>();
  root.traverse(n=>{if(n instanceof THREE.Mesh)for(const m of Array.isArray(n.material)?n.material:[n.material]){
    if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}
  }});
  try{return ray.intersectObject(root,true).filter(h=>h.object instanceof THREE.Mesh).length;}
  finally{for(const [m,side] of sides)m.side=side;}
}
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"");
export type DoorProof={before:number[];after:number[];outsideBefore:number[];outsideAfter:number[];changed:string[]};
/** Operates on a freshly loaded, private GLB instance only. If its known
 * structure or fixed entry proof changes, restore all geometry and fail.
 * Source asset, upper floor, other walls and navigation are not modified. */
export function openAuthoredDoor(building:THREE.Object3D):DoorProof{
  building.updateMatrixWorld(true);
  const ground=building.children.filter(n=>normalize(n.name).startsWith("01ground"));
  // Some GLB loaders retain the scene root group. Search only exact unique ground.
  if(!ground.length)building.traverse(n=>{if(normalize(n.name).startsWith("01ground"))ground.push(n);});
  if(ground.length!==1)throw Error("原楼一层结构变化");
  const envelopes=ground[0]!.children.filter(n=>normalize(n.name)==="envelope1");
  if(envelopes.length!==1)throw Error("原楼外墙结构变化");
  const env=envelopes[0]!;
  const names=["f01travertinecreammicrocement","f10champagnebrass","f07walnutedge"];
  const targets=names.map(n=>env.children.filter(o=>o instanceof THREE.Mesh&&
    normalize((o.material as THREE.Material).name)===n));
  if(targets.some(t=>t.length!==1))throw Error("外墙/包边材料不匹配");
  const opening=[-.7,0,.7].flatMap(x=>[.30,1.1,1.8].map(y=>[x,y] as const));
  const outside=[[-2,1.1],[2,1.1],[0,2.7],[-2,.08],[2,.08]] as const;
  const before=opening.map(([x,y])=>rayCount(building,x,y)),outsideBefore=outside.map(([x,y])=>rayCount(building,x,y));
  if(before.some(n=>n<1)||outsideBefore.slice(0,3).some(n=>n<1))throw Error("原楼门区不是已校验连续实体墙");
  const changes:{mesh:THREE.Mesh;old:THREE.BufferGeometry;next:THREE.BufferGeometry}[]=[];
  try{
    for(const o of targets.flat()){const mesh=o as THREE.Mesh;changes.push({mesh,old:mesh.geometry,next:cutPortal(mesh)});}
    changes.forEach(v=>v.mesh.geometry=v.next);building.updateMatrixWorld(true);
    const after=opening.map(([x,y])=>rayCount(building,x,y)),outsideAfter=outside.map(([x,y])=>rayCount(building,x,y));
    if(after.some(n=>n!==0)||outsideAfter.some((n,i)=>n!==outsideBefore[i]))throw Error("固定门洞未完全打通或误伤侧墙");
    const retained=new Set<THREE.BufferGeometry>();building.traverse(n=>{if(n instanceof THREE.Mesh)retained.add(n.geometry);});
    for(const g of new Set(changes.map(v=>v.old)))if(!retained.has(g))g.dispose();
    return {before,after,outsideBefore,outsideAfter,changed:changes.map(v=>v.mesh.name)};
  }catch(e){
    changes.forEach(v=>{v.mesh.geometry=v.old;v.next.dispose();});
    throw e;
  }
}

const mat=(color:number,roughness=.76,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
/** Disposable visuals from EXACT compiled collisions/seat coordinates.
 * All authored map geometry remains separate. No downloaded assets. */
export function buildExpansionVisual(c:CompiledExpansion){
  const root=new THREE.Group();root.name="Y2 expansion annex";
  const envelope=new THREE.Group();envelope.name="Expansion Envelope";
  const floor=new THREE.Group();floor.name="Expansion Floor";
  const contents=new THREE.Group();contents.name="Expansion Furniture";
  const details=new THREE.Group();details.name="Expansion Room Details";
  root.add(floor,envelope,contents,details);
  const materials={
    cream:mat(0xe9ded0),walnut:mat(0x936947),oak:mat(0xd6b28b),oakAlt:mat(0xcba27b),
    trim:mat(0x9f744c,.45,.52),teal:mat(0x1d5d59),felt:mat(0x577d8f),navy:mat(0x324965),
    leg:mat(0x6e5845,.55,.15),linen:mat(0xdccdba),ivory:mat(0xf3ecde),
  };
  function box(parent:THREE.Object3D,name:string,x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  const {originX,originZ,width,depth}=expansionFence,w=width/1000,d=depth/1000;
  box(floor,"安全承重层",originX+w/2,-.09,originZ+d/2,w,.18,d,materials.oak);
  if(c.hasGym){
    // Separate west-wing floor with actual independent original-wall portal.
    // No change to cardroom coordinates/material tiling.
    const gymMat=mat(0xbfc9c2,.9);
    if(typeof document!=="undefined"){
      const cv=document.createElement("canvas");cv.width=cv.height=256;const g=cv.getContext("2d");
      if(g){g.fillStyle="#b5beb7";g.fillRect(0,0,256,256);
        for(let row=0;row<4;row++)for(let col=0;col<4;col++){
          g.fillStyle=["#b7c2ba","#bec7be","#b0bdb5","#c3cbbf"][(row*5+col)%4]!;g.fillRect(col*64+1,row*64+1,62,62);
          g.fillStyle="#aab6ae";for(let i=0;i<35;i++){const x=(i*13+col*7+row*11)%60,y=(i*17+row*9)%60;g.fillRect(col*64+2+x,row*64+2+y,1,1);}
        }
        const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,3);gymMat.color.set(0xffffff);gymMat.map=t;
      }
    }
    box(floor,"健身房安全承重层",(gymFence.gymX0+gymFence.gymX1)/2,-.09,originZ+d/2,gymFence.gymWidth/1000,.18,d,gymMat);
    // Independently supported doorway bridge, not a new walkable garden.
    box(floor,"西翼门洞承重连接",gymFence.entry[0],-.085,6.60,gymFence.portal.x1-gymFence.portal.x0,.17,.22,gymMat);
    // A thin floor strip is laid on the independently cut door sill.
    const strip=mat(0xc1a077,.5,.25);
    box(details,"独立门铜色过渡条",gymFence.entry[0],.006,6.70,1.15,.012,.13,strip);
    // Two-sided, bounded doorway sign; never a collision/pick target.
    if(typeof document!=="undefined"){
      const cv=document.createElement("canvas");cv.width=512;cv.height=160;const g=cv.getContext("2d");
      if(g){g.fillStyle="#203f3b";g.fillRect(0,0,512,160);g.strokeStyle="#e8cd9b";g.lineWidth=7;g.strokeRect(10,10,492,140);g.fillStyle="#fff3dd";g.textAlign="center";
        g.font="bold 58px system-ui";g.fillText("健身房",256,70);g.font="bold 32px system-ui";g.fillText("Y2  FITNESS",256,123);}
      const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
      const signMat=new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide});
      for(const [z,yaw] of [[6.70-.088,Math.PI],[6.70+.088,0]] as const){const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.14,.36),signMat);sign.name="健身房标识";sign.position.set(gymFence.entry[0],2.64,z);sign.rotation.y=yaw;details.add(sign);}
    }
  }
  // Only visual grain in a single procedural CanvasTexture, no extra meshes.
  if(typeof document!=="undefined"){
    const tex=document.createElement("canvas");tex.width=256;tex.height=128;
    const g=tex.getContext("2d");
    if(g){
      const cols=["#d0ad84","#dcb88c","#cba47a","#d8b58d","#c9a47f"];
      for(let r=0;r<8;r++)for(let k=-1;k<5;k++){
        const x=k*64+(r%2)*32,y=r*16;g.fillStyle=cols[(r*3+k+5)%cols.length]!;g.fillRect(x,y,64,16);
        g.strokeStyle="#ac8b68";g.lineWidth=.65;g.strokeRect(x+.4,y+.4,63.2,15.2);
        for(let s=0;s<4;s++){g.strokeStyle="rgba(117,78,44,.10)";g.beginPath();g.moveTo(x+2,y+3+s*3);g.lineTo(x+61,y+3+s*3);g.stroke();}
      }
      const t=new THREE.CanvasTexture(tex);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(5,4);t.anisotropy=4;
      materials.oak.color.set(0xffffff);materials.oak.map=t;
    }
  }
  const wall=(s:Solid)=>box(envelope,s.id,(s.x0+s.x1)/2,(s.bottom+s.top)/2,(s.z0+s.z1)/2,s.x1-s.x0,s.top-s.bottom,s.z1-s.z0,materials.cream);
  c.solids.filter(s=>s.kind==="wall").forEach(wall);
  // Finish cut edges with narrow jambs, never encroach on 2.2m clear door.
  for(const x of [door.x0-.04,door.x1+.04])box(envelope,"portal-jamb",x,1.2,6.58,.08,2.4,.24,materials.walnut);
  box(envelope,"portal-header",0,2.44,6.58,2.36,.08,.24,materials.walnut);
  function cylinder(parent:THREE.Object3D,name:string,x:number,y:number,z:number,r:number,h:number,m:THREE.Material,n=16){
    const v=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,n),m);v.name=name;v.position.set(x,y,z);v.castShadow=v.receiveShadow=true;parent.add(v);return v;
  }
  const furnitureMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.75});
  for(const f of c.furniture){
    const holder=new THREE.Group();holder.name="annex-furniture-"+f.id;holder.position.set(...f.at);holder.rotation.y=f.yaw;contents.add(holder);
    const [fw,fh,fd]=f.asset.size.map(n=>n/1000) as [number,number,number];
    let gymMats:THREE.Material[]=[];
    if(f.asset.id.startsWith("gym-")){
      gymMats=buildGymEquipment(holder,f.asset.id,fw,fh,fd);
    }else if(f.asset.id==="annex-chair"){
      // Backless rounded stool avoids an unsupported rear-approach animation
      // crossing a tall backrest. Exact cushion top matches bound seat .45m.
      cylinder(holder,"seat-cushion",0,.40,0,.245,.10,materials.navy);
      for(const x of [-.145,.145])for(const z of [-.145,.145])cylinder(holder,"leg",x,.175,z,.034,.35,materials.leg,8);
    }else{
      const poker=f.asset.id==="annex-poker-table";
      box(holder,"wood-apron",0,fh-.10,0,fw,.14,fd,materials.walnut);
      box(holder,"felt-playing-surface",0,fh-.0175,0,fw-.11,.035,fd-.11,poker?materials.teal:materials.felt);
      // Border trim is below the playing surface, not coplanar.
      for(const z of [-1,1])box(holder,"brass-edge",0,fh-.034,z*(fd/2-.02),fw-.04,.008,.018,materials.trim);
      for(const x of [-1,1])for(const z of [-1,1])box(holder,"table-leg",x*(fw/2-.13),.305,z*(fd/2-.13),.09,.61,.09,materials.leg);
    }
    // One draw per furniture root, exact ancestor and per-seat bounds
    // preserved. No global chair merge (would destroy seat picking).
    const parts=holder.children.filter((n):n is THREE.Mesh=>n instanceof THREE.Mesh);
    const gs=parts.map(part=>{
      part.updateMatrix();const g=part.geometry.clone().applyMatrix4(part.matrix);
      const rgb=(part.material as THREE.MeshStandardMaterial).color;
      const c=new Float32Array(g.getAttribute("position").count*3);
      for(let i=0;i<c.length;i+=3){c[i]=rgb.r;c[i+1]=rgb.g;c[i+2]=rgb.b;}
      g.setAttribute("color",new THREE.BufferAttribute(c,3));return g;
    });
    const merged=mergeGeometries(gs,false);
    gs.forEach(g=>g.dispose());if(!merged)throw Error("家具视觉合批失败");
    parts.forEach(p=>{holder.remove(p);p.geometry.dispose();});gymMats.forEach(m=>m.dispose());
    const furnitureMesh=new THREE.Mesh(merged,furnitureMaterial);furnitureMesh.name=f.id;furnitureMesh.castShadow=furnitureMesh.receiveShadow=true;
    holder.add(furnitureMesh);
  }
  for(const m of [materials.navy,materials.leg,materials.felt,materials.teal,materials.trim,materials.linen,materials.ivory,materials.oakAlt])m.dispose();
  return {root,floor,envelope,contents,details};
}
