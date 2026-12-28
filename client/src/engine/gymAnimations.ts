import * as THREE from "three";

const D=Math.PI/180;
type Side="L"|"R";
type V=readonly [number,number,number];
type Pose=Map<string,THREE.Quaternion>;
const v=(xyz:V)=>new THREE.Vector3(...xyz);
const euler=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x*D,y*D,z*D,"XYZ"));
const gymNames=new Set(["GymLift","GymYoga","GymDrink"]);
const required=["Root","Pelvis","Spine","Chest","Head","L_UpperArm","L_Forearm","L_Hand","R_UpperArm","R_Forearm","R_Hand","L_Thigh","L_Shin","L_Foot","R_Thigh","R_Shin","R_Foot"];
function findBones(rig:THREE.Object3D){
 const bones=new Map<string,THREE.Bone>();
 rig.traverse(o=>{if((o as THREE.Bone).isBone)bones.set(o.name,o as THREE.Bone);});
 if(required.some(n=>!bones.has(n)))return null;
 for(const side of ["L","R"]){
  const arm=bones.get(side+"_UpperArm")!,fore=bones.get(side+"_Forearm")!,hand=bones.get(side+"_Hand")!;
  if(fore.parent!==arm||hand.parent!==fore||fore.position.length()<.05||hand.position.length()<.05)return null;
 }
 return bones;
}
function restPose(bones:Map<string,THREE.Bone>):Pose{
 return new Map([...bones].map(([name,b])=>[name,b.quaternion.clone()]));
}
/** Works in the upper arm parent's local space, keeping the authored
 * shoulder/elbow lengths untouched. Rotations are expressed in the actual
 * mirrored Mint arm basis, not copied from a differently oriented rig. */
function aimArm(pose:Pose,bones:Map<string,THREE.Bone>,side:Side,upper:V,lower:V,handWorld?:THREE.Quaternion){
 const a=side+"_UpperArm",f=side+"_Forearm",h=side+"_Hand";
 const bindArm=pose.get(a)!.clone(),bindFore=pose.get(f)!.clone();
 const foreOffset=bones.get(f)!.position.clone().normalize(),handOffset=bones.get(h)!.position.clone().normalize();
 const q1=new THREE.Quaternion().setFromUnitVectors(foreOffset.clone().applyQuaternion(bindArm),v(upper).normalize()).multiply(bindArm);
 const localLower=v(lower).normalize().applyQuaternion(q1.clone().invert());
 const q2=new THREE.Quaternion().setFromUnitVectors(handOffset.clone().applyQuaternion(bindFore),localLower).multiply(bindFore);
 pose.set(a,q1);pose.set(f,q2);
 if(handWorld)pose.set(h,q1.clone().multiply(q2).invert().multiply(handWorld));
}
/** Keep the dumbbell bar along the palm's long local Z axis. Across-body
 * alignment gives the inner weight a useful clearance from the torso. */
function grip(side:Side,lower:V){
 const y=v(lower).normalize().negate();
 const z=new THREE.Vector3(side==="L"?1:-1,0,0).addScaledVector(y,-y.x*(side==="L"?1:-1)).normalize();
 const x=y.clone().cross(z).normalize();
 return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
}
function bend(pose:Pose,n:string,x:number,y:number,z:number){
 pose.set(n,pose.get(n)!.clone().multiply(euler(x,y,z)));
}
function clip(name:string,times:readonly number[],poses:Pose[],bones:Map<string,THREE.Bone>){
 const tracks:THREE.KeyframeTrack[]=[];
 for(const [n] of bones){
  const values:number[]=[];let previous:THREE.Quaternion|undefined;
  for(const pose of poses){
   const q=pose.get(n)!.clone().normalize();
   if(previous&&previous.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);
   values.push(...q.toArray());previous=q;
  }
  tracks.push(new THREE.QuaternionKeyframeTrack(n+".quaternion",Array.from(times),values));
 }
 // Explicitly restore the standing root instead of inheriting seated/lying
 // offsets. No locomotion, no changes to pelvis/feet translations.
 const root=bones.get("Root")!.position.toArray();
 tracks.push(new THREE.VectorKeyframeTrack("Root.position",[times[0]!,times[times.length-1]!],[...root,...root]));
 return new THREE.AnimationClip(name,times[times.length-1]!,tracks);
}
/** New looping actions on the existing Mint skeleton. Source clips remain
 * immutable; callers append the returned custom clips to their own mixer.
 * GymYoga is standing balance/crescent work with both feet planted (not a
 * full yoga curriculum), GymDrink is a bottle raise/pause/lower gesture. */
