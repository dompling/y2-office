import {test} from "node:test";
import assert from "node:assert/strict";
import {CardroomMusic,makeCardroomLoop,CARDROOM_MUSIC_GAIN,CARDROOM_LOOP_RATE} from "../client/src/world/runtime/cardroomMusic";
const flush=()=>Promise.resolve().then(()=>Promise.resolve());
function fixture(){
 let starts=0,stops=0,closes=0,created=0;const contexts:any[]=[];
 const factory=()=>{created++;const ctx:any={state:"suspended",currentTime:0,destination:{},resume:async()=>{ctx.state="running"},close:async()=>{ctx.state="closed";closes++},createBuffer:()=>({copyToChannel(){}}),createBufferSource:()=>({loop:false,connect(){},disconnect(){},start(){starts++},stop(){stops++}}),createGain:()=>({gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}})};contexts.push(ctx);return ctx as AudioContext;};
 return {factory,contexts,counts:()=>({starts,stops,closes,created})};
}
test("original loop is deterministic, quiet, nonempty and seamless",()=>{
 const a=makeCardroomLoop(),b=makeCardroomLoop();assert.deepEqual(a,b);assert.ok(a.length/CARDROOM_LOOP_RATE>=10&&a.length/CARDROOM_LOOP_RATE<=20);assert.equal(a[0],0);assert.equal(a.at(-1),0);
 let peak=0,energy=0;for(const x of a){assert.ok(Number.isFinite(x));peak=Math.max(peak,Math.abs(x));energy+=x*x;}
 assert.ok(peak>.1&&peak<=.7);assert.ok(Math.sqrt(energy/a.length)>.035);assert.ok(CARDROOM_MUSIC_GAIN>0&&CARDROOM_MUSIC_GAIN<=.4);
});
test("native gesture primes but only confirmed playing starts; same round does not duplicate",async()=>{
 const f=fixture(),m=new CardroomMusic(f.factory);m.unlock();await flush();assert.equal(f.counts().starts,0);m.setRound("a");m.setRound("a");assert.equal(f.counts().starts,1);assert.equal(m.state,"playing");m.setHidden(true);assert.equal(f.counts().stops,1);m.setHidden(false);assert.equal(f.counts().starts,2);m.setRound(null);assert.equal(f.counts().stops,2);assert.equal(f.counts().closes,1);assert.equal(m.state,"idle");
});
test("muting stops and closes; explicit re-enable needs a gesture; failed start releases",async()=>{
 const f=fixture(),m=new CardroomMusic(f.factory);m.setRound("a");assert.equal(m.state,"blocked");assert.equal(f.counts().created,0);m.unlock();await flush();m.setEnabled(false);assert.equal(m.state,"muted");assert.equal(f.counts().stops,1);m.setEnabled(true);assert.equal(f.counts().created,1);m.unlock();await flush();assert.equal(f.counts().starts,2);m.dispose();assert.equal(f.counts().stops,2);m.unlock();await flush();m.releasePrime();assert.equal(f.counts().closes,3);
});
test("late resume after leaving cannot resurrect sound; denied native context remains blocked",async()=>{
 const f=fixture();let complete!:()=>void;const m=new CardroomMusic(()=>{const c=f.factory();c.resume=()=>new Promise<void>(r=>{complete=r});return c;});m.setRound("a");m.unlock();m.setRound(null);complete();await flush();assert.equal(f.counts().starts,0);const denied=new CardroomMusic(()=>{throw Error("denied")});denied.setRound("x");denied.unlock();assert.equal(denied.state,"blocked");
});
