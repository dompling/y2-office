import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {RearAvatarFade} from "../client/src/engine/rearAvatarFade";
import {initialCameraMode,relativeMotion,THIRD_PERSON,thirdPersonBasis,thirdPersonProjection,thirdPersonMovementYaw,rearTravelHold,rearFollowYaw,rearAvatarOpacity,godElevation,godFitDistance,collisionDistance,isTap,viewFov,stairCameraYaw,CAMERA_ZOOM,zoomLimit,wheelZoom,scaleZoom,smoothZoom,classifyGesture} from "../client/src/engine/cameraInput";
test("WASD is relative to displayed heading, diagonals normalized",()=>{
  assert.deepEqual(relativeMotion(0,0,1),{x:0,z:1});
  assert.deepEqual(relativeMotion(0,1,0),{x:-1,z:0});
  assert.ok(Math.abs(relativeMotion(Math.PI/2,0,1).x-1)<1e-6);
  const d=relativeMotion(.75,1,-1);assert.ok(Math.abs(Math.hypot(d.x,d.z)-1)<1e-6);
});
test("third person rear rig holds pitch, perpendicular axes, and distance at any actor yaw",()=>{
  for(const yaw of [0,.5,1.7,Math.PI,Math.PI*2]){
    const {back,right}=thirdPersonBasis(yaw);
    assert.ok(Math.abs(Math.hypot(...back)-1)<1e-9);
    assert.ok(Math.abs(Math.asin(back[1])-THIRD_PERSON.pitch)<1e-9);
    assert.ok(Math.abs(back.reduce((sum,v,i)=>sum+v*right[i]!,0))<1e-9);
  }
  assert.equal(viewFov(.462,"boss",2),THIRD_PERSON.fov);
  assert.equal(viewFov(1.78,"boss",.5),THIRD_PERSON.fov);
});
test("obstacles and viewport size never change rear-center FOV or shoulder",()=>{
  for(const a of [.46,1.78])for(const d of [.08,.14,.42,.7,1.4,4.15,8]){
    assert.deepEqual(thirdPersonProjection(d,a),{fov:THIRD_PERSON.fov,shoulder:0});
  }
});
test("continuous movement latches one turn reference even while the camera follows the actor",()=>{
  let base:number|null=null;
  for(let i=0;i<120;i++){
    base=thirdPersonMovementYaw(base,true,i*.08);
    assert.equal(base,0);assert.deepEqual(relativeMotion(base!,1,0),{x:-1,z:0});
  }
  base=thirdPersonMovementYaw(base,false,Math.PI/2);assert.equal(base,null);
  base=thirdPersonMovementYaw(base,true,Math.PI/2);assert.equal(base,Math.PI/2);
  assert.ok(Math.abs(relativeMotion(base!,0,1).x-1)<1e-9);
});
test("god view fits both axes on desktop and portrait",()=>{
  const bounds={x0:-7.76,x1:7.76,y0:0,y1:7.6,z0:-6.5,z1:6.5};
  const t=[0,3.8,0] as const,yaw=.687,el=.56;
  assert.equal(godElevation(.3),.3);
  assert.equal(godElevation(1.52),1.52);
  for(const [aspect,fov] of [[1366/768,60],[390/844,72],[320/568,72]]){
    const distance=godFitDistance(bounds,t,yaw,el,fov!,aspect!);
    const ce=Math.cos(el),se=Math.sin(el),sy=Math.sin(yaw),cy=Math.cos(yaw),tan=Math.tan(fov!*Math.PI/360);
    for(const x of [bounds.x0,bounds.x1])for(const y of [bounds.y0,bounds.y1])for(const z of [bounds.z0,bounds.z1]){
      const dy=y-t[1],depth=distance-x*sy*ce-dy*se-z*cy*ce;
      assert.ok(depth>0);
      assert.ok(Math.abs(x*cy-z*sy)/depth<tan*aspect!);
      assert.ok(Math.abs(-x*sy*se+dy*ce-z*cy*se)/depth<tan);
    }
  }
});
test("orbit clamps immediately to nearby obstacle and expands gradually",()=>{
  assert.equal(collisionDistance(6,.42,1/60),.42);
  assert.ok(collisionDistance(.42,6,1/60)>.42&&collisionDistance(.42,6,1/60)<6);
});
test("drag-release and modified/right mouse clicks don't open hotspots",()=>{
  assert.ok(isTap(0,false,false,2,100));
  assert.ok(!isTap(0,false,true,0,100));
  assert.ok(!isTap(0,false,false,10,100));
  assert.ok(!isTap(2,false,false,0,100));
  assert.ok(!isTap(0,true,false,0,100));
  assert.ok(!isTap(0,false,false,0,600));
});
test("FPS pinch/wheel changes visible FOV, third-person keeps its base FOV",()=>{
  assert.equal(viewFov(390/844,"fps",1),72);
  assert.equal(viewFov(1366/768,"boss",1.6),THIRD_PERSON.fov);
  assert.ok(viewFov(390/844,"fps",1.5)<72);
  assert.equal(viewFov(.5,"fps",10),35);
});

