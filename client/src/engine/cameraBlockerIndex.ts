import * as THREE from "three";

type Entry={mesh:THREE.Mesh;bounds:THREE.Box3};
type Node={bounds:THREE.Box3;entries?:Entry[];left?:Node;right?:Node};

/** Static world-space AABB tree over the actual collision meshes. It is
 * conservative, not a replacement for exact triangle intersections:
 * every mesh that might intersect the finite ray is returned. */
export class CameraBlockerIndex {
  private readonly root:Node|null;
  private readonly fallback:THREE.Mesh[]=[];
  private readonly stack:(Node|null|undefined)[]=[];
  readonly size:number;
  constructor(meshes:readonly THREE.Mesh[]){
    this.size=meshes.length;
    const entries:Entry[]=[];
    for(const mesh of meshes){
      const bounds=new THREE.Box3().setFromObject(mesh);
      const values=[...bounds.min.toArray(),...bounds.max.toArray()];
      if(bounds.isEmpty()||!values.every(Number.isFinite)){this.fallback.push(mesh);continue;}
      // Include tiny numeric tolerance for planar walls and thin glass.
      bounds.expandByScalar(1e-5);entries.push({mesh,bounds});
    }
    this.root=this.build(entries);
  }
  private build(entries:Entry[]):Node|null {
    if(!entries.length)return null;
    const bounds=new THREE.Box3();for(const e of entries)bounds.union(e.bounds);
    if(entries.length<=6)return {bounds,entries};
    const extent=bounds.getSize(new THREE.Vector3());
    const axis=extent.x>=extent.y&&extent.x>=extent.z?"x":extent.y>=extent.z?"y":"z";
    entries.sort((a,b)=>(a.bounds.min[axis]+a.bounds.max[axis])-(b.bounds.min[axis]+b.bounds.max[axis]));
    const mid=Math.floor(entries.length/2);
    return {bounds,left:this.build(entries.slice(0,mid))!,right:this.build(entries.slice(mid))!};
  }
  private segmentHits(box:THREE.Box3,origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number){
    let min=0,max=maxDistance;
    for(const axis of ["x","y","z"] as const){
      const v=direction[axis],o=origin[axis],lo=box.min[axis],hi=box.max[axis];
      if(Math.abs(v)<1e-12){if(o<lo||o>hi)return false;continue;}
      let t0=(lo-o)/v,t1=(hi-o)/v;if(t0>t1)[t0,t1]=[t1,t0];
      min=Math.max(min,t0);max=Math.min(max,t1);if(max<min)return false;
    }
    return true;
  }
  /** Zero-allocation iterative traversal into a caller-owned array. */
  candidatesInto(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number,out:THREE.Mesh[]):THREE.Mesh[]{
    out.length=0;
    for(let i=0;i<this.fallback.length;i++){const m=this.fallback[i];if(m)out.push(m);}
    if(!this.root)return out;
    const stack=this.stack;
    stack.length=0;
    stack.push(this.root);
    while(stack.length>0){
      const node=stack.pop();
      if(!node||!this.segmentHits(node.bounds,origin,direction,maxDistance))continue;
      if(node.entries){
        for(let i=0;i<node.entries.length;i++){
          const e=node.entries[i];
          if(e&&this.segmentHits(e.bounds,origin,direction,maxDistance))out.push(e.mesh);
        }
      }else{
        if(node.left)stack.push(node.left);
        if(node.right)stack.push(node.right);
      }
    }
    return out;
  }
  candidates(origin:THREE.Vector3,direction:THREE.Vector3,maxDistance:number):THREE.Mesh[]{
    return this.candidatesInto(origin,direction,maxDistance,[]);
  }
}
