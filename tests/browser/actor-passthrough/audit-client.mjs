import * as THREE from "three";
let latest=null,stamps=[],hitEvents=[],capture=null,prepared=null,fixed=null;
let rendererSeq=0,frozenPose=false,navTrace=[];const rendererIds=new WeakMap();
let clockReplay=null,cameraReplay=null,zoomRecording=false,zoomTrace=[];
let pointerTrace=[];
function pointerSample(value){pointerTrace.push({...value,wall:performance.now()});if(pointerTrace.length>80)pointerTrace.shift()}
let manualRecording=false,manualTrace=[],manualTimings=[],manualCollisionCount=0,manualGeometryCount=0;
function cameraCollision(){manualGeometryCount++;if(manualRecording)manualCollisionCount++;}
function cameraTiming(ms){if(manualRecording)manualTimings.push(ms);}
function manualSample(){
 const {renderer,cam,actors}=latest,ds=renderer.domElement.dataset;
 return {frame:renderer.info.render.frame,t:performance.now(),camera:{position:cam.position.toArray(),q:cam.quaternion.toArray(),direction:cam.getWorldDirection(new THREE.Vector3()).toArray(),fov:cam.fov},
   pose:ds.manualCameraPose?JSON.parse(ds.manualCameraPose):null,metrics:ds.manualCameraMetrics?JSON.parse(ds.manualCameraMetrics):null,
   roles:actors.map(a=>({id:a.person.id,position:a.root.position.toArray(),heading:a.heading,clip:a.clipName,visible:a.model&&visible(a.model),walking:a.walking,dest:a.dest?.id??null,reactRemainingMs:Math.max(0,a.reactUntil-performance.now()),yieldRemainingMs:Math.max(0,a.yieldUntil-performance.now())})),
   nav:ds.navigationState,goal:ds.navigationTarget??null,lock:ds.cameraLocked,limits:ds.cameraZoomLimits?JSON.parse(ds.cameraZoomLimits):null,
   subject:actors[0]?.model?{head:actors[0].model.getObjectByName("Head")?.getWorldPosition(new THREE.Vector3()).project(cam).toArray(),chest:actors[0].model.getObjectByName("Chest")?.getWorldPosition(new THREE.Vector3()).project(cam).toArray()}:null};
}
function startManualTrace(){manualTrace=[];manualTimings=[];manualCollisionCount=0;manualRecording=true}
function stopManualTrace(){manualRecording=false;return {trace:[...manualTrace],timings:[...manualTimings],collisionCalls:manualCollisionCount,totalGeometryCalls:manualGeometryCount}}

function cameraFrame(actual){
 if(!cameraReplay)return actual;
 if(cameraReplay.cursor>=cameraReplay.deltas.length)return 0;
 cameraReplay.pending=true;return cameraReplay.deltas[cameraReplay.cursor++];
}
function zoomSample(){
 const {renderer,cam,actors,geometryClearance}=latest,d=renderer.domElement.dataset;
 const actual=Number(d.thirdPersonDistance),back=cam.getWorldDirection(new THREE.Vector3()).negate();
 const look=cam.position.clone().addScaledVector(back,-actual);
 const clearance=actual>0&&geometryClearance?geometryClearance(look,back,actual,d.cameraLocked==="true"):null;
 return {frame:renderer.info.render.frame,t:performance.now(),position:cam.position.toArray(),direction:cam.getWorldDirection(new THREE.Vector3()).toArray(),
  actor:actors[0]?.root.position.toArray(),visual:actors[0]?.visualPose??null,modelYaw:actors[0]?.model?.rotation.y,modelPosition:actors[0]?.model?.position.toArray(),clip:actors[0]?.clipName,shoulder:Number(d.thirdPersonShoulder),fov:cam.fov,yaw:Number(d.cameraYaw),
  requested:Number(d.thirdPersonRequestedDistance),zoom:Number(d.thirdPersonZoomDistance),actual,available:Number(d.thirdPersonAvailableDistance),
  fps:Number(d.fpsZoom),fpsTarget:Number(d.fpsZoomTarget),god:Number(d.godDistance),godTarget:Number(d.godZoomTarget),
  state:d.navigationState,stair:d.stairCameraConstrained,locked:d.thirdPersonHeadingLocked,clearance,marker:destinationMarker()};
}
function clockFrame(actual){if(!clockReplay)return actual;if(clockReplay.cursor>=clockReplay.deltas.length)return 0;clockReplay.pending=true;return clockReplay.deltas[clockReplay.cursor++];}
function observeClock(sample){if(clockReplay?.pending){clockReplay.trace.push(sample);clockReplay.pending=false;}}