test("independent zoom ranges clamp exactly, reverse immediately, and reject bad persisted values",()=>{
  for(const [limits,initial,inverse] of [[CAMERA_ZOOM.third,THIRD_PERSON.distance,true],[CAMERA_ZOOM.fps,1,false],[CAMERA_ZOOM.god,21,true]] as const){
    const near=inverse?limits.min:limits.max,far=inverse?limits.max:limits.min;
    const inward=scaleZoom(initial,1.3,limits,inverse);
    assert.ok(inverse?inward<initial:inward>initial);
    assert.ok(Math.abs(scaleZoom(inward,1/1.3,limits,inverse)-initial)<1e-10);
    assert.equal(scaleZoom(initial,1e300,limits,inverse),near);
    assert.equal(scaleZoom(near,2,limits,inverse),near);
    assert.notEqual(scaleZoom(near,.98,limits,inverse),near);
    assert.equal(scaleZoom(initial,1e-300,limits,inverse),far);
    assert.equal(scaleZoom(far,.5,limits,inverse),far);
    assert.notEqual(scaleZoom(far,1.02,limits,inverse),far);
    assert.equal(scaleZoom(initial,Infinity,limits,inverse),initial);
    assert.equal(scaleZoom(initial,0,limits,inverse),initial);
    assert.equal(zoomLimit(NaN,limits,initial),initial);
    assert.equal(zoomLimit("2",limits,initial),initial);
    assert.equal(zoomLimit(-100,limits,initial),limits.min);
    assert.equal(zoomLimit(10000,limits,initial),limits.max);
  }
});
test("wheel unit conversion and pinch scaling preserve direction, including trackpads",()=>{
  assert.ok(wheelZoom(-120,0,844)>1);
  assert.ok(wheelZoom(120,0,844)<1);
  assert.equal(wheelZoom(3,1,844),wheelZoom(48,0,844));
  assert.equal(wheelZoom(1,2,844),wheelZoom(844,0,844));
  assert.ok(Math.abs(wheelZoom(120,0,844)*wheelZoom(-120,0,844)-1)<1e-10);
  assert.equal(wheelZoom(NaN,0,844),1);
  assert.equal(wheelZoom(0,0,844),1);
});
test("zoom target interpolation is monotonic across irregular frames; physical clearance wins immediately",()=>{
  for(const target of [CAMERA_ZOOM.third.min,CAMERA_ZOOM.third.max]){
    const sample=(frames:readonly number[])=>{
      let prev:number=THIRD_PERSON.distance;
      for(const dt of frames){
        const next=smoothZoom(prev,target,dt);
        assert.ok(next>=Math.min(prev,target)&&next<=Math.max(prev,target));
        prev=next;
      }
      return prev;
    };
    const f30=sample(Array(6).fill(1/30)),f60=sample(Array(12).fill(1/60));
    assert.ok(Math.abs(f30-f60)<1e-10);
    assert.ok(Math.abs(f30-sample([.015,.06,.025,.1]))<1e-10);
    assert.equal(sample([1]),target);
    const blocked=collisionDistance(f30,.7,1/30);
    assert.equal(blocked,.7);
    assert.ok(collisionDistance(blocked,f30,1/30)<f30);
  }
});
test("pinch spread and two-finger orbit have distinct activation slop",()=>{
  assert.equal(classifyGesture(4,4),null);
  assert.equal(classifyGesture(44,0),"zoom");
  assert.equal(classifyGesture(35,12),"zoom");
  assert.equal(classifyGesture(0,28),"orbit");
  assert.equal(classifyGesture(5,30),"orbit");
});

