import * as THREE from "three";
/** One scene owns each GPU resource. SkeletonUtils clones share geometry and
 * maps; dispose each identity once, then explicitly close owned ImageBitmaps. */
export function disposeObjectTrees(roots: readonly THREE.Object3D[], borrowedGeometry:ReadonlySet<THREE.BufferGeometry>=new Set()) {
  const geometry = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const skeletons = new Set<THREE.Skeleton>();
  const textures = new Set<THREE.Texture>();
  const imageBitmaps = new Set<ImageBitmap>();
  for (const root of roots) root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry?.isBufferGeometry) geometry.add(mesh.geometry);
    if (o instanceof THREE.SkinnedMesh) skeletons.add(o.skeleton);
    const material = mesh.material;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      materials.add(m);
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  for (const t of textures) {
    const image = t.source?.data;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) imageBitmaps.add(image);
    t.dispose();
  }
  for (const m of materials) m.dispose();
  for (const g of geometry) if(!borrowedGeometry.has(g))g.dispose();
  for (const s of skeletons) s.dispose();
  for (const image of imageBitmaps) image.close();
}