const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true};
const ancestry=o=>{const names=[];for(let n=o;n;n=n.parent)if(n.name)names.push(n.name);return names.reverse().join("/")};
const featureRE={portal:/portal|sky.?gate/i,lift:/lift|elevator/i,books:/book.?shelf|book.?case|studio.?shelf|books/i,wallart:/wall.?art|print|painting|picture|artwork|frame/i,tv:/TaskTV_RoundedHousing|TaskTV_StatusLight/i,taskScreen:/Board.*studio.*tasks/i};
const summarize=()=> {
 if(!latest)return null;
 const {renderer,scene,cam,actors,building,targets}=latest;
 const canvas=renderer.domElement;
 const j={rendererId:rendererIds.get(renderer),dataset:{...canvas.dataset},calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,memory:{...renderer.info.memory},camera:{position:cam.position.toArray(),q:cam.quaternion.toArray(),direction:cam.getWorldDirection(new THREE.Vector3()).toArray(),fov:cam.fov},roles:actors.map(a=>{
 const textureSizes=[];if(a.model)a.model.traverse(o=>{if(o.isSkinnedMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m.map?.image)textureSizes.push([m.map.image.width,m.map.image.height])});
 return {id:a.person.id,name:a.person.name,loaded:!!a.model,clip:a.clipName??null,mixerTime:a.mixer?.time??null,heading:a.heading,position:a.root.position.toArray(),visual:a.visualPose??null,modelPosition:a.model?.position.toArray()??null,visible:a.model?visible(a.model):false,textureSizes};
}),objects:scene.children.filter(n=>n.name.startsWith("plugin:")).map(n=>n.name),objectFloors:scene.children.filter(n=>n.name.startsWith("plugin:")).map(n=>({name:n.name,floor:n.userData.mapFloor,visible:n.visible})),floorTargets:targets.filter(n=>n.userData.mapFloor!==undefined).map(n=>({id:n.userData.ownerId,floor:n.userData.mapFloor,visible:visible(n)})),targets:targets.length,frame:renderer.info.render.frame,canvas:{width:canvas.width,height:canvas.height,cssWidth:canvas.clientWidth,cssHeight:canvas.clientHeight,deviceDpr:window.devicePixelRatio,renderDpr:renderer.getPixelRatio()}};
 return j;
};
// Pick a real rendered opaque static triangle on the near side of the
// orbit target, and track its immutable world point through native drags.
function godGrabLandmark(){
 const {renderer,cam,building}=latest??{};if(!building)return null;
 const pose=JSON.parse(renderer.domElement.dataset.manualCameraPose),rr=new THREE.Raycaster();
 let best=null;
 for(const y of [0,.15,-.15,.30,-.30,.48,-.48])for(const x of [0,.15,-.15,.30,-.30,.48,-.48]){
  rr.setFromCamera(new THREE.Vector2(x,y),cam);
  for(const h of rr.intersectObject(building,true)){
   if(!visible(h.object)||!h.object.isMesh)continue;
   const m=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex??0]:h.object.material;
   if(!m||m.transparent)continue;
   const d=pose.distance+cam.worldToLocal(h.point.clone()).z;
   if(d>.35){
    const s=godGrabProjection(h.point.toArray()),score=d-1.5*Math.hypot(x,y);
    if(s&&(!best||score>best.score))best={point:h.point.toArray(),screen:s,mesh:ancestry(h.object),frontDepth:d,score};
   }
   break;
  }
 }
 return best;
}
function godGrabProjection(point){
 if(!latest)return null;
 const {renderer,cam}=latest,c=renderer.domElement,r=c.getBoundingClientRect(),v=new THREE.Vector3(...point).project(cam);
 return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2,z:v.z};
}
// Observation-only heading selection from actual collision geometry.
// Does not move the camera, write an actor position, or alter scene state.
function fpsHeadingCandidates(){
 const {cam,geometryClearance}=latest??{};if(!cam||!geometryClearance)return [];
 return Array.from({length:24},(_,i)=>{
  const heading=Math.PI*2*i/24;
  const clear=[-.22,0,.22].map(offset=>geometryClearance(cam.position.clone(),new THREE.Vector3(Math.sin(heading+offset),0,Math.cos(heading+offset)),6));
  return {heading,clear,min:Math.min(...clear)};
 }).sort((a,b)=>b.min-a.min||Math.abs(a.heading-Math.PI)-Math.abs(b.heading-Math.PI));
}
function frameCamera(cam){if(fixed){cam.position.fromArray(fixed.position);cam.lookAt(...fixed.target);cam.fov=fixed.fov;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);}}
function before(renderer,scene,cam,targets,actors,building,castRay,castGround,control,geometryClearance,seatStatus){
 if(latest?.renderer!==renderer)stamps=[];
 if(!rendererIds.has(renderer))rendererIds.set(renderer,++rendererSeq);
 frameCamera(cam);
 latest={renderer,scene,cam,targets,actors,building,castRay,castGround,control,geometryClearance,seatStatus};
 if(!capture)return;
 const entries=[],drawn=new Set();
 if(building)building.traverse(o=>{
   if(!o.isMesh)return;const name=ancestry(o);
   const features=Object.entries(featureRE).filter(([k,re])=>re.test(name)).map(([k])=>k);
   if(!features.length)return;
   const previous=o.onBeforeRender;entries.push({o,name,features,previous});
   o.onBeforeRender=function(...args){drawn.add(o);return previous.apply(this,args)};
 });
 // Seven role models must really submit skinned-mesh draw calls.
 for(const a of actors)if(a.model)a.model.traverse(o=>{
   if(!o.isSkinnedMesh)return;
   const previous=o.onBeforeRender;entries.push({o,name:ancestry(o),features:["role:"+a.person.id],previous});
   o.onBeforeRender=function(...args){drawn.add(o);return previous.apply(this,args)};
 });
 // Three r161 invokes onBeforeRender once, but transparent double-sided
 // materials call renderBufferDirect twice (back then front). Observe the
 // actual renderBufferDirect counter deltas rather than infer draw counts.
 const subdivisions=[],originalDirect=renderer.renderBufferDirect;
 renderer.renderBufferDirect=function(camera,scn,geometry,material,object,group){
   const before={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
   const result=originalDirect.call(this,camera,scn,geometry,material,object,group);
   const calls=renderer.info.render.calls-before.calls,triangles=renderer.info.render.triangles-before.triangles;
   if(calls>0)subdivisions.push({id:object.uuid,name:ancestry(object)||"(unnamed)",kind:object.isSprite?"Sprite":object.type,group:group?.materialIndex??-1,side:material.side,calls,triangles});
   return result;
 };
 prepared={entries,drawn,renderer,originalDirect,submissions:subdivisions};
}
function after(){
 if(latest&&manualRecording)manualTrace.push(manualSample());
 if(latest&&(zoomRecording||cameraReplay?.pending)){
  const sample=zoomSample();if(zoomRecording){zoomTrace.push(sample);if(zoomTrace.length>2500)zoomTrace.shift();}
  if(cameraReplay?.pending){cameraReplay.trace.push(sample);cameraReplay.pending=false;}
 }
 stamps.push(performance.now());if(stamps.length>1000)stamps.shift();if(latest?.control){const {actors,renderer,cam,control}=latest;navTrace.push({p:actors[0]?.root.position.toArray(),cam:cam.position.toArray(),state:renderer.domElement.dataset.navigationState,clip:actors[0]?.clipName,time:performance.now()});if(navTrace.length>1500)navTrace.shift();}
 if(capture&&prepared){
   const {entries,drawn,renderer,originalDirect,submissions}=prepared;
   renderer.renderBufferDirect=originalDirect;
   for(const e of entries)e.o.onBeforeRender=e.previous;
   const report={};
   for(const e of entries)for(const k of e.features){
     const x=report[k]??={nodes:0,treeVisible:0,drawSubmitted:0,names:[],drawNames:[]};
     x.nodes++;if(visible(e.o))x.treeVisible++;if(drawn.has(e.o))x.drawSubmitted++;
     if(x.names.length<8)x.names.push(e.name);if(drawn.has(e.o)&&x.drawNames.length<8)x.drawNames.push(e.name);
   }
   const result={...summarize(),features:report,submissions,aa:actualAA()};
   const resolve=capture;capture=null;prepared=null;resolve(result);
 }
}
function pickPoint(){
 if(!latest)return null;
 const {renderer,cam,targets,castRay}=latest,c=renderer.domElement,r=c.getBoundingClientRect();
 const allowed=new Set(["music","tasks","coffee","meeting","portal","sofa","boss","announcements"]);
 for(const o of targets){
  const id=o.userData.ownerId;if(!allowed.has(id)||!visible(o))continue;
  const v=new THREE.Vector3();o.getWorldPosition(v);v.project(cam);
  const x=Math.round(r.left+(v.x+1)*r.width/2),y=Math.round(r.top+(1-v.y)*r.height/2);
  if(v.z<-1||v.z>1||document.elementFromPoint(x,y)!==c)continue;
  const hit=castRay(x,y);
  if(allowed.has(hit))return {x,y,id:hit};
 }
 return null;
}

function projectScreen(x,y,z){
 const {renderer,cam}=latest,c=renderer.domElement,r=c.getBoundingClientRect(),v=new THREE.Vector3(x,y,z).project(cam);
 const sx=Math.round(r.left+(v.x+1)*r.width/2),sy=Math.round(r.top+(1-v.y)*r.height/2);
 return v.z>-1&&v.z<1&&document.elementFromPoint(sx,sy)===c?{x:sx,y:sy}:null;
}
function groundPoint(x,y,z,range=.7){
 if(!latest?.castGround)return null;
 for(const d of [0,.12,-.12,.24,-.24,.4,-.4,.6,-.6])for(const e of [0,.12,-.12,.24,-.24,.4,-.4,.6,-.6]){
  const p=projectScreen(x+d,y+.015,z+e);if(!p)continue;
  const g=latest.castGround(p.x,p.y),hit=latest.castRay(p.x,p.y);
  if(g&&!hit&&Math.abs((g.walkY??g.floor*3.8)-y)<.25&&Math.hypot(g.x-x,g.z-z)<range)return {...p,ground:g};
 }
 return null;
}
function islandRawGroundDetail(p){
 const c=latest.renderer.domElement,r=c.getBoundingClientRect(),ray=new THREE.Raycaster();
 ray.layers.enable(29);ray.setFromCamera(new THREE.Vector2((p.x-r.left)/r.width*2-1,1-(p.y-r.top)/r.height*2),latest.cam);
 const sides=new Map();latest.building.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}});
 let h;try{h=ray.intersectObject(latest.building,true).find(q=>q.distance>.02&&visible(q.object));}finally{for(const [m,side] of sides)m.side=side;}
 if(!h)return null;const normal=h.face?.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld)).normalize();
 return {name:ancestry(h.object),point:h.point.toArray(),normalY:normal?.y,distance:h.distance};
}
function islandGroundScan(pinned){
 if(!latest?.castGround)return null;
 const a=latest.actors[0].root.position,canvas=latest.renderer.domElement,r=canvas.getBoundingClientRect(),rows=[],usable=[],diagnostics=[],seen=new Set();
 const probe=(p,requested)=>{
  if(!p||p.x<r.left+2||p.x>r.right-2||p.y<r.top+2||p.y>r.bottom-2||seen.has(p.x+","+p.y))return;
  const element=document.elementFromPoint(p.x,p.y),onCanvas=element===canvas;
  if(!pinned&&!onCanvas)return;
  seen.add(p.x+","+p.y);
  const hit=latest.castRay(p.x,p.y),g=latest.castGround(p.x,p.y),distance=g?Math.hypot(g.x-a.x,g.z-a.z):null;
  const clearance=g?Math.min(...latest.actors.slice(1).map(o=>Math.hypot(o.root.position.x-g.x,o.root.position.z-g.z))):null;
  const row={p,requested,onCanvas,element:element?.tagName??null,hit:hit??null,ground:g?{x:g.x,z:g.z,floor:g.floor}:null,distance,clearance};
  rows.push(row);
  if(!g&&diagnostics.length<12)diagnostics.push({p,hit:hit??null,raw:islandRawGroundDetail(p)});
  if(onCanvas&&g&&!hit&&g.floor===0&&distance>=.65&&clearance>.60)usable.push({...p,ground:g,distance,clearance});
 };
 // Same actual world rings around boss and broad screen lattice. Never
 // pass these authored coordinates to movement: only project them to
 // actual visible pixels, then use the live ray/ground hit result.
 if(pinned){for(const row of pinned)probe(row.p,row.requested);}else{
 for(const radius of [1,1.6,2.2,2.8,3.4,4.2])for(let n=0;n<16;n++){
   const a0=n*Math.PI/8,x=a.x+radius*Math.sin(a0),z=a.z+radius*Math.cos(a0);
   probe(projectScreen(x,a.y+.015,z),{radius,x,z});
 }
 for(let u=.10;u<=.91;u+=.1)for(let v=.17;v<=.86;v+=.1)probe({x:Math.round(r.left+r.width*u),y:Math.round(r.top+r.height*v)},{screen:[u,v]});
 }
 usable.sort((a,b)=>a.distance-b.distance||b.clearance-a.clearance);
 return {position:a.toArray(),rows,usable,diagnostics,near:rows.filter(q=>q.requested.radius===1).map(q=>({p:q.p,hit:q.hit,ground:q.ground})),legal:rows.filter(q=>q.ground&&!q.hit).length};
}
function selectNearbyGround(distance=.8){
 const a=latest.actors[0].root.position;
 for(let t=0;t<16;t++){const angle=t*Math.PI/8,p=groundPoint(a.x+distance*Math.sin(angle),a.y,a.z+distance*Math.cos(angle),.45);if(p&&Math.hypot(p.ground.x-a.x,p.ground.z-a.z)>.45)return p;}
 return null;
}
function actionPoint(id){
 const o=latest.targets.find(o=>o.userData.ownerId==="act:"+id&&visible(o));if(!o)return null;
 const v=o.getWorldPosition(new THREE.Vector3());
 for(const y of [0,.12,-.12,.22,-.22])for(const x of [0,.12,-.12,.22,-.22]){
  const p=projectScreen(v.x+x,v.y+y,v.z);if(p&&latest.castRay(p.x,p.y)==="act:"+id)return p;
 }
 return null;
}
function invalidGround(){
 const {renderer,castGround,castRay}=latest,r=renderer.domElement.getBoundingClientRect();
 for(const a of [.18,.82,.35,.65,.50])for(const b of [.23,.35,.46,.60]){
  const x=Math.round(r.left+r.width*a),y=Math.round(r.top+r.height*b);
  if(document.elementFromPoint(x,y)===renderer.domElement&&!castGround(x,y)&&!castRay(x,y))return {x,y};
 }
 return null;
}