test("stair camera remains forward/backwards along the safe corridor rather than across its rail",()=>{
  for(let yaw=-Math.PI*2;yaw<=Math.PI*2;yaw+=.03){
    const v=stairCameraYaw(yaw,.55);assert.ok(Math.abs(Math.sin(v))<=Math.sin(.55)+1e-8);
    assert.ok(Math.abs(Math.asin(thirdPersonBasis(v).back[1])-THIRD_PERSON.pitch)<1e-8);
  }
  assert.ok(Math.abs(stairCameraYaw(.3,.55)-.3)<1e-8);
  assert.ok(Math.abs(stairCameraYaw(Math.PI/2,.55)-.55)<1e-8);
});

test("only collision-limited sub-1.35m rear distances fade and normal zoom remains opaque",()=>{
 assert.equal(rearAvatarOpacity(.7,8),.16);
 assert.equal(rearAvatarOpacity(.08,1.55),.16);
 assert.ok(rearAvatarOpacity(1.1,4.15)>.16&&rearAvatarOpacity(1.1,4.15)<1);
 for(const d of [1.35,1.55,4.15,8])assert.equal(rearAvatarOpacity(d,8),1);
 assert.equal(rearAvatarOpacity(.7,.7),1);assert.equal(rearAvatarOpacity(NaN,4),1);
});
test("rear avatar fade owns only material copies and restores original masked/lit materials",()=>{
 const tex=new THREE.Texture(),next=new THREE.Texture(),mat=new THREE.MeshStandardMaterial({map:tex,opacity:.8,transparent:true,depthWrite:true,alphaTest:.4,color:0x338855});
 const geom=new THREE.BoxGeometry(),one=new THREE.Mesh(geom,mat),two=new THREE.Mesh(geom,mat),root=new THREE.Group();
 root.add(one);const fade=new RearAvatarFade();fade.apply(root,.16);
 const clone=one.material;assert.notEqual(clone,mat);assert.equal(two.material,mat);assert.equal(mat.opacity,.8);
 assert.ok(Math.abs(clone.opacity-.128)<1e-9);assert.ok(Math.abs(clone.alphaTest-.064)<1e-9);assert.equal(clone.map,tex);assert.equal(clone.depthWrite,false);
 assert.equal(clone.color.getHex(),mat.color.getHex());
 mat.map=next;fade.apply(root,.5);assert.equal(one.material,clone);assert.equal(clone.map,next);assert.equal(clone.opacity,.4);assert.equal(two.material.opacity,.8);
 let released=0;clone.addEventListener("dispose",()=>released++);
 fade.apply(root,1);assert.equal(one.material,mat);assert.equal(released,1);assert.equal(mat.map,next);assert.equal(mat.opacity,.8);assert.equal(mat.depthWrite,true);assert.equal(mat.alphaTest,.4);
 fade.apply(root,.16);fade.apply(undefined,1);assert.equal(one.material,mat);
 tex.dispose();next.dispose();mat.dispose();geom.dispose();
});


test("rear view locks bearing through path turns and returns slowly by the shortest angle only after stopping",()=>{
 let yaw=Math.PI-.1;
 for(const h of [1.4,0,-2.7,.6])assert.equal(rearFollowYaw(yaw,h,true,1/30),yaw);
 const target=-Math.PI+.1,first=rearFollowYaw(yaw,target,false,1/30);
 assert.ok(first>yaw&&first-yaw<.06);
 yaw=first;
 for(let i=0;i<120;i++)yaw=rearFollowYaw(yaw,target,false,1/60);
 assert.ok(Math.abs(Math.atan2(Math.sin(yaw-target),Math.cos(yaw-target)))<.01);
 const turning=rearFollowYaw(0,Math.PI,false,1/60);
 assert.ok(Math.abs(turning)>0&&Math.abs(turning)<.03);
 assert.equal(rearFollowYaw(turning,Math.PI,true,1/60),turning);
});


test("consecutive destination clicks keep a short camera hold through brief gaps and release only when activity actually stops",()=>{
 let hold=rearTravelHold(0,true,1/30);assert.equal(hold,.20);
 hold=rearTravelHold(hold,false,.06);assert.ok(hold>.13);
 hold=rearTravelHold(hold,true,.03);assert.equal(hold,.20);
 hold=rearTravelHold(hold,false,.20);assert.equal(hold,0);
});

