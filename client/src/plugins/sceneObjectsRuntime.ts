import * as THREE from "three";
import type { SceneObjectPlugin } from "../maps/sceneObjects";
import type { AssetSession,AssetLease } from "./assetRuntime";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObjectTrees } from "./disposal";

export interface ObjectState{attentionCount:number;musicPlaying:boolean;time:number;dt:number;reduced:boolean}
type Art=(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>THREE.CanvasTexture;
export interface SceneObjectContext{
  scene:THREE.Scene; floorHeight:number; targets:THREE.Object3D[]; art:Art; assets:AssetSession;
  takePreparedModel?:(id:string)=>AssetLease<GLTF>|undefined;
  box:THREE.BufferGeometry;cylinder:THREE.BufferGeometry;
}
export interface MountedSceneObject {id:string;root:THREE.Object3D;update(state:ObjectState):void;unmount():void}
type Factory=(def:SceneObjectPlugin,ctx:SceneObjectContext)=>Promise<MountedSceneObject>;
const factories=new Map<SceneObjectPlugin["kind"],Factory>();
function mountLifetime(root:THREE.Object3D,ctx:SceneObjectContext,release?:()=>void) {
  let mounted=true;
  return ()=>{
    if(!mounted)return;
    mounted=false;
    const nodes=new Set<THREE.Object3D>();root.traverse(o=>nodes.add(o));
    for(let i=ctx.targets.length-1;i>=0;i--)if(nodes.has(ctx.targets[i]!))ctx.targets.splice(i,1);
    root.removeFromParent();
    // Procedural factories borrow the world's geometry primitives.
    disposeObjectTrees([root],new Set([ctx.box,ctx.cylinder]));
    release?.();
  };
}
export function registerSceneObjectFactory(kind:SceneObjectPlugin["kind"],factory:Factory){
  if(factories.has(kind))throw new Error("Duplicate scene-object plugin kind: "+kind);
  factories.set(kind,factory);
}
export async function mountSceneObject(def:SceneObjectPlugin,ctx:SceneObjectContext) {
  const factory=factories.get(def.kind);
  if(!factory)throw new Error("Scene-object factory unavailable: "+def.kind);
  return factory(def,ctx);
}
registerSceneObjectFactory("record-player",async(def,ctx)=>{
  if(def.kind!=="record-player")throw new Error("Wrong record-player descriptor");
  const root=new THREE.Group();
  root.name="plugin:record-player";
  root.position.set(def.x,def.floor*ctx.floorHeight+def.y,def.z);root.rotation.y=def.yaw;
  const base=new THREE.Mesh(ctx.box,new THREE.MeshStandardMaterial({color:0x6b4a33,roughness:.6}));
  base.scale.set(.52,.09,.42);base.position.y=.045;base.userData.ownerId="music";ctx.targets.push(base);root.add(base);
  const vinyl=new THREE.Group(); vinyl.position.set(-.06,.1,0);
  const disc=new THREE.Mesh(ctx.cylinder,new THREE.MeshStandardMaterial({color:0x1c1c20,roughness:.35}));
  disc.scale.set(.17,.012,.17);disc.userData.ownerId="music";ctx.targets.push(disc);vinyl.add(disc);
  const label=new THREE.Mesh(ctx.cylinder,new THREE.MeshStandardMaterial({color:0xc2502e,roughness:.6}));
  label.scale.set(.06,.014,.06);vinyl.add(label);root.add(vinyl);
  const arm=new THREE.Mesh(ctx.cylinder,new THREE.MeshStandardMaterial({color:0xd9a441,metalness:.6,roughness:.35}));
  arm.scale.set(.012,.3,.012);arm.position.set(.19,.13,-.1);arm.rotation.z=.9;arm.rotation.x=.5;root.add(arm);
  const noteTex=ctx.art(128,128,g=>{g.fillStyle="#c2502e";g.font="900 92px sans-serif";g.textAlign="center";g.fillText("♪",64,96);});
  const note=new THREE.Sprite(new THREE.SpriteMaterial({map:noteTex,transparent:true,depthWrite:false}));
  note.scale.setScalar(.34);note.position.set(0,.55,0);note.visible=false;root.add(note);
  ctx.scene.add(root);
  return {id:def.kind,root,unmount:mountLifetime(root,ctx),update(s){if(s.musicPlaying)vinyl.rotation.y-=s.dt*3.4;note.visible=s.musicPlaying;note.position.y=.55+(s.reduced?0:Math.sin(s.time*2.2)*.05);}};
});
registerSceneObjectFactory("task-badge",async(def,ctx)=>{
  if(def.kind!=="task-badge")throw new Error("Wrong task-badge descriptor");
  const root=new THREE.Group();root.name="plugin:task-badge";root.position.set(def.x,def.floor*ctx.floorHeight+def.y,def.z);ctx.scene.add(root);
  let badge:THREE.Sprite|null=null;let old=-1;
  return {id:def.kind,root,unmount:mountLifetime(root,ctx),update(s){
    const count=s.attentionCount;if(count===old)return;old=count;
    if(badge){root.remove(badge);badge.material.map?.dispose();badge.material.dispose();badge=null;}
    if(count<=0)return;
    const tex=ctx.art(160,160,g=>{g.fillStyle="#c2502e";g.beginPath();g.arc(80,80,62,0,2*Math.PI);g.fill();
      g.strokeStyle="#fff5df";g.lineWidth=8;g.stroke();g.fillStyle="#fff5df";g.font="900 72px sans-serif";
      g.textAlign="center";g.textBaseline="middle";g.fillText(String(Math.min(99,count)),80,84);});
    badge=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));badge.scale.setScalar(.42);root.add(badge);
  }};
});
/** New independently downloaded object packs can be added in a map manifest
 * without changing OfficeScene. No downloaded executable code is accepted. */
registerSceneObjectFactory("model",async(def,ctx)=>{
  if(def.kind!=="model")throw new Error("Wrong model descriptor");
  const lease=ctx.takePreparedModel?.(def.id)??await ctx.assets.acquire(def.asset,b=>new GLTFLoader().parseAsync(b,""),{
    priority:def.asset.required?50:1,dispose:g=>disposeObjectTrees([g.scene])});
  const root=lease.value.scene;
  if(ctx.assets.signal.aborted){disposeObjectTrees([root]);lease.release();throw new Error("Map unloaded");}
  root.name="plugin:"+def.id;root.position.set(def.x,def.floor*ctx.floorHeight+def.y,def.z);
  root.rotation.y=def.yaw??0;root.scale.setScalar(def.scale??1);
  if(def.hotspot)root.traverse(o=>{if(o instanceof THREE.Mesh){o.userData.ownerId=def.hotspot;ctx.targets.push(o);}});
  ctx.scene.add(root);
  return {id:def.id,root,unmount:mountLifetime(root,ctx,lease.release),update(){}};
});
