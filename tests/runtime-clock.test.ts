import test from "node:test";
import assert from "node:assert/strict";
import {RuntimeClock,SIMULATION_STEP_SECONDS,MAX_SIMULATION_STEPS} from "../client/src/engine/runtimeClock";
const almost=(a:number,b:number,description?:string)=>assert.ok(Math.abs(a-b)<1e-8,description??a+" != "+b);
const uniform=(fps:number,seconds:number)=>Array.from({length:fps*seconds},()=>1000/fps);
const uneven=Array.from({length:25},()=>[9,17,42,12]).flat(); // 2 seconds
function replay(schedule:number[],wall:number){
 const clock=new RuntimeClock();let x=0,blocked=0;
 for(const ms of schedule){const tick=clock.advance(ms);for(let s=0;s<tick.steps;s++){const next=x+2.05*clock.stepSeconds;if(next<=wall)x=next;else blocked++;}}
 return {x,blocked,clock:clock.snapshot()};
}
test("fixed navigation motion replay is invariant at 30/60Hz and irregular frame cadence",()=>{
 const schedules=[uniform(30,2),uniform(60,2),uneven];
 const open=schedules.map(s=>replay(s,Infinity));
 const blocked=schedules.map(s=>replay(s,1.04));
 for(const r of open){almost(r.x,4.10);assert.equal(r.clock.steps,60);almost(r.clock.droppedSeconds,0);}
 for(const r of blocked){almost(r.x,blocked[0]!.x);assert.equal(r.blocked,blocked[0]!.blocked);assert.ok(r.x<=1.04&&r.blocked>0);}
 console.log("CLOCK REPLAY",JSON.stringify({open:open.map(r=>r.x),blocked:blocked.map(r=>r.x),ticks:open.map(r=>r.clock.steps)}));
});
test("slow frames are bounded, fractional remainder preserved, no full-step debt",()=>{
 const c=new RuntimeClock();const a=c.advance(1500);
 assert.equal(a.steps,MAX_SIMULATION_STEPS);almost(a.seconds,.2);almost(a.droppedSeconds,1.3);
 const next=c.advance(1000/60);assert.equal(next.steps,0);
 const next2=c.advance(1000/60);assert.equal(next2.steps,1);
 assert.equal(c.snapshot().maxObservedSteps,6);almost(c.snapshot().simulatedSeconds,7/30);almost(c.snapshot().droppedSeconds,1.3);
});
test("visibility reset discards fractional time, not a background catch-up",()=>{
 const c=new RuntimeClock();assert.equal(c.advance(25).steps,0);c.reset();
 assert.equal(c.advance(20).steps,0);assert.equal(c.advance(15).steps,1);assert.equal(c.snapshot().resets,1);
 almost(c.snapshot().simulatedSeconds,SIMULATION_STEP_SECONDS);
 assert.equal(c.advance(-12).steps,0);assert.equal(c.advance(NaN).steps,0);assert.equal(c.advance(Infinity).steps,0);
 assert.throws(()=>new RuntimeClock(0));assert.throws(()=>new RuntimeClock(.03,0));
});
