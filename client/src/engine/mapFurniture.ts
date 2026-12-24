import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type XYZ=readonly [number,number,number];
export interface FurnitureVolume {
  min:XYZ;max:XYZ;
  /** Rounded shape in normalized dimensions; preserves full seat height. */
  round:number;
  /** Backrest rake, in normalized local z per local y. */
  rake?:number;
}
export interface FurnitureRule {
  ancestor:string;material:string;
  count:number;vertices:number;
  volumes:readonly FurnitureVolume[];
  /** Optional local replacement paint, not applied to other meshes sharing the material. */
  color?:number;
}
export interface FurnitureProfile {
  rules:readonly FurnitureRule[];
  /** Existing task artwork remains a separate plane with original texture and hotspot. */
  taskTv?: {material:string;body:FurnitureVolume;color:number;led:FurnitureVolume;ledColor:number};
}
export function validateFurniture(profile:FurnitureProfile|undefined):string|null {
  if(!profile)return null;
  const unit=(n:number)=>Number.isFinite(n)&&n>=.01&&n<=.48;
  const color=(n:number)=>Number.isInteger(n)&&n>=0&&n<=0xffffff;
  const xyz=(a:XYZ)=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<20);
  const vol=(v:FurnitureVolume)=>xyz(v.min)&&xyz(v.max)&&v.min.every((n,i)=>n<v.max[i]!)&&unit(v.round)&&
    (v.rake===undefined||(Number.isFinite(v.rake)&&Math.abs(v.rake)<=2));
  if(!Array.isArray(profile.rules)||profile.rules.length>12)return "Invalid furniture rule list";
  for(const r of profile.rules)if(!r.ancestor||!r.material||!Number.isInteger(r.count)||r.count<1||r.count>18||
    !Number.isInteger(r.vertices)||r.vertices<1||r.vertices>10000||!Array.isArray(r.volumes)||r.volumes.length<1||r.volumes.length>10||
    !r.volumes.every(vol)||(r.color!==undefined&&!color(r.color)))return "Invalid furniture rule";
  if(profile.taskTv&&(!profile.taskTv.material||!vol(profile.taskTv.body)||!vol(profile.taskTv.led)||
    !color(profile.taskTv.color)||!color(profile.taskTv.ledColor)))return "Invalid task TV";
  return null;
}
const norm=(n:string)=>n.toLowerCase().replace(/[^a-z0-9]/g,"");
const hasAncestor=(o:THREE.Object3D,name:string)=>{
  const key=norm(name);
  for(let a:THREE.Object3D|null=o;a;a=a.parent)if(norm(a.name).includes(key))return true;
  return false;
};
const boxFor=(v:FurnitureVolume)=>{
  const box=new THREE.Box3(new THREE.Vector3(...v.min),new THREE.Vector3(...v.max));
  // A normalized rounded cube is scaled anisotropically to produce visibly
  // rounded tabletop footprints without increasing tabletop thickness.
  const g=new RoundedBoxGeometry(1,1,1,2,v.round);
  if(v.rake){
    g.applyMatrix4(new THREE.Matrix4().set(1,0,0,0,0,1,0,0,0,v.rake,1,0,0,0,0,1));
  }
  g.computeBoundingBox();const orig=g.boundingBox!;
  const size=box.getSize(new THREE.Vector3()).divide(orig.getSize(new THREE.Vector3()));
  const centre=orig.getCenter(new THREE.Vector3());
  g.translate(-centre.x,-centre.y,-centre.z);g.scale(size.x,size.y,size.z);
  const pos=box.getCenter(new THREE.Vector3());g.translate(pos.x,pos.y,pos.z);
  g.clearGroups();g.computeBoundingBox();g.computeBoundingSphere();
  return g;
};
const bounds=(volumes:readonly FurnitureVolume[])=>{
  const b=new THREE.Box3();for(const v of volumes){b.expandByPoint(new THREE.Vector3(...v.min));b.expandByPoint(new THREE.Vector3(...v.max));}return b;
};
const sameBounds=(a:THREE.Box3,b:THREE.Box3)=>a.min.distanceTo(b.min)<.003&&a.max.distanceTo(b.max)<.003;
/** Replace supported primitive geometry at original local bounds only. The
 * GLB scene nodes, transforms, screen art, collision and seat anchors remain.
 * Cache each rebuilt instance geometry by source geometry identity. */