function loungeSupport(id=0){
 const actor=latest?.actors.find(q=>q.person.id===id);if(!actor?.model||!latest?.building)return null;
 actor.model.updateMatrixWorld(true);
 const vals=[];const v=new THREE.Vector3(),local=new THREE.Vector3();
 let pelvisPos=null;
 actor.model.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;
  const attr=mesh.geometry.attributes,si=attr.skinIndex,sw=attr.skinWeight,joint=mesh.skeleton.bones.findIndex(x=>x.name==="Pelvis");
  if(joint<0||!si||!sw)return;
  pelvisPos=mesh.skeleton.bones[joint].getWorldPosition(new THREE.Vector3()).toArray();
  for(let i=0;i<attr.position.count;i++){
    let weight=0;for(let k=0;k<4;k++)if(si.array[i*4+k]===joint)weight+=sw.array[i*4+k];
    if(weight<=.4)continue;mesh.getVertexPosition(i,v);v.applyMatrix4(mesh.matrixWorld);local.copy(v);actor.model.worldToLocal(local);
    if(local.z<.05)vals.push(v.y);
  }
 });
 if(!pelvisPos||!vals.length)return null;
 const chair=[];latest.building.traverse(o=>{if(o.isMesh&&o.name.includes("Lounge_Set_107"))chair.push(o);});
 // GLTFLoader may split each material primitive into a child mesh of the
 // named Lounge_Set group; raycast precisely its upholstery material.
 const mats=[];latest.building.traverse(o=>{if(o.isMesh&&ancestry(o).includes("Lounge_Set_107")&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.name==="RL_Velvet_Green"))mats.push(o)});
 const ray=new THREE.Raycaster(new THREE.Vector3(pelvisPos[0],1.5,pelvisPos[2]),new THREE.Vector3(0,-1,0),0,1.5);
 const hit=ray.intersectObjects(mats,false)[0];
 vals.sort((a,b)=>a-b);
 const support=vals[Math.floor(vals.length*.05)];
 const played=actor.clips?.get(actor.clipName);return {pose:actor.clipName,clipTime:played?.time,duration:played?.getClip()?.duration,pelvis:pelvisPos,skinSupport:support,cushion:hit?.point.y??null,gap:hit?support-hit.point.y:null,count:vals.length,meshCount:mats.length,position:actor.root.position.toArray()};
}


