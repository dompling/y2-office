import * as THREE from "three";
/** Render-only instances. Original meshes remain addressable and retain the
 * exact same GPU geometry/material, transform and raycast shape. This layer
 * is used only by explicitly enabled building-pick rays, never cameras. */
export const STATIC_PICK_LAYER = 29;
export const staticBatchEnabled=(search:string)=>new URLSearchParams(search).get("y2StaticBatch")!=="0";
type RecordBatch={ mesh:THREE.InstancedMesh; sources:THREE.Mesh[]; bounds:THREE.Sphere[]; sourceFrustumCulled:boolean; visibleIds:string[] };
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
  private readonly clip=new THREE.Matrix4();
  private readonly previousClip=new THREE.Matrix4();
  private readonly frustum=new THREE.Frustum();
  private hasPrevious=false;
  private culling=false;
  private dirty=true;
  constructor(scene:THREE.Scene,rooms:readonly THREE.Object3D[],excluded:ReadonlySet<THREE.Object3D>,cellMeters?:number){
    if(cellMeters!==undefined&&(!Number.isFinite(cellMeters)||cellMeters<1||cellMeters>12))throw new Error("Invalid static batch spatial cell");
    this.root.name="gamecore:static-render-batches";
    scene.updateMatrixWorld(true);
    // Explicit map-authored room boundaries: never instance across rooms
    // or floors. Overlaps are deduplicated, and protected objects excluded.
    const claimed=new Set<THREE.Mesh>();
    for(const room of rooms){
      const groups=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]>();
      room.traverse(o=>{
        if(!eligible(o,excluded)||claimed.has(o))return;
        let cell="";
        if(cellMeters!==undefined){
          if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();
          const center=o.geometry.boundingSphere!.center.clone().applyMatrix4(o.matrixWorld);
          if(!Number.isFinite(center.x)||!Number.isFinite(center.z))return;
          cell=Math.floor(center.x/cellMeters)+","+Math.floor(center.z/cellMeters);
        }
        const key=[o.geometry.uuid,o.material.uuid,o.castShadow,o.receiveShadow,o.renderOrder,o.frustumCulled,cell].join("/");
        const group=groups.get(key)??[];
        group.push(o);groups.set(key,group);
      });
      for(const [key,sources] of groups){
        if(sources.length<2)continue;
        const first=sources[0]!;
        const mesh=new THREE.InstancedMesh(first.geometry,first.material,sources.length);
        mesh.name="static-batch:"+room.name+":"+this.batches.length;
        mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
        mesh.renderOrder=first.renderOrder;mesh.frustumCulled=first.frustumCulled;
        mesh.userData.staticSourceIds=sources.map(o=>o.uuid);
        if(cellMeters!==undefined)mesh.userData.staticBatchCell={meters:cellMeters,id:key.slice(key.lastIndexOf("/")+1)};
        mesh.raycast=()=>{}; // all picking is on the unchanged original nodes
        for(const source of sources){claimed.add(source);source.layers.set(STATIC_PICK_LAYER);}
        const bounds=sources.map(source=>{
          if(!source.geometry.boundingSphere)source.geometry.computeBoundingSphere();
          return source.geometry.boundingSphere!.clone().applyMatrix4(source.matrixWorld);
        });
        this.root.add(mesh);this.batches.push({mesh,sources,bounds,sourceFrustumCulled:first.frustumCulled,visibleIds:[]});
        this.report.batches++;this.report.sources+=sources.length;this.report.savedSubmissions+=sources.length-1;
      }
    }
    scene.add(this.root);this.syncVisibility();
  }
  syncVisibility(){
    this.dirty=true;
    this.rebuild(this.culling?this.frustum:undefined);
  }
  /** In a no-shadow pass, apply the same bounding-sphere frustum test
   * that Three uses for each original mesh. On shadow-enabled devices keep
   * the full visible room so offscreen casters cannot lose their shadows.
   * Only camera/projection or room changes re-evaluate the cached bounds;
   * instance buffers update only when the membership actually changes. */
  prepareFrame(camera:THREE.Camera,allowPerInstanceCulling:boolean){
    if(!allowPerInstanceCulling){
      if(this.culling||this.dirty){this.culling=false;this.rebuild();}
      this.hasPrevious=false;this.dirty=false;return;
    }
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(!this.culling||!this.hasPrevious||this.dirty||!this.clip.equals(this.previousClip)){
      this.frustum.setFromProjectionMatrix(this.clip);
      this.culling=true;this.previousClip.copy(this.clip);this.hasPrevious=true;
      this.rebuild(this.frustum);this.dirty=false;
    }
  }
  private rebuild(frustum?:THREE.Frustum){
    for(const batch of this.batches){
      const {mesh,sources,bounds,sourceFrustumCulled,visibleIds}=batch;
      const indices:number[]=[],ids:string[]=[];
      for(let i=0;i<sources.length;i++){
        const source=sources[i]!;
        if(visible(source)&&(!frustum||!sourceFrustumCulled||frustum.intersectsSphere(bounds[i]!))){
          indices.push(i);ids.push(source.uuid);
        }
      }
      // Explicit per-source frustum already tested each original bounding
      // sphere. Avoid a second union-sphere rounding/cull in that mode.
      mesh.frustumCulled=!frustum&&sourceFrustumCulled;
      mesh.userData.staticFrustumCulling=!!frustum&&sourceFrustumCulled;
      if(ids.length===visibleIds.length&&ids.every((id,i)=>id===visibleIds[i])&&mesh.userData.staticVisibleSourceIds)continue;
      indices.forEach((index,i)=>mesh.setMatrixAt(i,sources[index]!.matrixWorld));
      mesh.count=ids.length;mesh.visible=ids.length>0;
      mesh.userData.staticVisibleSourceIds=ids;batch.visibleIds=ids;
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
