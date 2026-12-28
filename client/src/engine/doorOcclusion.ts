import * as THREE from "three";

/** The only dynamic candidates are the generated portal leaves. Frames
 * remain ordinary static occluders. No materials, opacity, collision,
 * scene-graph visibility, or pick targets are changed by this helper. */
export type DoorOcclusionPortal={
  readonly root:THREE.Group;
  readonly leaves:readonly THREE.Group[];
};
type Part={mesh:THREE.Mesh;visible:boolean;local:THREE.Box3};
type Leaf={
  hinge:THREE.Group;parts:Part[];swept:THREE.Box3;localBounds:THREE.Box3;
  quaternion:THREE.Quaternion;visible:boolean;
};
type Entry={portal:DoorOcclusionPortal;parent:THREE.Object3D|null;leaves:Leaf[]};
const visibleInWorld=(o:THREE.Object3D):boolean=>{
  for(let p:THREE.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;
  return true;
};
/** A conservative local swept box: radius about actual local hinge and
 * complete vertical range of all its meshes. It covers any door angle,
 * independent of the angle used when this portal was registered. */
function register(portal:DoorOcclusionPortal):Entry{
  portal.root.updateWorldMatrix(true,true);
  const leaves=portal.leaves.map(hinge=>{
    if(hinge.parent!==portal.root)throw Error("Dynamic door hinge must be a direct portal child");
    const parts:Part[]=[],combined=new THREE.Box3();
    const inverse=new THREE.Matrix4().copy(hinge.matrixWorld).invert(),matrix=new THREE.Matrix4(),box=new THREE.Box3();
    hinge.traverse(o=>{
      if(!(o instanceof THREE.Mesh))return;
      const position=o.geometry.getAttribute("position");
      if(!position)throw Error("Dynamic door leaf geometry has no positions");
      box.setFromBufferAttribute(position as THREE.BufferAttribute).applyMatrix4(matrix.multiplyMatrices(inverse,o.matrixWorld));
      combined.union(box);parts.push({mesh:o,visible:visibleInWorld(o),local:box.clone()});
    });
    if(combined.isEmpty()||!parts.length)throw Error("Dynamic door leaf is empty");
    const r=Math.hypot(Math.max(Math.abs(combined.min.x),Math.abs(combined.max.x)),Math.max(Math.abs(combined.min.z),Math.abs(combined.max.z)))+.001;
    const swept=new THREE.Box3(
      new THREE.Vector3(hinge.position.x-r,hinge.position.y+combined.min.y-.001,hinge.position.z-r),
      new THREE.Vector3(hinge.position.x+r,hinge.position.y+combined.max.y+.001,hinge.position.z+r));
    return {hinge,parts,swept,localBounds:combined,quaternion:hinge.quaternion.clone(),visible:visibleInWorld(hinge)};
  });
  return {portal,parent:portal.root.parent,leaves};
}
function segmentHits(box:THREE.Box3,origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number){
  let lower=0,upper=maxDistance;
  for(const axis of ["x","y","z"] as const){
    const v=direction[axis],o=origin[axis],lo=box.min[axis],hi=box.max[axis];
    if(Math.abs(v)<1e-12){if(o<lo||o>hi)return false;continue;}
    let t0=(lo-o)/v,t1=(hi-o)/v;if(t0>t1)[t0,t1]=[t1,t0];
    lower=Math.max(lower,t0);upper=Math.min(upper,t1);if(upper<lower)return false;
  }
  return true;
}
/** Bounded dynamic broad phase for the existing OcclusionFadeController.
 * Read version every frame (only three hinges and their cached mesh list,
 * no raycast or matrix update). When the regular controller's throttled
 * interval allows detection, appendCandidatesInto combines candidates with
 * its static BVH results. Exact triangle raycasts and fade/hysteresis stay
 * in that one controller so the total mobile detection rate remains <=8Hz.
 * Registering late-mounted portals also changes the version. */
export class DoorOcclusionCandidates {
  private readonly entries=new Map<string,Entry>();
  private readonly partLeaf=new WeakMap<THREE.Mesh,Leaf>();
  private readonly worldBox=new THREE.Box3();
  private readonly inverse=new THREE.Matrix4();
  private readonly localStart=new THREE.Vector3();
  private readonly localEnd=new THREE.Vector3();
  private readonly localDirection=new THREE.Vector3();
  private revision=0;
  constructor(private readonly portals:ReadonlyMap<string,DoorOcclusionPortal>){}
  get version(){
    let changed=false;
    for(const [id,entry] of this.entries){
      if(this.portals.get(id)!==entry.portal){this.entries.delete(id);changed=true;}
    }
    for(const [id,portal] of this.portals){
      let entry=this.entries.get(id);
      if(!entry){entry=register(portal);this.entries.set(id,entry);for(const leaf of entry.leaves)for(const part of leaf.parts)this.partLeaf.set(part.mesh,leaf);changed=true;}
      if(entry.parent!==portal.root.parent){entry.parent=portal.root.parent;changed=true;}
      for(const l of entry.leaves){
        const visible=visibleInWorld(l.hinge);
        if(l.visible!==visible){l.visible=visible;changed=true;}
        if(!l.quaternion.equals(l.hinge.quaternion)){l.quaternion.copy(l.hinge.quaternion);changed=true;}
        for(const p of l.parts){
          const v=visible&&visibleInWorld(p.mesh);
          if(p.visible!==v){p.visible=v;changed=true;}
        }
      }
    }
    if(changed)this.revision++;
    return this.revision;
  }
  /** All visible pieces of the *same* actual hinged leaf are one visual
   * obstacle. A ray hitting the lower panel must not leave the adjacent
   * upper glass/frame of that leaf opaque across the character. No other
   * leaf, portal frame, wall, or collision geometry is affected. */
  expandHitInto(mesh:THREE.Mesh,out:Set<THREE.Mesh>){
    const leaf=this.partLeaf.get(mesh);if(!leaf)return;
    for(const part of leaf.parts)if(part.visible)out.add(part.mesh);
  }
  /** Append only; never clear caller-owned static BVH query results.
   * Matrices are refreshed at this bounded query, not every render frame. */
  appendCandidatesInto(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number,out:THREE.Mesh[]):THREE.Mesh[]{
    if(!(maxDistance>0))return out;
    void this.version;
    for(const e of this.entries.values()){
      if(!visibleInWorld(e.portal.root))continue;
      e.portal.root.updateWorldMatrix(true,false);
      for(const l of e.leaves){
        if(!l.visible)continue;
        this.worldBox.copy(l.swept).applyMatrix4(e.portal.root.matrixWorld);
        if(!segmentHits(this.worldBox,origin,direction,maxDistance))continue;
        l.hinge.updateWorldMatrix(false,false);
        this.worldBox.copy(l.localBounds).applyMatrix4(l.hinge.matrixWorld);
        if(!segmentHits(this.worldBox,origin,direction,maxDistance))continue;
        // One inverse per leaf. Intersect its cached conservative part
        // boxes in hinge-local space: the exact downstream triangle ray
        // still determines hits; no leaf part on that segment is discarded.
        this.inverse.copy(l.hinge.matrixWorld).invert();
        this.localStart.copy(origin).applyMatrix4(this.inverse);
        this.localEnd.copy(origin).addScaledVector(direction,maxDistance).applyMatrix4(this.inverse);
        this.localDirection.subVectors(this.localEnd,this.localStart);
        const localDistance=this.localDirection.length();if(localDistance<1e-8)continue;
        this.localDirection.multiplyScalar(1/localDistance);
        for(const p of l.parts)if(p.visible&&segmentHits(p.local,this.localStart,this.localDirection,localDistance)&&!out.includes(p.mesh)){
          p.mesh.updateWorldMatrix(false,false);out.push(p.mesh);
        }
      }
    }
    return out;
  }
}
