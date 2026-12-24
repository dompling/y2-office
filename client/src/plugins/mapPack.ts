import * as THREE from "three";
export interface NodeAddressGroup {
  id: string;
  /** Display name from the source GLB; Three.js sanitizes punctuation. */
  pathPrefix: string;
  label: string;
  required: boolean;
}
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g,"");
/**
 * Addressable contents of a map GLB bundle. Every node has a stable local
 * hierarchy address and named groups resolve to their actual nodes. A GLB
 * retains a single physical download; individual embedded nodes can be
 * addressed for interaction/inspection but share that bundle's GPU lease.
 */
export class MapPackIndex {
  private readonly addresses=new Map<string,THREE.Object3D>();
  private readonly groups=new Map<string,{definition:NodeAddressGroup;nodes:THREE.Object3D[]}>();
  constructor(public readonly mapId:string,root:THREE.Object3D,definitions:readonly NodeAddressGroup[]) {
    for(const definition of definitions) {
      if(this.groups.has(definition.id)) throw new Error("Duplicate node group "+definition.id);
      this.groups.set(definition.id,{definition,nodes:[]});
    }
    const visit=(node:THREE.Object3D,parent:string,ordinal:number)=>{
      const local=normalize(node.name)||"unnamed";
      const address=parent+"/"+local+"["+ordinal+"]";
      this.addresses.set(address,node);
      for(const group of this.groups.values()) {
        if(local.startsWith(normalize(group.definition.pathPrefix))) group.nodes.push(node);
      }
      node.children.forEach((child,i)=>visit(child,address,i));
    };
    visit(root,mapId,0);
    const missing=[...this.groups.values()].filter(g=>g.definition.required&&!g.nodes.length);
    if(missing.length) throw new Error("Map bundle missing required node groups: "+missing.map(g=>g.definition.label).join(", "));
  }
  get(address:string){return this.addresses.get(address);}
  group(id:string){return this.groups.get(id)?.nodes??[];}
  listAddresses(){return [...this.addresses.keys()];}
  /** Decorators may hide optional groups. Essential map objects never
   * disappear from automatic quality degradation. */
  setOptionalGroupVisible(id:string,visible:boolean) {
    const g=this.groups.get(id);
    if(!g||g.definition.required) return false;
    for(const node of g.nodes)node.visible=visible;
    return true;
  }
  summary() {
    return {addresses:this.addresses.size,groups:[...this.groups.values()].map(g=>({
      id:g.definition.id, count:g.nodes.length,required:g.definition.required,
    }))};
  }
}