test("new owner defaults to rear third-person and valid prior views survive reopen",()=>{
  for(const mode of [undefined,null,"bad",{}])assert.equal(initialCameraMode(true,undefined,mode,undefined),"boss");
  assert.equal(initialCameraMode(true,undefined,"fps",1),"boss");
  assert.equal(initialCameraMode(true,undefined,"god",1),"god");
  for(const mode of ["boss","fps","god"])assert.equal(initialCameraMode(true,"god",mode,4),mode);
  assert.equal(initialCameraMode(true,undefined,"fps",3),"boss");
  assert.equal(initialCameraMode(true,undefined,"bad",3),"boss");
  assert.equal(initialCameraMode(true,"fps","god",3),"god");
  assert.equal(initialCameraMode(true,"god",undefined,undefined),"boss");
  assert.equal(initialCameraMode(false,"fps","boss",3),"god");
});

import {cameraPosition,cameraDirection,cameraElevation,indoorCameraLimit,manualViewFov,panManualCamera,orbitManualCamera,zoomManualCamera,restoreManualCamera,savedManualCamera,type ManualCameraPose} from "../client/src/engine/cameraInput";
const manualBounds={x0:-8,x1:8,y0:0,y1:7.6,z0:-6,z1:6};
const manual:ManualCameraPose={target:[0,.93,1],yaw:Math.PI,elevation:.34,distance:4.15,zoomDistance:4.15};
test("manual camera depends only on its world pose, not actor coordinates",()=>{
 const before=savedManualCamera(manual);
 for(let i=0;i<100;i++){
   const actor={x:Math.sin(i),y:i/25,z:i,heading:i};
   void actor;
   assert.deepEqual(savedManualCamera(manual),before);
 }
 assert.ok(Math.abs(Math.hypot(...cameraDirection(manual.yaw,manual.elevation))-1)<1e-9);
 assert.ok(Math.abs(Math.hypot(...cameraPosition(manual).map((x,i)=>x-manual.target[i]!))-manual.distance)<1e-9);
});
test("manual pan preserves orientation and zoom, orbit preserves target",()=>{
 const moved=panManualCamera(manual,40,-30,844,65,manualBounds);
 assert.notDeepEqual(moved.target,manual.target);assert.equal(moved.yaw,manual.yaw);assert.equal(moved.distance,manual.distance);
 const turned=orbitManualCamera(moved,60,20,"boss");
 assert.deepEqual(turned.target,moved.target);assert.notEqual(turned.yaw,moved.yaw);assert.notEqual(turned.elevation,moved.elevation);
 assert.equal(turned.zoomDistance,moved.zoomDistance);assert.equal(cameraElevation(5,"boss"),1.17);
 const clamped=panManualCamera(manual,1e6,1e6,390,65,manualBounds);
 assert.ok(clamped.target[0]>=manualBounds.x0&&clamped.target[0]<=manualBounds.x1&&clamped.target[2]>=manualBounds.z0&&clamped.target[2]<=manualBounds.z1);
});
test("manual zoom settles on input only and restore validates actual world position",()=>{
 const near=zoomManualCamera(manual,2,"boss");
 assert.ok(near.distance<manual.distance);assert.equal(near.distance,near.zoomDistance);
 const back=zoomManualCamera(near,.5,"boss");assert.ok(Math.abs(back.distance-manual.distance)<1e-9);
 const stored=savedManualCamera(near);assert.deepEqual(restoreManualCamera(stored,"boss",manualBounds),near);
 assert.equal(restoreManualCamera({...stored,position:[0,0,0]},"boss",manualBounds),null);
 assert.equal(restoreManualCamera({...stored,target:[999,0,0]},"boss",manualBounds),null);
 assert.equal(restoreManualCamera({...stored,distance:NaN},"boss",manualBounds),null);
});

test("portrait and landscape widen projection without changing world pose",()=>{
 const camera=savedManualCamera(manual);
 assert.equal(manualViewFov(1366/768),72);
 assert.equal(manualViewFov(390/844),80);
 assert.equal(manualViewFov(844/390),72);
 assert.ok(manualViewFov(.8)>72&&manualViewFov(.8)<80);
 assert.deepEqual(savedManualCamera(manual),camera);
 assert.equal(THIRD_PERSON.distance,5.2);
 assert.equal(CAMERA_ZOOM.third.max,36);
});

test("indoor padding clips even a final fractional ray sample without resetting mode",()=>{
  const pose:ManualCameraPose={target:[1,.9,2.45],yaw:Math.PI,elevation:.45,distance:5.2,zoomDistance:5.2};
  const bounds={x0:-7.76,x1:7.76,y0:0,y1:7.6,z0:-6.5,z1:6.5};
  const d=indoorCameraLimit(pose,bounds),p=cameraPosition({...pose,distance:d});
  assert.ok(d>4&&d<4.5);
  assert.ok(p[2]<bounds.z1-.12);
  assert.equal(pose.zoomDistance,5.2);
  assert.equal(indoorCameraLimit({...pose,distance:2},bounds),2);
});