function visibleSolidRay(origin,dir,distance){
 const building=latest?.building;if(!building)return null;
 const r=new THREE.Raycaster(origin,dir,.015,distance),sides=new Map();
 building.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}});
 try{return r.intersectObject(building,true).find(h=>visible(h.object)&&!(Array.isArray(h.object.material)?h.object.material:[h.object.material]).some(m=>m.transparent))??null;}
 finally{for(const [m,side] of sides)m.side=side;}
}
function avatarOcclusion(id=0){
 const actor=latest?.actors.find(q=>q.person.id===id);
 if(!actor?.model)return null;
 const from=latest.cam.position.clone(),result=[];
 for(const name of ["Head","Chest","Pelvis"]){
  const bone=actor.model.getObjectByName(name);if(!bone)continue;
  const p=bone.getWorldPosition(new THREE.Vector3()),direction=p.clone().sub(from),d=direction.length();
  const hit=visibleSolidRay(from,direction.normalize(),Math.max(.02,d-.035));
  result.push({bone:name,visible:!hit,occluder:hit?.object.name??null,depth:hit?.distance??null,targetDistance:d});
 }
 return result;
}
function wallSeamProbe(){
 const seal=latest.building.getObjectByName("interior-seal:east-stair-wall-seam");
 return [-3,.8,4.5].map(z=>{
  const origin=new THREE.Vector3(6.69,3.70,z),dir=new THREE.Vector3(1,0,0),h=visibleSolidRay(origin,dir,2);
  const r=new THREE.Raycaster(origin,dir,.015,2),s=seal&&visible(seal)?r.intersectObject(seal,false)[0]:null;
  return {z,first:h?.object.name??null,firstDistance:h?.distance??null,seal:s?.object.name??null,sealDistance:s?.distance??null};
 });
}
function stairFootContacts(id=0){
 const actor=latest?.actors.find(q=>q.person.id===id);if(!actor?.model)return null;
 const treads=[];latest.building.traverse(o=>{if(o.isMesh&&ancestry(o).includes("04_STAIR")&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.name.startsWith("F07 /")||m.name.startsWith("F18 /")))treads.push(o)});
 actor.model.updateMatrixWorld(true);
 const output=[];
 actor.model.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;
  const attr=mesh.geometry.attributes,v=new THREE.Vector3(),ray=new THREE.Raycaster(),rootY=actor.root.position.y;
  for(const name of ["L_Foot","R_Foot"]){
   const joint=mesh.skeleton.bones.findIndex(b=>b.name===name),gaps=[];
   for(let i=0;i<attr.position.count;i+=3){
    let weight=0;for(let k=0;k<4;k++)if(attr.skinIndex.array[i*4+k]===joint)weight+=attr.skinWeight.array[i*4+k];if(weight<=.5)continue;
    mesh.getVertexPosition(i,v);v.applyMatrix4(mesh.matrixWorld);if(v.y-rootY>.075)continue;
    ray.set(new THREE.Vector3(v.x,v.y+.35,v.z),new THREE.Vector3(0,-1,0));ray.far=.75;
    const h=ray.intersectObjects(treads,false)[0];if(h)gaps.push(v.y-h.point.y);
   }
   gaps.sort((a,b)=>a-b);output.push({name,count:gaps.length,min:gaps[0]??null,p05:gaps[Math.floor(gaps.length*.05)]??null,p95:gaps[Math.floor(gaps.length*.95)]??null});
  }
 });
 return {root:actor.root.position.toArray(),heading:actor.heading,clip:actor.clipName,feet:output,treadMeshes:treads.length};
}

