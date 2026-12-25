import * as THREE from "three";

/** Local visual copies for the selected avatar only. Never change shared
 * originals, textures, geometry, masks or other actors. */
export class RearAvatarFade {
  private root:THREE.Object3D|null=null;
  private originals=new Map<THREE.Mesh,THREE.Material|THREE.Material[]>();
  private copies=new Map<THREE.Material,THREE.Material>();

  clear(){
    for(const [mesh,material] of this.originals)mesh.material=material;
    for(const material of this.copies.values())material.dispose();
    this.originals.clear();this.copies.clear();this.root=null;
  }

  apply(root:THREE.Object3D|undefined,factor:number){
    if(root!==this.root||factor>=1)this.clear();
    if(!root||factor>=1)return;
    if(!this.root){
      this.root=root;
      const isolated=(material:THREE.Material)=>{
        let copy=this.copies.get(material);
        if(!copy){
          copy=material.clone();copy.transparent=true;copy.depthWrite=false;
          copy.alphaToCoverage=false;copy.needsUpdate=true;
          this.copies.set(material,copy);
        }
        return copy;
      };
      root.traverse(o=>{
        if(!(o instanceof THREE.Mesh))return;
        this.originals.set(o,o.material);
        o.material=Array.isArray(o.material)?o.material.map(isolated):isolated(o.material);
      });
    }
    for(const [source,copy] of this.copies){
      // HD role upgrades change maps on the originals while a fade is
      // active. Keep those references current without touching ownership.
      const a=source as unknown as Record<string,unknown>,b=copy as unknown as Record<string,unknown>;
      for(const key of Object.keys(a)){
        if((a[key] instanceof THREE.Texture||b[key] instanceof THREE.Texture)&&a[key]!==b[key]){
          b[key]=a[key];copy.needsUpdate=true;
        }
      }
      copy.opacity=source.opacity*factor;
      // Preserve the original alpha-mask cutoff despite visual opacity.
      copy.alphaTest=source.alphaTest*factor;
    }
  }
}