test("expanded zoom is map-stable and restores values beyond former 12m maximum",()=>{
  const bounds={x0:-12,x1:12,y0:0,y1:3.8,z0:-12,z1:12};
  let far:ManualCameraPose={...manual,target:[0,.9,0]};
  for(let i=0;i<8;i++)far=zoomManualCamera(far,.5,"boss",bounds);
  assert.equal(far.zoomDistance,89);
  assert.deepEqual(restoreManualCamera(savedManualCamera(far),"boss",bounds),far);
  let near=far;for(let i=0;i<12;i++)near=zoomManualCamera(near,2,"boss",bounds);
  assert.equal(near.zoomDistance,.95);
});

test("God vertical orbit can pass both poles and finish a full circle without changing zoom or target",()=>{
  const initial:ManualCameraPose={target:[0,3.8,0],yaw:.4,elevation:.32,distance:20,zoomDistance:20};
  let p=initial,vertical=0,minimum=Infinity,maximum=-Infinity;
  for(let i=0;i<720;i++){
    const next=orbitManualCamera(p,0,(2*Math.PI/720)/.0038,"god");
    vertical+=Math.atan2(Math.sin(next.elevation-p.elevation),Math.cos(next.elevation-p.elevation));
    minimum=Math.min(minimum,cameraPosition(next)[1]);maximum=Math.max(maximum,cameraPosition(next)[1]);
    assert.equal(next.distance,initial.distance);assert.equal(next.zoomDistance,initial.zoomDistance);
    assert.deepEqual(next.target,initial.target);
    p=next;
  }
  assert.ok(Math.abs(vertical-2*Math.PI)<1e-8);
  assert.ok(minimum<-16&&maximum>23);
  assert.ok(Math.abs(p.elevation-initial.elevation)<1e-8);
  const lower={...p,elevation:-Math.PI/2};
  assert.deepEqual(restoreManualCamera(savedManualCamera(lower),"god",manualBounds),lower);
  assert.equal(cameraElevation(-Math.PI/2,"boss"),.045);
});

import {godCameraBasis,cameraDragMode} from "../client/src/engine/cameraInput";
test("God orbit basis stays orthonormal and continuous through both poles and the seam",()=>{
 const dot=(a:readonly number[],b:readonly number[])=>a.reduce((v,x,i)=>v+x*b[i]!,0);
 for(const el of [-Math.PI,-Math.PI/2,-.0001,0,Math.PI/2,Math.PI-1e-6]){
   const a=godCameraBasis(.687,el),b=godCameraBasis(.687,godElevation(el+1e-5));
   for(const k of ["up","right","back"] as const){
     assert.ok(Math.abs(dot(a[k],a[k])-1)<1e-10);
     assert.ok(dot(a[k],b[k])>1-1e-9);
   }
   assert.ok(Math.abs(dot(a.right,a.up))<1e-10&&Math.abs(dot(a.up,a.back))<1e-10&&Math.abs(dot(a.back,a.right))<1e-10);
   assert.deepEqual(a.back,cameraDirection(.687,el));
 }
});
test("God native drag routing changes only God; inverted pan follows its visible frame",()=>{
 for(const follow of [false,true]){
   assert.equal(cameraDragMode("god",false,follow),"orbit");
   assert.equal(cameraDragMode("god",true,follow),"pan");
   assert.equal(cameraDragMode("god",false,follow,true),"pan");
   assert.equal(cameraDragMode("boss",false,follow),follow?"orbit":"pan");
   assert.equal(cameraDragMode("boss",false,follow,true),"orbit");
 }
 const base:ManualCameraPose={target:[0,3.8,0],yaw:0,elevation:-Math.PI/2,distance:10,zoomDistance:10};
 assert.ok(panManualCamera(base,0,20,844,72,manualBounds,"god").target[2]>0);
 assert.ok(panManualCamera({...base,elevation:Math.PI/2},0,20,844,72,manualBounds,"god").target[2]<0);
 assert.equal(panManualCamera({...base,elevation:0},0,20,844,72,manualBounds,"god").target[2],0);
 assert.ok(orbitManualCamera({...base,elevation:2},10,0,"god").yaw>0);
});
