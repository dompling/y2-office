import { AnimationClip, type KeyframeTrack } from "three";

export const COFFEE_DURATION_MS=300_000;
export const COFFEE_SIP_MS=4_650;
export const coffeeKey=(id:number)=>"y2-office-coffee-v1-"+id;

/** Absolute browser-local expiration. No elapsed time is accumulated by
 * the renderer; pausing/backgrounding/reloading cannot extend a cup. */
export function coffeeExpiry(value:unknown,now:number):number {
  const n=typeof value==="string"&&value!==""?Number(value):value;
  return typeof n==="number"&&Number.isFinite(n)&&n>now&&n<=now+COFFEE_DURATION_MS?n:0;
}

export function pickupCoffee(previous:number,now:number,acceptedMachineArrival:boolean):number {
  const active=coffeeExpiry(previous,now);
  return active|| (acceptedMachineArrival?now+COFFEE_DURATION_MS:0);
}

export function coffeeStorage():Storage|null {
  try{return window.localStorage;}catch{return null;}
}

export function readCoffee(storage:Pick<Storage,"getItem">|null,id:number,now:number):number {
  try{return coffeeExpiry(storage?.getItem(coffeeKey(id)),now);}catch{return 0;}
}
export function writeCoffee(storage:Pick<Storage,"setItem">|null,id:number,expires:number):void {
  try{storage?.setItem(coffeeKey(id),String(expires));}catch{/* local-only fallback remains valid */}
}

/** The real Mint mug and right arm use these authored tracks. A standing
 * sip keeps the original seated clip's upper body but no root, pelvis or
 * leg tracks. Carry variants retain the underlying locomotion/seat poses. */
const rightArm=/^R_(?:UpperArm|Forearm|Hand)\.(?:quaternion|position)$/;
const mugTrack=/^CoffeeMug\.(?:quaternion|position|scale)$/;
const drinkUpper=/^(?:Chest|Spine|Head)\.(?:quaternion|position)$/;
export function coffeeAnimations(clips:readonly AnimationClip[]):AnimationClip[] {
  const source=clips.find(c=>c.name==="Coffee");
  if(!source)return [];
  const arm=source.tracks.filter(t=>rightArm.test(t.name)||mugTrack.test(t.name));
  if(!["R_UpperArm.quaternion","R_Forearm.quaternion","CoffeeMug.position","CoffeeMug.quaternion","CoffeeMug.scale"].every(name=>arm.some(t=>t.name===name)))return [];
  const stand=new AnimationClip("CoffeeStanding",source.duration,source.tracks.filter(t=>rightArm.test(t.name)||mugTrack.test(t.name)||drinkUpper.test(t.name)).map(t=>t.clone()));
  const neutral=clips.find(c=>c.name==="Idle");
  // Bind-pose tracks missing from a clip are restored by the mixer. Keep
  // standing leg/root tracks from Idle, not the seated Coffee action.
  if(neutral)stand.tracks.push(...neutral.tracks.filter(t=>!stand.tracks.some(s=>s.name===t.name)&&!mugTrack.test(t.name)).map(t=>t.clone()));
  const variants=[stand];
  for(const base of clips.filter(c=>["Idle","Walk","Run","SitDown"].includes(c.name))){
    const fixed=arm.map(t=>{
      const track=t.clone() as KeyframeTrack;
      track.times=new Float32Array([0,base.duration]);
      const v=t.values.slice(0,t.getValueSize());
      track.values=new Float32Array([...v,...v]);
      return track;
    });
    variants.push(new AnimationClip(base.name+"CoffeeCarry",base.duration,[...base.tracks.filter(t=>!rightArm.test(t.name)&&!mugTrack.test(t.name)).map(t=>t.clone()),...fixed]));
  }
  return variants;
}
