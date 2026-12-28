import * as THREE from "three";
/** One standing reach-and-push on Mint's authored right upper arm, forearm,
 * and palm. The gate owns collision/leaf motion; the clip expresses the
 * visible opening gesture, not an assertion of exact contact IK. */
export const DOOR_OPEN_SECONDS=.85;
export function doorAnimations(animations:readonly THREE.AnimationClip[],rig:THREE.Object3D):THREE.AnimationClip[]{
 if(animations.some(c=>c.name==="DoorOpen"))return [];
 const bones=new Map<string,THREE.Bone>();
 rig.traverse(o=>{if((o as THREE.Bone).isBone)bones.set(o.name,o as THREE.Bone);});
 const root=bones.get("Root"),chest=bones.get("Chest"),head=bones.get("Head"),arm=bones.get("R_UpperArm"),fore=bones.get("R_Forearm"),hand=bones.get("R_Hand");
 if(!root||!chest||!head||!arm||!fore||!hand||fore.parent!==arm||hand.parent!==fore||fore.position.length()<.05||hand.position.length()<.05)return [];
 const rest=new Map([...bones].map(([n,o])=>[n,o.quaternion.clone()]));
 const phases=[
  {t:0,up:[-.40,-.91,.06],low:[-.15,-.98,.08],tilt:0,turn:0},
  {t:.20,up:[-.20,-.55,.81],low:[.38,.28,.88],tilt:-4,turn:3},
  {t:.40,up:[-.14,-.12,.98],low:[.07,.10,.99],tilt:-7,turn:6},
  {t:.56,up:[-.22,-.24,.95],low:[.05,.06,.99],tilt:-6,turn:4},
  {t:.72,up:[-.27,-.65,.71],low:[.2,-.49,.85],tilt:-2,turn:2},
  {t:DOOR_OPEN_SECONDS,up:[-.40,-.91,.06],low:[-.15,-.98,.08],tilt:0,turn:0}
 ];
 const pose=(p:typeof phases[number])=>{
  const q=new Map([...rest].map(([n,r])=>[n,r.clone()]));
  const bindArm=q.get(arm.name)!,bindFore=q.get(fore.name)!;
  const upper=new THREE.Quaternion().setFromUnitVectors(fore.position.clone().normalize().applyQuaternion(bindArm),new THREE.Vector3().fromArray(p.up).normalize()).multiply(bindArm);
  const lower=new THREE.Quaternion().setFromUnitVectors(hand.position.clone().normalize().applyQuaternion(bindFore),new THREE.Vector3().fromArray(p.low).normalize().applyQuaternion(upper.clone().invert())).multiply(bindFore);
  q.set(arm.name,upper);q.set(fore.name,lower);
  const palmOrientation=new THREE.Quaternion().setFromEuler(new THREE.Euler(-7*Math.PI/180,0,p.turn*Math.PI/180));
  if(p.t>0&&p.t<DOOR_OPEN_SECONDS)q.set(hand.name,upper.clone().multiply(lower).invert().multiply(palmOrientation));
  q.get(chest.name)!.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(p.tilt*Math.PI/180,p.turn*Math.PI/180,0)));
  q.get(head.name)!.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.tilt*.4*Math.PI/180,p.turn*.4*Math.PI/180,0)));
  return q;
 };
 const poses=phases.map(pose),tracks:THREE.KeyframeTrack[]=[];
 for(const n of bones.keys()){
  const values:number[]=[];let prev:THREE.Quaternion|undefined;
  for(const p of poses){const q=p.get(n)!.clone().normalize();if(prev&&prev.dot(q)<0)q.set(-q.x,-q.y,-q.z,-q.w);values.push(...q.toArray());prev=q;}
  tracks.push(new THREE.QuaternionKeyframeTrack(n+".quaternion",phases.map(p=>p.t),values));
 }
 const position=root.position.toArray();
 tracks.push(new THREE.VectorKeyframeTrack("Root.position",[0,DOOR_OPEN_SECONDS],[...position,...position]));
 return [new THREE.AnimationClip("DoorOpen",DOOR_OPEN_SECONDS,tracks)];
}
