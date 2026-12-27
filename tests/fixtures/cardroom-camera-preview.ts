import * as THREE from "three";
import {clone as cloneSkeleton} from "three/addons/utils/SkeletonUtils.js";
import mintUrl from "../../client/src/assets/mint-template.glb";
import {parseEmbeddedGltf} from "../../client/src/plugins/embeddedTextures";
import {sampleCardroom,compileExpansion} from "../../server/src/world/expansion";
import {buildExpansionVisual} from "../../client/src/world/runtime/expansionGeometry";
import {cameraPosition} from "../../client/src/engine/cameraInput";
import {FixedTableCamera,tableLayout,type CardroomGame,type TableCameraPose,type TableCameraInput,type WorldCameraRestore} from "../../client/src/world/runtime/cardroomView";

const dims=()=>({width:document.documentElement.clientWidth,height:document.documentElement.clientHeight});
const c=compileExpansion({revision:2,blueprint:sampleCardroom()});
const prior:WorldCameraRestore={mapId:"y2-office",revision:2,mode:"god",floor:"0",locked:false,fov:60,pose:{target:[0,0,10.5],yaw:Math.PI,elevation:1.03,distance:15,zoomDistance:15}};
const controller=new FixedTableCamera();
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
const scene=new THREE.Scene();scene.background=new THREE.Color("#e0ebe6");
scene.add(new THREE.HemisphereLight(0xfff4e3,0x849ba8,2.2));
const sun=new THREE.DirectionalLight(0xffeacf,2.4);sun.position.set(0,12,12);scene.add(sun);
const fill=new THREE.DirectionalLight(0xc9defc,.9);fill.position.set(-8,10,-8);scene.add(fill);
const visual=buildExpansionVisual(c);scene.add(visual.root);visual.envelope.visible=false; // explanatory cutaway, not actual walls removed
const stage=new THREE.Group();scene.add(stage);
const cameraWorld=new THREE.PerspectiveCamera(),cameraTable=new THREE.OrthographicCamera();
let camera:THREE.Camera=cameraWorld,roundId="",game:CardroomGame|null=null,afterRestore:WorldCameraRestore|null=null,serial=0;
const blocks:Record<string,number>={};let actualSeated=0;
const panel=document.querySelector<HTMLElement>("#panel")!,status=document.querySelector<HTMLElement>("#status")!,view=document.querySelector<HTMLElement>("#view")!;
view.appendChild(renderer.domElement);renderer.domElement.style.touchAction="none";
const publicPoker=["A♠","K♥","Q♦","7♣","2♠"],ownPoker=["J♥","10♥"];
const publicMahjong=["3萬","5筒","2條","7萬","6筒","4條"],ownMahjong=["1萬","2萬","3萬","5萬","6萬","7萬","2筒","3筒","4筒","6筒","7筒","8筒","2條","2條"];
const faceMaterials=new Map<string,THREE.MeshBasicMaterial>();
function face(value:string,back=false){
 const key=(back?"back:":"face:")+value,old=faceMaterials.get(key);if(old)return old;
 const cv=document.createElement("canvas");cv.width=128;cv.height=176;const g=cv.getContext("2d")!;
 g.fillStyle=back?"#274d6b":"#fff6df";g.fillRect(0,0,128,176);
 g.strokeStyle=back?"#8cbcc4":"#cbbda7";g.lineWidth=7;g.strokeRect(5,5,118,166);
 g.fillStyle=back?"#b6ddd3":(/[♥♦]/.test(value)?"#ac3034":"#20394e");g.font=back?"bold 30px system-ui":"bold 42px system-ui";
 g.textAlign="center";g.textBaseline="middle";g.fillText(back?"Y2":value,64,88);
 const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;const m=new THREE.MeshBasicMaterial({map:t});faceMaterials.set(key,m);return m;
}
const ivory=new THREE.MeshStandardMaterial({color:0xf4e9d0,roughness:.65}),blue=new THREE.MeshStandardMaterial({color:0x285b6b,roughness:.6});
function card(x:number,z:number,w:number,h:number,text:string,angle=0,back=false,y=.77){
 const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),face(text,back));m.rotation.order="YXZ";m.rotation.x=-Math.PI/2;m.rotation.y=angle;m.position.set(x,y,z);stage.add(m);
}
function tile(x:number,z:number,w:number,h:number,text:string,angle=0,back=false){
 const holder=new THREE.Group();holder.position.set(x,.76,z);holder.rotation.y=angle;
 const b=new THREE.Mesh(new THREE.BoxGeometry(w,.048,h),back?blue:ivory);b.position.y=.025;
 const top=new THREE.Mesh(new THREE.PlaneGeometry(w*.93,h*.93),face(text,back));top.rotation.x=-Math.PI/2;top.position.y=.050;
 holder.add(b,top);stage.add(holder);
}
let rig:Awaited<ReturnType<typeof parseEmbeddedGltf>>;
const skins=[0xf2b5a8,0xd4e7c9,0xb7d2ef,0xe7cc9b,0xc9b7e5,0xd6ebea];
function renderPlayers(layout:ReturnType<typeof tableLayout>){
 actualSeated=0;const clip=rig.animations.find(x=>x.name==="SitDown");if(!clip)throw Error("Mint真实SitDown动画缺失");
 layout.seats.forEach((s,i)=>{
  const inner=cloneSkeleton(rig.scene);inner.scale.setScalar(.78);inner.position.set(-.078,.954955*.78,-.156);
  inner.traverse(n=>{if(n instanceof THREE.SkinnedMesh){const m=(n.material as THREE.MeshStandardMaterial).clone();m.color.set(skins[i%skins.length]!);m.roughness=.9;m.metalness=0;n.material=m;n.frustumCulled=false;}});
  const player=new THREE.Group();player.name="fixture-player-"+s.id;player.add(inner);
  player.position.set(s.support[0],.25,s.support[2]);player.rotation.y=s.yaw;
  const mixer=new THREE.AnimationMixer(inner),action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();mixer.update(clip.duration+.01);
  stage.add(player);actualSeated++;
 });
}
function cards(layout:ReturnType<typeof tableLayout>){
 const [x,,z]=layout.table,local=layout.seats.find(s=>s.id===layout.seatId)!;
 // No other player's concealed value is supplied to this renderer.
 if(layout.game==="poker"){
  publicPoker.forEach((v,i)=>card(x+(i-2)*.27,z,.23,.32,v));
  ownPoker.forEach((v,i)=>card(x+(i-.5)*.26,z+.41,.23,.30,v));
  for(const s of layout.seats)if(s.id!==local.id){
   const dz=s.support[2]<z?-.40:.40;for(let i=0;i<2;i++)card(s.support[0]+(i-.5)*.105,z+dz,.095,.14,"",s.yaw,true);
  }
 }else{
  publicMahjong.forEach((v,i)=>tile(x+(i%3-1)*.18,z+(Math.floor(i/3)-.5)*.21,.155,.20,v));
  ownMahjong.forEach((v,i)=>tile(x+(i-6.5)*.085,z+.55,.079,.145,v));
  for(const s of layout.seats)if(s.id!==local.id){
   const dx=Math.sin(s.yaw),dz=Math.cos(s.yaw),rx=Math.cos(s.yaw),rz=-Math.sin(s.yaw);
   for(let i=0;i<8;i++)tile(x-dx*.54+rx*(i-3.5)*.108,z-dz*.54+rz*(i-3.5)*.108,.095,.145,"",s.yaw,true);
  }
  for(const sx of [-1,1])for(let i=0;i<5;i++)tile(x+sx*.41,z+(i-2)*.105,.095,.15,"",Math.PI/2,true);
 }
}
function row(data:string[],kind:string){
 const wrap=document.createElement("div");wrap.className="faces "+kind;
 for(const v of data){const b=document.createElement("span");b.className="face"+(/[♥♦]/.test(v)?" red":"");b.textContent=v;wrap.append(b);}return wrap;
}
function paintPanel(){
 panel.replaceChildren();if(!game){panel.hidden=true;return;}panel.hidden=false;
 const hint=document.createElement("div");hint.className="banner";hint.textContent=game==="poker"?"德州 · 公共牌示例":"四川麻将 · 牌河示例";panel.append(hint,row(game==="poker"?publicPoker:publicMahjong,game));
 const title=document.createElement("div");title.className="label";title.textContent="仅本人手牌 · 其他座位仅显示牌背";panel.append(title,row(game==="poker"?ownPoker:ownMahjong,game+" own"));
}
function applyTable(p:TableCameraPose){
 cameraTable.position.set(...p.position);cameraTable.up.set(...p.up);cameraTable.lookAt(new THREE.Vector3(...p.target));
 cameraTable.left=p.left;cameraTable.right=p.rightEdge;cameraTable.top=p.top;cameraTable.bottom=p.bottom;cameraTable.near=p.near;cameraTable.far=p.far;cameraTable.updateProjectionMatrix();camera=cameraTable;
}
function applyWorld(r:WorldCameraRestore){
 const {width,height}=dims();cameraWorld.position.set(...cameraPosition(r.pose));cameraWorld.up.set(0,1,0);cameraWorld.lookAt(new THREE.Vector3(...r.pose.target));
 cameraWorld.fov=r.fov;cameraWorld.aspect=width/height;cameraWorld.near=.1;cameraWorld.far=100;cameraWorld.updateProjectionMatrix();camera=cameraWorld;
}
function frame(){
 renderer.setSize(dims().width,dims().height);renderer.render(scene,camera);
 (window as any).__tableCameraProof={active:controller.active,game,roundId,pose:controller.current(),cameraPosition:camera.position.toArray(),cameraQuaternion:camera.quaternion.toArray(),
   before:prior,restore:afterRestore,blocks:{...blocks},actualSeated,privateFaces:Array.from(panel.querySelectorAll(".own .face")).map(n=>n.textContent),publicFaces:Array.from(panel.querySelectorAll(".faces:not(.own) .face")).map(n=>n.textContent),
   renderCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,viewport:dims()};
}
function disposeStage(){
 for(const o of [...stage.children]){o.traverse(n=>{if(n instanceof THREE.Mesh){if(n instanceof THREE.SkinnedMesh)(n.material as THREE.Material).dispose();else n.geometry.dispose();}});stage.remove(o);}actualSeated=0;
}
function finish(){
 if(!roundId)return;const p=controller.end(roundId);if(!p)throw Error("局ID不匹配，不能恢复");
 afterRestore=p;roundId="";game=null;disposeStage();applyWorld(p);status.textContent="已恢复进入前镜头";paintPanel();frame();
}
function start(next:CardroomGame){
 if(controller.active)finish();const layout=tableLayout(c,next,next==="poker"?"poker-s1":"mahjong-s");
 roundId="fixture-"+(++serial);game=next;afterRestore=null;disposeStage();renderPlayers(layout);cards(layout);
 applyTable(controller.begin({roundId,layout,restore:prior,viewport:dims()}));
 status.textContent=next==="poker"?"德州 · 整桌6席固定 59°":"川麻 · 整桌4席固定 67°";paintPanel();frame();
}
function block(input:TableCameraInput){if(!controller.blocks(input))return;blocks[input]=(blocks[input]??0)+1;frame();}
renderer.domElement.addEventListener("pointerdown",e=>{if(controller.active)e.preventDefault();});
renderer.domElement.addEventListener("pointermove",e=>{if(e.buttons&&controller.active){e.preventDefault();block("drag");}});
renderer.domElement.addEventListener("pointerup",e=>{if(controller.active)e.preventDefault();});
renderer.domElement.addEventListener("wheel",e=>{if(controller.active){e.preventDefault();block("wheel");}},{passive:false});
let multi=false;renderer.domElement.addEventListener("touchstart",e=>{if(e.touches.length>1&&controller.active){multi=true;e.preventDefault();block("pinch");}},{passive:false});
renderer.domElement.addEventListener("touchmove",e=>{if(controller.active){e.preventDefault();if(multi)block("pinch");else block("drag");}},{passive:false});
renderer.domElement.addEventListener("touchend",()=>{multi=false;});
addEventListener("resize",()=>{if(controller.active)applyTable(controller.resize(dims())!);else applyWorld(afterRestore??prior);frame();});
document.querySelector("#poker")!.addEventListener("click",()=>start("poker"));
document.querySelector("#mahjong")!.addEventListener("click",()=>start("mahjong"));
document.querySelector("#leave")!.addEventListener("click",finish);
(window as any).__tableBlockInput=block; // fixture-only movement requests, no real AI/RPC
(async()=>{
 rig=await parseEmbeddedGltf(await (await fetch(mintUrl)).arrayBuffer());applyWorld(prior);paintPanel();frame();status.textContent="原场景 · 选择固定机位";document.documentElement.dataset.ready="true";
})().catch(e=>{status.textContent=String(e);(window as any).__tableError=String(e);throw e;});