export function gymAnimations(animations:readonly THREE.AnimationClip[],rig:THREE.Object3D):THREE.AnimationClip[]{
 const found=findBones(rig);if(!found)return [];
 const bones=found;
 const result:THREE.AnimationClip[]=[];
 const lift=(angle:number)=>{
  const pose=restPose(bones),rad=angle*D;
  for(const side of ["L","R"] as const){
   const sign=side==="L"?1:-1;
   // Upper arm remains down and slightly outside the ribcage throughout.
   const lower:V=[sign*.24,-Math.cos(rad),Math.sin(rad)];
   aimArm(pose,bones,side,[sign*.55,-.83,.10],lower,grip(side,lower));
  }
  return pose;
 };
 const gymLift=clip("GymLift",[0,.55,1.12,1.65,2.2,2.72,3.4],[lift(8),lift(55),lift(138),lift(138),lift(84),lift(26),lift(8)],bones);
 function yoga(stage:"mountain"|"high"|"left"|"right"|"reach"){
  const pose=restPose(bones);
  if(stage==="mountain"){
   aimArm(pose,bones,"L",[.38,-.92,.05],[.20,-.97,.10]);
   aimArm(pose,bones,"R",[-.38,-.92,.05],[-.20,-.97,.10]);
  }else if(stage==="reach"){
   aimArm(pose,bones,"L",[.98,.12,.05],[.96,.18,.08]);
   aimArm(pose,bones,"R",[-.98,.12,.05],[-.96,.18,.08]);
   bend(pose,"Head",0,-9,0);
  }else{
   // V-shaped high crescent: hands outside the large cat ears.
   aimArm(pose,bones,"L",[.63,.77,.14],[.32,.94,.10]);
   aimArm(pose,bones,"R",[-.63,.77,.14],[-.32,.94,.10]);
   if(stage==="left"){bend(pose,"Spine",0,0,9);bend(pose,"Chest",0,0,7);bend(pose,"Head",0,0,-8);}
   if(stage==="right"){bend(pose,"Spine",0,0,-9);bend(pose,"Chest",0,0,-7);bend(pose,"Head",0,0,8);}
  }
  return pose;
 }
 const gymYoga=clip("GymYoga",[0,1,2,3.1,4.2,5.3,6.4,7.5,8.6,9.6,10.5],
 [yoga("mountain"),yoga("high"),yoga("left"),yoga("left"),yoga("high"),yoga("right"),yoga("right"),yoga("high"),yoga("reach"),yoga("reach"),yoga("mountain")],bones);
 function drink(raised:boolean){
  const pose=restPose(bones);
  aimArm(pose,bones,"L",[.42,-.90,.04],[.11,-.99,.05]);
  // Bottle tilted toward the face after the arm raises. This is a standing
  // hydration gesture, not the original seated Coffee/coffee reward.
  aimArm(pose,bones,"R",raised?[-.28,.43,.85]:[-.42,-.86,.25],raised?[.50,.48,.72]:[.12,-.75,.65],euler(raised?-32:0,0,raised?12:0));
  if(raised)bend(pose,"Head",5,-7,0);
  return pose;
 }
 const gymDrink=clip("GymDrink",[0,.6,1.25,2.15,2.85,3.5,4.2],[drink(false),drink(false),drink(true),drink(true),drink(true),drink(false),drink(false)],bones);
 for(const c of [gymLift,gymYoga,gymDrink])if(gymNames.has(c.name)&&!animations.some(old=>old.name===c.name))result.push(c);
 return result;
}
/** Bound to the real hand bones. No additional animation bindings or
 * downloaded assets. The scene controls visibility based on active station
 * action, and owns geometry/material disposal with the role clone. */
export function attachGymProps(rig:THREE.Object3D):{weights:THREE.Object3D[];bottle?:THREE.Object3D}{
 const bones=findBones(rig);if(!bones)return {weights:[]};
 const weights:THREE.Object3D[]=[];
 const cylinder=(r1:number,r2:number,length:number,material:THREE.Material)=>new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,length,12),material);
 const group=(parent:THREE.Bone,name:string,xyz:V)=>{
  const existing=parent.children.find(c=>c.name===name);if(existing)return {part:existing,created:false};
  const part=new THREE.Group();part.name=name;part.position.set(...xyz);part.visible=false;part.userData.gymProp=true;parent.add(part);return {part,created:true};
 };
 for(const side of ["L","R"] as const){
  const {part,created}=group(bones.get(side+"_Hand")!,side+"_GymDumbbell",[0,-.020,.020]);
  if(created){
   const metal=new THREE.MeshStandardMaterial({color:0x9db1b4,metalness:.65,roughness:.37});
   const rubber=new THREE.MeshStandardMaterial({color:0x344c62,roughness:.7});
   const rings=new THREE.MeshStandardMaterial({color:0x8ed3c8,roughness:.58});
   const rod=cylinder(.022,.022,.31,metal);rod.rotation.x=Math.PI/2;part.add(rod);
   for(const sign of [-1,1]){
    const disk=cylinder(.076,.076,.064,rubber);disk.rotation.x=Math.PI/2;disk.position.z=sign*.139;part.add(disk);
    const edge=cylinder(.057,.057,.012,rings);edge.rotation.x=Math.PI/2;edge.position.z=sign*.177;part.add(edge);
   }
  }
  weights.push(part);
 }
 const {part:bottle,created}=group(bones.get("R_Hand")!,"GymWaterBottle",[0,.03,.04]);
 if(created){
  const bodyMat=new THREE.MeshStandardMaterial({color:0x75b6cb,roughness:.5,metalness:.08});
  const capMat=new THREE.MeshStandardMaterial({color:0x244b61,roughness:.72});
  const stripeMat=new THREE.MeshStandardMaterial({color:0xd5ece4,roughness:.62});
  const body=cylinder(.046,.044,.156,bodyMat);bottle.add(body);
  const cap=cylinder(.029,.029,.038,capMat);cap.position.y=.097;bottle.add(cap);
  const label=cylinder(.0465,.0465,.055,stripeMat);label.position.y=-.015;bottle.add(label);
 }
 return {weights,bottle};
}