function hotspotProjectionProbe(id,pinned){
 const targets=latest?.targets.filter(o=>o.userData.ownerId===id&&visible(o))??[];
 if(!targets.length)return {id,targets:0,pixels:[],hitCount:0,hits:[],bounds:null};
 const c=latest.renderer.domElement,r=c.getBoundingClientRect(),cam=latest.cam,box=new THREE.Box3();
 for(const o of targets)box.expandByObject(o);
 const projected=[];
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
  const v=new THREE.Vector3(x,y,z).project(cam);projected.push([r.left+(v.x+1)*r.width/2,r.top+(1-v.y)*r.height/2]);
 }
 const minX=Math.max(Math.ceil(r.left+2),Math.floor(Math.min(...projected.map(v=>v[0]))));
 const maxX=Math.min(Math.floor(r.right-2),Math.ceil(Math.max(...projected.map(v=>v[0]))));
 const minY=Math.max(Math.ceil(r.top+2),Math.floor(Math.min(...projected.map(v=>v[1]))));
 const maxY=Math.min(Math.floor(r.bottom-2),Math.ceil(Math.max(...projected.map(v=>v[1]))));
 const bounds={minX,maxX,minY,maxY,world:[box.min.toArray(),box.max.toArray()]};
 const step=Math.max(1,Math.ceil(Math.sqrt(Math.max(0,maxX-minX+1)*Math.max(0,maxY-minY+1)/1400)));
 const pixels=[],hits=[],histogram={},blocked=[];
 const ray=new THREE.Raycaster();ray.layers.enableAll();
 function probe(x,y,force=false){
  const onCanvas=document.elementFromPoint(x,y)===c;
  ray.setFromCamera(new THREE.Vector2((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2),cam);
  const direct=ray.intersectObjects(targets,false)[0];
  if(!force&&(!direct||!onCanvas))return;
  const hit=onCanvas?latest.castRay(x,y):null;
  const p={x,y,onCanvas,direct:!!direct,hit:hit??null};
  if(hit===id)hits.push(p);
  else if(blocked.length<10&&direct&&onCanvas)blocked.push({...p,geometry:islandRawGroundDetail(p)});
  pixels.push(p);histogram[hit??"none"]=(histogram[hit??"none"]??0)+1;
 }
 if(pinned)for(const p of pinned)probe(p.x,p.y,true);
 else for(let x=minX;x<=maxX;x+=step)for(let y=minY;y<=maxY;y+=step)probe(x,y);
 // Prefer a pixel near the centroid of a real hit region rather than a
 // fragily exposed edge of the invisible target.
 const cx=hits.reduce((n,p)=>n+p.x,0)/Math.max(1,hits.length),cy=hits.reduce((n,p)=>n+p.y,0)/Math.max(1,hits.length);
 hits.sort((p,q)=>Math.hypot(p.x-cx,p.y-cy)-Math.hypot(q.x-cx,q.y-cy));
 return {id,targets:targets.length,bounds,step,pixels,hits,hitCount:hits.length,histogram,blocked};
}

function farWalkPixel(){
 const a=latest?.actors?.[0];if(!a)return null;
 const p=a.root.position;
 // Project actual points beyond the lower lobby's positive-Z boundary.
 // Test only pixels on the canvas with no original ground/hotspot.
 for(const z of [7,7.5,8,8.5,9,10,11,12])for(const dx of [0,.25,-.25,.5,-.5,1,-1]){
  const q=projectScreen(p.x+dx,0,z);if(q&&!latest.castGround(q.x,q.y)&&!latest.castRay(q.x,q.y))return {...q,projected:[p.x+dx,0,z],raw:islandRawGroundDetail(q)};
 }
 return null;
}
function specificPick(id){
 const o=latest.targets.find(o=>o.userData.ownerId===id&&visible(o));if(!o)return null;
 const p=o.getWorldPosition(new THREE.Vector3());
 for(const x of [0,.16,-.16,.35,-.35])for(const y of [0,.16,-.16,.35,-.35])for(const z of [0,.18,-.18]){
  const screen=projectScreen(p.x+x,p.y+y,p.z+z);
  if(screen&&latest.castRay(screen.x,screen.y)===id)return screen;
 }
 return null;
}

function actualAA(){
 if(!latest)return null;const r=latest.renderer,gl=r.getContext(),attrs=gl.getContextAttributes(),c=r.domElement;
 const samples=Number(gl.getParameter(gl.SAMPLES)),maxSamples=r.capabilities.isWebGL2?Number(gl.getParameter(gl.MAX_SAMPLES)):null;
 const coverage=new Set();latest.building?.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m.alphaToCoverage===true)coverage.add(m)});
 return {attr:attrs?.antialias??null,samples,maxSamples,width:c.width,height:c.height,cssWidth:c.clientWidth,cssHeight:c.clientHeight,dpr:devicePixelRatio,renderDpr:r.getPixelRatio(),rendererId:rendererIds.get(r),coverage:coverage.size};
}

