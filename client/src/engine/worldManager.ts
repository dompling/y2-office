/** The renderer/UI do not own map transaction identity. This small
 * lifecycle manager is independent of React, Three and asset formats. */
export interface WorldIdentity {readonly id:string;readonly key:number;readonly revision?:number}
export interface WorldPreparation<T extends WorldIdentity> {slot:T;release:()=>void}
export type WorldTransition<T extends WorldIdentity>=Readonly<{slot:T}>;
type Timer=ReturnType<typeof setTimeout>;
interface WorldScheduler{set:(fn:()=>void,ms:number)=>Timer;clear:(timer:Timer)=>void}
type Pending<T extends WorldIdentity>={token:WorldTransition<T>;release:()=>void;timer?:Timer;timerEpoch:number;released:boolean};
const scheduler:WorldScheduler={set:(fn,ms)=>setTimeout(fn,ms),clear:timer=>clearTimeout(timer)};
export class WorldManager<T extends WorldIdentity>{
 private pending:Pending<T>|null=null;
 private sequence:number;
 private current:T;
 constructor(initial:T,private readonly timers:WorldScheduler=scheduler){this.current=initial;this.sequence=initial.key;}
 get active(){return this.current;}
 get staged(){return this.pending?.token.slot??null;}
 owns(t:WorldTransition<T>){return this.pending?.token===t;}
 begin(create:(key:number)=>WorldPreparation<T>):WorldTransition<T>{
  this.discard();
  const key=++this.sequence,next=create(key);
  const sameMap=next.slot.id===this.current.id;
  const newerRevision=Number.isSafeInteger(next.slot.revision)&&next.slot.revision!>(this.current.revision??0);
  if(next.slot.key!==key||sameMap&&!newerRevision){next.release();throw new Error("Invalid new world identity");}
  const token:WorldTransition<T>={slot:next.slot};
  this.pending={token,release:next.release,timerEpoch:0,released:false};
  return token;
 }
 private retire(p:Pending<T>){
  if(p.released)return;
  p.released=true;
  if(p.timer!==undefined){this.timers.clear(p.timer);p.timer=undefined;}
  p.release();
 }
 discard(){
  const p=this.pending;
  this.pending=null;
  if(p)this.retire(p);
 }
 armTimeout(t:WorldTransition<T>,ms:number,onTimeout:()=>void){
  const p=this.pending;if(!p||p.token!==t)return false;
  if(!Number.isFinite(ms)||ms<=0)throw new Error("Invalid world deadline");
  if(p.timer!==undefined)this.timers.clear(p.timer);
  const epoch=++p.timerEpoch;
  p.timer=this.timers.set(()=>{if(this.pending===p&&p.timerEpoch===epoch)onTimeout();},ms);
  return true;
 }
 /** Only a ready callback from the current token can publish. The caller
  * is responsible for the actual rendered-frame gate and storage write. */
 commit(key:number):T|null{
  const p=this.pending;if(!p||p.token.slot.key!==key)return null;
  this.pending=null;
  this.retire(p);
  this.current=p.token.slot;
  return this.current;
 }
 failureKind(key:number):"staged"|"active-with-stage"|"stale"{
  if(this.pending?.token.slot.key===key)return "staged";
  if(this.pending&&this.current.key===key)return "active-with-stage";
  return "stale";
 }
}
