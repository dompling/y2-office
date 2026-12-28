import * as THREE from "three";
import model from "../../client/src/assets/y2-office.glb";
import {gymFence} from "../../server/src/world/gymExpansion";
import {openAuthoredGymDoor,buildExpansionPortal} from "../../client/src/world/runtime/gymDoorGeometry";
import {sampleCardroom,sampleGym,validateExpansion,expansionFence} from "../../server/src/world/expansion";
import {y2OfficeMap} from "../../client/src/maps/y2Office";
import {openAuthoredDoor,buildExpansionVisual} from "../../client/src/world/runtime/expansionGeometry";
import {parseEmbeddedGltf} from "../../client/src/plugins/embeddedTextures";
import {MapPackIndex} from "../../client/src/plugins/mapPack";
import {applyMapArtDirection,applyMapFurniture} from "../../client/src/engine/mapArtDirection";
import {createNavigation} from "../../client/src/world/runtime/navigation";
import {route} from "../../client/src/world/runtime/route";
import {expandedMap} from "../../client/src/world/runtime/expansionMap";
async function main(){
 const plan=sampleGym(sampleCardroom()),v=validateExpansion({revision:4,blueprint:plan},y2OfficeMap);
 if(!v.valid)throw Error(v.errors.join(";"));
 const gltf=await parseEmbeddedGltf(await (await fetch(model)).arrayBuffer()),base=gltf.scene;
 const proof=openAuthoredDoor(base),gymProof=openAuthoredGymDoor(base),index=new MapPackIndex(y2OfficeMap.id,base,y2OfficeMap.nodeGroups);
 applyMapArtDirection(base,y2OfficeMap.artDirection);applyMapFurniture(base,y2OfficeMap.artDirection);
 const lights:THREE.Object3D[]=[];base.traverse(n=>{if(n instanceof THREE.Light)lights.push(n);});lights.forEach(n=>n.removeFromParent());
 const visual=buildExpansionVisual(v.compiled);
 for(const id of ["gym","cardroom"] as const)visual.root.add(buildExpansionPortal(id,1).root);
 index.group("ground")[0]!.attach(visual.root);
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
 visual.details.visible=false;
 const scene=new THREE.Scene();scene.background=new THREE.Color("#dbe8e2");scene.add(base);
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 renderer.shadowMap.enabled=false;document.querySelector("#view")!.appendChild(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xfff2df,0x8ba5af,2.2));
 const sun=new THREE.DirectionalLight(0xfff2df,2.1);sun.position.set(4,20,7);scene.add(sun);
 const fill=new THREE.DirectionalLight(0xc4d9ef,.75);fill.position.set(-14,8,-4);scene.add(fill);
 const nav=createNavigation(expandedMap(y2OfficeMap,v.compiled)),path=route([...expansionFence.entry],[...gymFence.entry],(x,z)=>nav.free(0,x,z,nav.navRadius));
 if(!path)throw Error("入口导航未通过");
 const dots=new THREE.Group(),dotMat=new THREE.MeshStandardMaterial({color:0x1ca48d,emissive:0x164b38,roughness:.4});
 for(const [x,z] of path.filter((_p,i)=>i%3===0)){const m=new THREE.Mesh(new THREE.SphereGeometry(.055,10,6),dotMat);m.position.set(x,.025,z);dots.add(m);}
 scene.add(dots);
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,150);
 function resize(){
   const w=document.documentElement.clientWidth,h=document.documentElement.clientHeight;renderer.setSize(w,h);const aspect=w/h;
   const detail=new URLSearchParams(location.search).has("detail");
   const target=new THREE.Vector3(detail?-10:-3.35,0,detail?10.8:4.1);
   camera.position.copy(target).add(detail?new THREE.Vector3(w<650?0:8,24,w<650?4:13):new THREE.Vector3(w<650?0:-2.1,35,w<650?5:15));camera.up.set(0,1,0);camera.lookAt(target);
   const viewH=detail?(w<650?Math.max(10,10/aspect):12):(w<650?Math.max(27,24.7/aspect):28.4);
   camera.left=-viewH*aspect/2;camera.right=-camera.left;camera.top=viewH/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();
   renderer.render(scene,camera);
 }
 resize();addEventListener("resize",resize);
 const seatNames=v.compiled.slots.map(s=>s.item);
 const result={valid:v.valid,stats:v.stats,proof,gymProof,path,seatNames,gymStations:v.compiled.gymStations.map(s=>({id:s.item,activity:s.activity,support:s.support})),detail:new URLSearchParams(location.search).has("detail"),triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,
   viewport:{innerWidth,innerHeight,clientWidth:document.documentElement.clientWidth,clientHeight:document.documentElement.clientHeight,canvasWidth:renderer.domElement.clientWidth,canvasHeight:renderer.domElement.clientHeight},three:THREE.REVISION,renderer:renderer.getContext().getParameter(renderer.getContext().RENDERER)};
 document.querySelector("#stats")!.textContent="原棋牌室10席保留 · 健身房6运动站 + 长凳 · 17路径可达 · 草稿";
 (window as any).__gymPreview=result;
 document.documentElement.dataset.ready="true";
}
main().catch(e=>{document.querySelector("#stats")!.textContent=String(e);(window as any).__gymError=String(e);throw e;});