function weightedVertices(actor,regex,step=3){
 const points=[];actor.model.updateMatrixWorld(true);
 actor.model.traverse(mesh=>{
  if(!mesh.isSkinnedMesh)return;
  const attr=mesh.geometry.attributes,v=new THREE.Vector3(),joints=new Set(mesh.skeleton.bones.map((b,i)=>regex.test(b.name)?i:-1).filter(i=>i>=0));
  for(let i=0;i<attr.position.count;i+=step){let w=0;for(let k=0;k<4;k++)if(joints.has(attr.skinIndex.array[i*4+k]))w+=attr.skinWeight.array[i*4+k];if(w>.55){mesh.getVertexPosition(i,v);v.applyMatrix4(mesh.matrixWorld);points.push(v.clone())}}
 });return points;
}
function chairPenetration(id=0){
 const actor=latest?.actors.find(x=>x.person.id===id);if(!actor?.model)return null;
 const chairs=[],sides=new Map();
 latest.building.traverse(o=>{if(o.isMesh&&ancestry(o).includes("Lounge_Set_107")&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>["RL_Velvet_Green","RL_Walnut"].includes(m.name))){chairs.push(o);for(const m of Array.isArray(o.material)?o.material:[o.material])if(!sides.has(m)){sides.set(m,m.side);m.side=THREE.DoubleSide;}}});
 const ray=new THREE.Raycaster(),dir=new THREE.Vector3(.2,.73,.45).normalize();
 function measure(points){let inside=0;for(const p of points){ray.set(p,dir);ray.far=4;const hits=ray.intersectObjects(chairs,false),dist=[];for(const h of hits)if(!dist.length||Math.abs(h.distance-dist.at(-1))>.0001)dist.push(h.distance);if(dist.length%2===1)inside++;}return {count:points.length,inside};}
 try{return {legs:measure(weightedVertices(actor,/^(L|R)_(Foot|Shin)$/)),tail:measure(weightedVertices(actor,/^Tail/)),meshes:chairs.length,pose:actor.clipName,tailQuaternion:actor.model.getObjectByName("Tail1")?.quaternion.toArray()};}finally{for(const [m,side] of sides)m.side=side;}
}
function stairTailContacts(id=0){
 const actor=latest?.actors.find(x=>x.person.id===id);if(!actor?.model)return null;
 const treads=[];latest.building.traverse(o=>{if(o.isMesh&&ancestry(o).includes("04_STAIR")&&(Array.isArray(o.material)?o.material:[o.material]).some(m=>m.name.startsWith("F07 /")||m.name.startsWith("F18 /")))treads.push(o)});
 const ray=new THREE.Raycaster(),gaps=[],points=weightedVertices(actor,/^Tail/);
 for(const p of points){ray.set(new THREE.Vector3(p.x,p.y+.5,p.z),new THREE.Vector3(0,-1,0));ray.far=2;const h=ray.intersectObjects(treads,false)[0];if(h)gaps.push(p.y-h.point.y);}
 return {pointCount:points.length,treadSamples:gaps.length,min:Math.min(...gaps),below:gaps.filter(x=>x<-.025).length,heading:actor.heading,clip:actor.clipName,tailQuaternion:actor.model.getObjectByName("Tail1")?.quaternion.toArray()};
}

function avatarProjection(id){
 if(!latest)return null;
 const a=latest.actors.find(q=>q.person.id===id),cam=latest.cam;
 if(!a?.model)return null;
 a.model.updateMatrixWorld(true);
 const v=new THREE.Vector3();let count=0,inside=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 a.model.traverse(o=>{
   if(!o.isSkinnedMesh||!visible(o))return;
   const vertices=o.geometry.attributes.position.count,stride=Math.max(1,Math.floor(vertices/2300));
   for(let i=0;i<vertices;i+=stride){
     o.getVertexPosition(i,v);v.applyMatrix4(o.matrixWorld).project(cam);count++;
     if(v.z>-1&&v.z<1&&Math.abs(v.x)<=1&&Math.abs(v.y)<=1)inside++;
     if(v.z>-1&&v.z<1){minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);minY=Math.min(minY,v.y);maxY=Math.max(maxY,v.y);}
   }
 });
 const bone=name=>a.model.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()).project(cam).toArray();
 return {count,inside,fraction:inside/Math.max(1,count),bounds:[minX,maxX,minY,maxY],head:bone("Head"),chest:bone("Chest"),root:a.root.position.toArray(),visible:a.model.visible};
}
function destinationMarker(){
 if(!latest)return null;
 const root=latest.scene.getObjectByName("navigation:destination"),arrow=root?.getObjectByName("navigation:destination-arrow");
 if(!root||!arrow)return null;
 const point=arrow.getWorldPosition(new THREE.Vector3()).project(latest.cam),pos=root.getWorldPosition(new THREE.Vector3());
 let count=0;latest.scene.traverse(o=>{if(o.name==="navigation:destination-arrow")count++;});
 return {id:root.uuid,count,rootVisible:visible(root),arrowVisible:visible(arrow),position:pos.toArray(),screen:[point.x,point.y,point.z],
   isSprite:arrow.isSprite,map:!!arrow.material?.map,depthTest:arrow.material?.depthTest,
   isPickable:latest.targets.includes(root)||latest.targets.includes(arrow)||root.children.some(o=>latest.targets.includes(o))};
}
function actorMaterialEvidence(){
 if(!latest?.actors)return [];
 return latest.actors.map(a=>{
  const materials=new Map(),meshes=[];
  a.model?.traverse(o=>{
   if(!o.isMesh)return;
   const ms=Array.isArray(o.material)?o.material:[o.material];
   meshes.push({uuid:o.uuid,name:o.name,materials:ms.map(m=>m.uuid)});
   for(const m of ms)materials.set(m.uuid,{uuid:m.uuid,opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite,alphaTest:m.alphaTest,color:m.color?.toArray(),map:m.map?.uuid??null});
  });
  return {id:a.person.id,loaded:!!a.model,visible:a.model?.visible??false,meshes,materials:[...materials.values()].sort((a,b)=>a.uuid.localeCompare(b.uuid))};
 });
}
function mapMaterialEvidence(){if(!latest?.building)return null;const seen=new Set(),rows=[];let meshes=0;latest.building.traverse(o=>{if(!o.isMesh)return;meshes++;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(seen.has(m))continue;seen.add(m);rows.push({name:m.name,color:m.color?.toArray(),texture:m.map?.image?[m.map.image.width,m.map.image.height]:null,roughness:m.roughness,metalness:m.metalness,alphaTest:m.alphaTest,transparent:m.transparent,side:m.side});}});return {meshes,materials:rows.sort((x,y)=>x.name.localeCompare(y.name))};}