export function applyFurniture(root:THREE.Object3D,profile:FurnitureProfile|undefined){
  if(!profile)return {replaced:0,tv:0,details:[] as string[]};
  const issue=validateFurniture(profile);if(issue)throw Error(issue);
  const meshes:THREE.Mesh[]=[];root.traverse(o=>{if(o instanceof THREE.Mesh)meshes.push(o);});
  const replacements=new Map<THREE.BufferGeometry,THREE.BufferGeometry>();
  const paints=new Map<THREE.Material,Map<number,THREE.Material>>();
  let replaced=0;const details:string[]=[];
  const plans=profile.rules.map(rule=>{
    const matched=meshes.filter(m=>!Array.isArray(m.material)&&m.material.name===rule.material&&hasAncestor(m,rule.ancestor));
    // Fail closed on a differently structured asset. No unverified shape substitution.
    if(matched.length!==rule.count)throw Error("Furniture source changed: "+rule.ancestor+"/"+rule.material+" count "+matched.length);
    for(const m of matched){
      const old=m.geometry;
      old.computeBoundingBox();
      if(old.attributes.position?.count!==rule.vertices||!old.boundingBox||!sameBounds(old.boundingBox,bounds(rule.volumes)))
        throw Error("Furniture source bounds changed: "+rule.ancestor+"/"+rule.material);
    }
    return {rule,matched};
  });
  const tvScreen=profile.taskTv?meshes.filter(m=>!Array.isArray(m.material)&&m.material.name===profile.taskTv!.material):[];
  if(profile.taskTv&&(tvScreen.length!==1||!tvScreen[0]!.parent))throw Error("Task TV source artwork absent");
  for(const {rule,matched} of plans){
    for(const m of matched){
      const old=m.geometry;
      let next=replacements.get(old);
      if(!next){
        const parts=rule.volumes.map(boxFor);
        next=mergeGeometries(parts);for(const p of parts)p.dispose();
        if(!next)throw Error("Cannot merge rounded furniture");
        next.computeBoundingBox();next.computeBoundingSphere();
        if(!sameBounds(next.boundingBox!,old.boundingBox!)){next.dispose();throw Error("Rounded furniture exceeds source bounds");}
        replacements.set(old,next);
      }
      m.geometry=next;
      if(rule.color!==undefined&&m.material instanceof THREE.MeshStandardMaterial){
        const orig=m.material;
        let variants=paints.get(orig);if(!variants){variants=new Map();paints.set(orig,variants);}
        let paint=variants.get(rule.color);
        if(!paint){const mat=orig.clone();mat.color.setHex(rule.color);mat.roughness=.8;mat.metalness=.04;paint=mat;variants.set(rule.color,mat);}
        m.material=paint;
      }
      replaced++;
    }
    details.push(rule.ancestor+"/"+rule.material+":"+matched.length);
  }
  // Old GPU geometry no longer referenced by any existing node is released.
  const used=new Set(meshes.map(m=>m.geometry));
  for(const old of replacements.keys())if(!used.has(old))old.dispose();
  for(const old of paints.keys())if(!meshes.some(m=>m.material===old))old.dispose();
  let tv=0;
  if(profile.taskTv){
    const def=profile.taskTv,anchor=tvScreen[0]!;
    // Add a molded enclosure behind the existing content plane, without
    // moving the panel, its hotspot or the existing task badge.
    const body=new THREE.Mesh(boxFor(def.body),new THREE.MeshStandardMaterial({color:def.color,roughness:.76,metalness:.08}));
    const led=new THREE.Mesh(boxFor(def.led),new THREE.MeshStandardMaterial({color:def.ledColor,roughness:.7,emissive:def.ledColor,emissiveIntensity:.18}));
    body.name="TaskTV_RoundedHousing";led.name="TaskTV_StatusLight";
    for(const mesh of [body,led]){
      mesh.position.copy(anchor.position);mesh.quaternion.copy(anchor.quaternion);mesh.scale.copy(anchor.scale);
      anchor.parent!.add(mesh);
    }
    tv=1;
  }
  return {replaced,tv,details};
}
