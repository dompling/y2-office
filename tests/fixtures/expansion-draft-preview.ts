import * as THREE from "three";
import model from "../../client/src/assets/y2-office.glb";
import {sampleCardroom,validateExpansion,expansionFence} from "../../server/src/world/expansion";
import {y2OfficeMap} from "../../client/src/maps/y2Office";
import {openAuthoredDoor,buildExpansionVisual} from "../../client/src/world/runtime/expansionGeometry";
import {parseEmbeddedGltf} from "../../client/src/plugins/embeddedTextures";
import {MapPackIndex} from "../../client/src/plugins/mapPack";
import {applyMapArtDirection,applyMapFurniture} from "../../client/src/engine/mapArtDirection";
import {createNavigation} from "../../client/src/world/runtime/navigation";
import {route} from "../../client/src/world/runtime/route";
import {expandedMap} from "../../client/src/world/runtime/expansionMap";
async function main(){
 const plan=sampleCardroom(),v=validateExpansion({revision:1,blueprint:plan},y2OfficeMap);
 if(!v.valid)throw Error(v.errors.join(";"));
 const gltf=await parseEmbeddedGltf(await (await fetch(model)).arrayBuffer()),base=gltf.scene;
 const proof=openAuthoredDoor(base),index=new MapPackIndex(y2OfficeMap.id,base,y2OfficeMap.nodeGroups);
 applyMapArtDirection(base,y2OfficeMap.artDirection);applyMapFurniture(base,y2OfficeMap.artDirection);
 const lights:THREE.Object3D[]=[];base.traverse(n=>{if(n instanceof THREE.Light)lights.push(n);});lights.forEach(n=>n.removeFromParent());
 const visual=buildExpansionVisual(v.compiled);index.group("ground")[0]!.attach(visual.root);
 index.group("upper").forEach(n=>n.visible=false);index.group("stairs").forEach(n=>n.visible=false);
 base.traverse(n=>{if(n.name.includes("OUTSIDE"))n.visible=false;});
 // Explicit explanatory cutaway only in this draft viewer. Keep exact
 // connection wall present; hide exterior ENV/outside not needed for view.
 const ground=index.group("ground")[0]!;
 ground.children.filter(n=>n.name.includes("Envelope")).forEach(n=>{
   n.children.forEach(x=>{if(x instanceof THREE.Mesh&&!x.name.includes("F02")&&!x.name.includes("F01"))x.visible=false;});
 });
 // Lower the three perimeter walls for the explanatory dollhouse only.
 visual.envelope.children.forEach(n=>{if(n.name!=="entry-wall"&&n.name.startsWith("portal-")===false){
  if(n instanceof THREE.Mesh){n.scale.y=.24;n.position.y=.36;}
 }});
 const scene=new THREE.Scene();scene.background=new THREE.Color("#dbe8e2");scene.add(base);
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 renderer.shadowMap.enabled=false;document.querySelector("#view")!.appendChild(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xfff2df,0x8ba5af,2.2));
 const sun=new THREE.DirectionalLight(0xfff2df,2.1);sun.position.set(4,20,7);scene.add(sun);
 const fill=new THREE.DirectionalLight(0xc4d9ef,.75);fill.position.set(-14,8,-4);scene.add(fill);
 const nav=createNavigation(expandedMap(y2OfficeMap,v.compiled)),path=route([...expansionFence.entry],[0,8.7],(x,z)=>nav.free(0,x,z,nav.navRadius));
 if(!path)throw Error("入口导航未通过");
 const dots=new THREE.Group(),dotMat=new THREE.MeshStandardMaterial({color:0x1ca48d,emissive:0x164b38,roughness:.4});
 for(let z=5.7;z<=8.7;z+=.29){const m=new THREE.Mesh(new THREE.SphereGeometry(.043,10,6),dotMat);m.position.set(0,.025,z);dots.add(m);}
 scene.add(dots);
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,150);
 function resize(){
   const w=document.documentElement.clientWidth,h=document.documentElement.clientHeight;renderer.setSize(w,h);const aspect=w/h;
   const target=new THREE.Vector3(0,0,w<650?9.8:4.4);
   camera.position.copy(target).add(new THREE.Vector3(w<650?0:3.2,23,19));camera.up.set(0,1,0);camera.lookAt(target);
   const viewH=w<650?Math.max(21,15.8/aspect):27;
   camera.left=-viewH*aspect/2;camera.right=-camera.left;camera.top=viewH/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();
   renderer.render(scene,camera);
 }
 resize();addEventListener("resize",resize);
 const seatNames=v.compiled.slots.map(s=>s.item);
 const result={valid:v.valid,stats:v.stats,proof,path,seatNames,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,
   viewport:{innerWidth,innerHeight,clientWidth:document.documentElement.clientWidth,clientHeight:document.documentElement.clientHeight,canvasWidth:renderer.domElement.clientWidth,canvasHeight:renderer.domElement.clientHeight},three:THREE.REVISION,renderer:renderer.getContext().getParameter(renderer.getContext().RENDERER)};
 document.querySelector("#stats")!.textContent="10 席校验可达 · 6 德州 / 4 川麻 · 尚未生效";
 (window as any).__expansionPreview=result;
 document.documentElement.dataset.ready="true";
}
main().catch(e=>{document.querySelector("#stats")!.textContent=String(e);(window as any).__expansionError=String(e);throw e;});