function batchProof(){
 if(!latest?.building)return null;
 const source=new Map();latest.building.traverse(o=>{if(o.isMesh)source.set(o.uuid,o);});
 const root=latest.scene.getObjectByName("gamecore:static-render-batches");
 const rows=[],seen=new Set(),frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(latest.cam.projectionMatrix,latest.cam.matrixWorldInverse));let bad=0,duplicates=0,maxMatrixError=0;
 for(const mesh of root?.children??[]){
  if(!mesh.isInstancedMesh){bad++;continue;}
  const ids=mesh.userData.staticSourceIds??[],active=mesh.userData.staticVisibleSourceIds??[],cell=mesh.userData.staticBatchCell??null;
  if(mesh.count!==active.length||mesh.visible!==(active.length>0)||active.some(id=>!ids.includes(id)))bad++;
  for(const id of ids){
   if(seen.has(id))duplicates++;seen.add(id);
   const o=source.get(id);if(!o||o.geometry!==mesh.geometry||o.material!==mesh.material||o.layers.mask!==(1<<29))bad++;
   if(o&&(visible(o)&&(!mesh.userData.staticFrustumCulling||frustum.intersectsObject(o)))!==active.includes(id))bad++;
   if(o&&cell){const center=o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);if(Math.floor(center.x/cell.meters)+","+Math.floor(center.z/cell.meters)!==cell.id)bad++;}
  }
  const m=new THREE.Matrix4();
  active.forEach((id,i)=>{const o=source.get(id);if(!o){bad++;return;}mesh.getMatrixAt(i,m);for(let j=0;j<16;j++)maxMatrixError=Math.max(maxMatrixError,Math.abs(m.elements[j]-o.matrixWorld.elements[j]));});
  rows.push({name:mesh.name,id:mesh.uuid,count:mesh.count,sourceCount:ids.length,frustumCulling:!!mesh.userData.staticFrustumCulling,cell});
 }
 return {root:!!root,rows,sourceMeshes:source.size,sources:seen.size,bad,duplicates,maxMatrixError,active:rows.reduce((n,x)=>n+x.count,0)};
}
function staticSourceRayProof(){
 const root=latest?.scene.getObjectByName("gamecore:static-render-batches");if(!root||!latest.building)return null;
 const sources=new Map();latest.building.traverse(o=>{if(o.isMesh)sources.set(o.uuid,o);});
 for(const mesh of root.children)for(const id of mesh.userData.staticSourceIds??[]){
  const o=sources.get(id);if(!o||!visible(o))continue;
  const g=o.geometry,attr=g.getAttribute("position"),index=g.index;if(!attr)continue;
  const point=i=>new THREE.Vector3().fromBufferAttribute(attr,index?index.getX(i):i).applyMatrix4(o.matrixWorld);
  for(let i=0;i+2<Math.min(index?.count??attr.count,60);i+=3){
   const p=point(i),q=point(i+1),r=point(i+2),normal=new THREE.Vector3().crossVectors(q.clone().sub(p),r.clone().sub(p));
   if(normal.lengthSq()<1e-14)continue;normal.normalize();
   const origin=p.clone().add(q).add(r).multiplyScalar(1/3).addScaledVector(normal,.05),direction=normal.clone().negate();
   const ray=new THREE.Raycaster(origin,direction,0,.2),masked=ray.intersectObject(o,false).length;ray.layers.enable(29);
   const hit=ray.intersectObject(o,false)[0];
   if(hit)return {name:ancestry(o),id,masked,hit:hit.object===o,distance:hit.distance,cell:mesh.userData.staticBatchCell};
  }
 }
 return null;
}
function setBatchTestDisplay(batched){
 // Test-only A/B switch in a single live world: same pose, camera,
 // materials and original source transforms; no product test APIs added.
 const root=latest?.scene.getObjectByName("gamecore:static-render-batches");
 if(!root||!latest.building)return false;
 const ids=new Set(root.children.flatMap(mesh=>mesh.userData.staticSourceIds??[]));
 latest.building.traverse(o=>{if(ids.has(o.uuid))o.layers.set(batched?29:0);});
 root.visible=batched;latest.renderer.shadowMap.needsUpdate=true;return true;
}
// Independent proof: sample from the authored physical world box, confirm
// nearest visible rendered GLB triangle and call the unchanged castRay.
function inspectPhysical(id,bounds){
 const {renderer,cam,building,castRay}=latest,rect=renderer.domElement.getBoundingClientRect(),candidates=[];
 const ray=new THREE.Raycaster();ray.layers.enable(29);
 const [x0,y0,z0,x1,y1,z1]=bounds;
 for(const x of [.5,.25,.75,.1,.9])for(const y of [.5,.25,.75,.1,.9])for(const z of [.5,.25,.75,.1,.9]){
   const p=projectScreen(x0+(x1-x0)*x,y0+(y1-y0)*y,z0+(z1-z0)*z);
   if(!p||document.elementFromPoint(p.x,p.y)!==renderer.domElement)continue;
   if(castRay(p.x,p.y)!=="act:"+id)continue;
   ray.setFromCamera(new THREE.Vector2((p.x-rect.left)/rect.width*2-1,1-(p.y-rect.top)/rect.height*2),cam);
   const h=ray.intersectObject(building,true).find(h=>h.object.isMesh&&visible(h.object)&&h.distance>.08);
   if(!h)continue;
   const q=h.point;
   if(q.x<x0||q.x>x1||q.y<y0||q.y>y1||q.z<z0||q.z>z1)continue;
   const material=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;
   candidates.push({screen:p,point:q.toArray(),source:ancestry(h.object),material:material?.name,distance:h.distance});
   if(candidates.length>=4)return candidates[0];
 }
 return candidates[0]??null;
}
window.__y2Audit={godGrabLandmark,godGrabProjection,seatProbe(id,x,y){if(!latest)return null;return {station:latest.seatStatus?.(id),ray:latest.castRay(x,y),actors:latest.actors.map(a=>({id:a.person.id,dest:a.dest?.id??null,walking:a.walking,action:a.action,position:a.root.position.toArray()}))};},inspectPhysical,coffeeProbe(id){const a=latest.actors.find(a=>a.person.id===id),m=a?.coffeeMug;return {clip:a?.clipName,until:a?.coffeeUntil,sipUntil:a?.sipUntil,visible:m?.visible,scale:m?.scale.toArray(),bound:m?.parent?.name,hand:m?.parent?.getWorldPosition(new THREE.Vector3()).toArray(),cup:m?.getWorldPosition(new THREE.Vector3()).toArray(),root:a?.root.position.toArray()}},physicalCoffeePoint(){for(const z of [-2.38,-2.5,-2.62,-2.73,-2.85,-2.99])for(const y of [1.18,1.26,1.33,1.4,1.49])for(const x of [3.66,3.77,3.9,4.02,4.13]){const p=projectScreen(x,y,z);if(p&&latest.castRay(p.x,p.y)==="act:coffee-machine-pickup")return {...p,point:[x,y,z]};}return null;},pointerSample,clearPointerTrace(){pointerTrace=[]},get pointerTrace(){return [...pointerTrace]},startManualTrace,stopManualTrace,manualSample,cameraCollision,cameraTiming,fpsHeadingCandidates,zoomSample,cameraFrame,setCameraReplay(deltas){cameraReplay={deltas:[...deltas],cursor:0,trace:[],pending:false}},clearCameraReplay(){cameraReplay=null},cameraReplayResult(){return cameraReplay?{done:cameraReplay.cursor===cameraReplay.deltas.length&&cameraReplay.trace.length===cameraReplay.deltas.length,trace:[...cameraReplay.trace]}:null},
clearClockReplay(){clockReplay=null},startZoomTrace(){zoomTrace=[];zoomRecording=true},stopZoomTrace(){zoomRecording=false;return [...zoomTrace]},
clockFrame,observeClock,setClockReplay(deltas){clockReplay={deltas:[...deltas],cursor:0,trace:[],pending:false}},clockReplayResult(){return clockReplay?{done:clockReplay.cursor===clockReplay.deltas.length&&clockReplay.trace.length===clockReplay.deltas.length,trace:[...clockReplay.trace]}:null},batchProof,staticSourceRayProof,setBatchTestDisplay,frameCamera,before,after,chairPenetration,stairTailContacts,actualAA,avatarOcclusion,wallSeamProbe,stairFootContacts,specificPick,farWalkPixel,hotspotProjectionProbe,loungeSupport,groundPoint,selectNearbyGround,islandGroundScan,actionPoint,invalidGround,clearNav(){navTrace=[]},get navTrace(){return [...navTrace]},avatarProjection,destinationMarker,actorMaterialEvidence,mapMaterialEvidence,get frozenPose(){return frozenPose},freezePose(v){frozenPose=!!v},projectBounds(b){if(!latest)throw Error('no camera');const out=[];for(const x of [b.x0,b.x1])for(const y of [b.y0,b.y1])for(const z of [b.z0,b.z1])out.push(new THREE.Vector3(x,y,z).project(latest.cam).toArray());return out},setFixedCamera(v){fixed=v},loseContext(){const e=latest?.renderer?.getContext().getExtension("WEBGL_lose_context");if(!e)return false;e.loseContext();return true},hit(id){hitEvents.push({id,t:performance.now()})},get hits(){return [...hitEvents]},summary:summarize,clearFrames(){stamps=[]},frameStats(){
 const d=stamps.slice(1).map((t,i)=>t-stamps[i]),ordered=[...d].sort((a,b)=>a-b);
 return {count:d.length,elapsedMs:d.reduce((a,b)=>a+b,0),p50:ordered[Math.floor((ordered.length-1)*.5)]??null,p95:ordered[Math.floor((ordered.length-1)*.95)]??null,max:ordered.at(-1)??null};
},capture(){if(capture)throw Error("capture already pending");return new Promise(resolve=>{capture=resolve})},pickPoint};
// Fault injection is controlled solely by the isolated Playwright test.
// Never affects normal execution, other origins or the production artifact.
const originalGetContext=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(type,...args){
 if(window.__y2BlockNewWebGL&&/^(webgl2?|experimental-webgl)$/.test(type))return null;
 if(window.__y2ForceNoAA&&/^(webgl2?|experimental-webgl)$/.test(type)){args[0]={...(args[0]??{}),antialias:false};}
 return originalGetContext.call(this,type,...args);
};

