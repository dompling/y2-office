import * as THREE from "three";
/** Render-only instances. Original meshes remain addressable and retain the
 * exact same GPU geometry/material, transform and raycast shape. This layer
 * is used only by explicitly enabled building-pick rays, never cameras. */
export const STATIC_PICK_LAYER = 29;
export const staticBatchEnabled=(search:string)=>new URLSearchParams(search).get("y2StaticBatch")!=="0";
type RecordBatch={ mesh:THREE.InstancedMesh; sources:THREE.Mesh[] };
export type StaticBatchReport={batches:number;sources:number;savedSubmissions:number};
const visible=(o:THREE.Object3D)=>{for(let p:THREE.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true;};
function eligible(o:THREE.Object3D,excluded:ReadonlySet<THREE.Object3D>):o is THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial> {
  if(!(o instanceof THREE.Mesh)||o instanceof THREE.SkinnedMesh||o instanceof THREE.InstancedMesh||
      excluded.has(o)||o.layers.mask!==1||!!o.morphTargetInfluences?.length||
      !(o.material instanceof THREE.MeshStandardMaterial))return false;
  const m=o.material;
  if(m.transparent||m.alphaTest>0||!m.depthWrite||!m.depthTest||!m.visible||m.side===THREE.BackSide||
     o.onBeforeRender!==THREE.Object3D.prototype.onBeforeRender||o.onAfterRender!==THREE.Object3D.prototype.onAfterRender||
     o.customDepthMaterial||o.customDistanceMaterial||
     o.geometry.drawRange.start!==0||Number.isFinite(o.geometry.drawRange.count))return false;
  // Three instancing doesn't support negative determinant transforms, and
  // its normal transform assumes orthogonal local basis columns (no shear).
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  o.matrixWorld.extractBasis(a,b,c);
  if(o.matrixWorld.determinant()<=0||Math.min(a.length(),b.length(),c.length())<1e-8)return false;
  a.normalize();b.normalize();c.normalize();
  return Math.max(Math.abs(a.dot(b)),Math.abs(a.dot(c)),Math.abs(b.dot(c)))<1e-5;
}
export class StaticMapBatches {
  readonly root=new THREE.Group();
  readonly report:StaticBatchReport={batches:0,sources:0,savedSubmissions:0};
  private readonly batches:RecordBatch[]=[];
  constructor(scene:THREE.Scene,rooms:readonly THREE.Object3D[],excluded:ReadonlySet<THREE.Object3D>){
    this.root.name="gamecore:static-render-batches";
    scene.updateMatrixWorld(true);
    // Explicit map-authored room boundaries: never instance across rooms
    // or floors. Overlaps are deduplicated, and protected objects excluded.
    const claimed=new Set<THREE.Mesh>();
    for(const room of rooms){
      const groups=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]>();
      room.traverse(o=>{
        if(!eligible(o,excluded)||claimed.has(o))return;
        const key=[o.geometry.uuid,o.material.uuid,o.castShadow,o.receiveShadow,o.renderOrder,o.frustumCulled].join("/");
        const group=groups.get(key)??[];
        group.push(o);groups.set(key,group);
      });
      for(const sources of groups.values()){
        if(sources.length<2)continue;
        const first=sources[0]!;
        const mesh=new THREE.InstancedMesh(first.geometry,first.material,sources.length);
        mesh.name="static-batch:"+room.name+":"+this.batches.length;
        mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
        mesh.renderOrder=first.renderOrder;mesh.frustumCulled=first.frustumCulled;
        mesh.userData.staticSourceIds=sources.map(o=>o.uuid);
        mesh.raycast=()=>{}; // all picking is on the unchanged original nodes
        for(const source of sources){claimed.add(source);source.layers.set(STATIC_PICK_LAYER);}
        this.root.add(mesh);this.batches.push({mesh,sources});
        this.report.batches++;this.report.sources+=sources.length;this.report.savedSubmissions+=sources.length-1;
      }
    }
    scene.add(this.root);this.syncVisibility();
  }
  syncVisibility(){
    for(const {mesh,sources} of this.batches){
      let count=0;const ids:string[]=[];
      for(const source of sources)if(visible(source)){
        mesh.setMatrixAt(count++,source.matrixWorld);ids.push(source.uuid);
      }
      mesh.count=count;mesh.visible=count>0;
      mesh.userData.staticVisibleSourceIds=ids;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingBox();mesh.computeBoundingSphere();
    }
  }
  /** Restore original layers. Shared source geometry/materials belong to the
   * map; only instance-specific buffers are disposed here. Idempotent. */
  dispose(){
    for(const {mesh,sources} of this.batches.splice(0)){
      for(const source of sources)source.layers.set(0);
      mesh.dispose();this.root.remove(mesh);
    }
    this.root.removeFromParent();
  }
}