// Observe actual resource completion and cancellation without replacing response
// bytes or weakening the product reader/abort behavior. Classification matches
// the original request URL and timing, not all ERR_ABORTED indiscriminately.
const networkTrace=[],replyRecords=new WeakMap(),streamRecords=new WeakMap();
const originalFetch=window.fetch.bind(window);
window.fetch=function(input,init){
 const url=typeof input==="string"?input:input instanceof URL?input.href:input.url,signal=init?.signal??input?.signal;
 const row={url,start:Date.now(),status:null,abortAt:null,eofAt:null,cancelAt:null,cancelAfterEof:false};
 networkTrace.push(row);
 if(signal){if(signal.aborted)row.abortAt=Date.now();else signal.addEventListener("abort",()=>{row.abortAt=Date.now()},{once:true});}
 return originalFetch(input,init).then(r=>{row.status=r.status;replyRecords.set(r,row);return r;},e=>{row.error=String(e);throw e});
};
const bodyDescriptor=Object.getOwnPropertyDescriptor(Response.prototype,"body");
Object.defineProperty(Response.prototype,"body",{...bodyDescriptor,get:function(){const body=bodyDescriptor.get.call(this),rec=replyRecords.get(this);if(body&&rec)streamRecords.set(body,rec);return body}});
const oldReader=ReadableStream.prototype.getReader;
ReadableStream.prototype.getReader=function(...args){
 const reader=oldReader.apply(this,args),row=streamRecords.get(this);
 if(row){const read=reader.read.bind(reader),cancel=reader.cancel.bind(reader);
 reader.read=(...a)=>read(...a).then(result=>{if(result.done)row.eofAt=Date.now();return result;});
 reader.cancel=(...a)=>{row.cancelAt=Date.now();row.cancelAfterEof=!!row.eofAt;return cancel(...a);};}
 return reader;
};
window.__y2NetworkTrace=networkTrace;
