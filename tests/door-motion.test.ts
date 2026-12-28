import test from "node:test";
import assert from "node:assert/strict";
import {DoorController,type DoorActor,type DoorSpec} from "../client/src/engine/doorMotion";
const spec:DoorSpec={id:"door",axis:"z",center:{x:0,z:0},halfWidth:1.1,floor:0};
const actor=(id:number,x:number,z:number,targetZ:number):DoorActor=>({id,x,z,floor:0,targetX:x,targetZ});
const tick=(c:DoorController,a:DoorActor[],time:number)=>{
 for(let t=0;t<Math.round(time*60);t++)c.step(1/60,a);
};
test("closed door blocks owner crossing at body clearance; single real approach opens then passage",()=>{
 const c=new DoorController([spec]);
 const a=actor(0,0,-.46,1);
 assert.equal(c.get("door").phase,"closed");
 assert.equal(c.blocksMove(a,0,-.42),true);
 c.step(1/60,[a]);
 assert.equal(c.get("door").phase,"opening");
 assert.deepEqual(c.get("door").gestureActors,[0]);
 tick(c,[a],.25);
 assert.ok(c.get("door").progress>0&&c.get("door").progress<1);
 assert.equal(c.blocksMove(a,0,.20),true);
 tick(c,[a],.8);
 assert.equal(c.get("door").phase,"held");
 assert.equal(c.get("door").passable,true);
 assert.equal(c.blocksMove(a,0,.20),false);
 assert.deepEqual(c.get("door").gestureActors,[]);
});
test("opposite sides NPC-owner simultaneous, deterministic opener and both cross without new actor collision",()=>{
 const c=new DoorController([spec]),a=actor(0,-.3,-.9,1.1),b=actor(5,.3,.9,-1.1);
 const initial=[{...a,z:-.62},{...b,z:.62}];
 c.step(1/60,[initial[1]!,initial[0]!]);assert.deepEqual(c.get("door").gestureActors,[0],"tie-break by id");
 let waiting=0;let passes=0;
 for(let i=0;i<240;i++){
  c.step(1/60,[a,b]);
  for(const p of [a,b]){
   const target=p.targetZ!,delta=Math.min(.028,Math.abs(target-p.z))*Math.sign(target-p.z);
   if(Math.abs(delta)<1e-8)continue;
   const next=p.z+delta;
   if(c.blocksMove(p,p.x,next)){waiting++;continue;}
   if(p.z*next<0){assert.equal(c.get("door").passable,true);passes++;}
   p.z=next;
  }
 }
 assert.ok(waiting>0);assert.equal(passes,2);assert.ok(a.z>1&&b.z< -1);
 assert.equal(c.get("door").phase,"closed");
});
test("occupancy retains full-open leaf; exit timer then closes, approaching during closure reverses without snap",()=>{
 const c=new DoorController([spec]),a=actor(1,0,-.55,.50);
 tick(c,[a],.9);assert.equal(c.get("door").progress,1);
 const occupant={id:3,x:.2,z:0,floor:0};
 tick(c,[occupant],3);assert.equal(c.get("door").phase,"held");
 tick(c,[],.75);assert.equal(c.get("door").phase,"open");
 tick(c,[],.75);assert.equal(c.get("door").phase,"closing");
 const partly=c.get("door").progress;assert.ok(partly>0&&partly<1);
 c.step(1/60,[a]);const reverse=c.get("door");
 assert.equal(reverse.phase,"opening");assert.ok(reverse.progress>partly&&reverse.progress<1);
 assert.equal(c.blocksMove(a,0,.25),true);
 tick(c,[a],1);assert.equal(c.get("door").passable,true);
 tick(c,[],3);assert.equal(c.get("door").progress,0);assert.equal(c.get("door").phase,"closed");
});
test("floor, tangent, axis and independent gates: another floor or adjacent wall does not open",()=>{
 const c=new DoorController([spec,{...spec,id:"side",center:{x:9,z:7},axis:"x",floor:1}]);
 const upper={...actor(1,0,-.5,1),floor:1},side=actor(2,2,-.50,.5);
 tick(c,[upper,side],1);assert.equal(c.get("door").phase,"closed");assert.equal(c.get("side").phase,"closed");
 assert.equal(c.blocksMove(upper,0,.5),false);
 assert.equal(c.blocksMove(side,2,.5),false);
 const v={id:8,x:8.5,z:7,floor:1,targetX:9.8,targetZ:7};
 assert.equal(c.blocksMove(v,9.1,7),true);
 tick(c,[v],.9);assert.equal(c.get("side").passable,true);assert.equal(c.get("door").passable,false);
});
test("manual short candidate steps can request without route target; inside saved position can leave safely",()=>{
 const c=new DoorController([spec]),a={id:2,x:0,z:-.45,floor:0};
 assert.equal(c.blocksMove(a,0,-.40),true);
 c.step(1/60,[a]);assert.deepEqual(c.get("door").gestureActors,[2]);
 tick(c,[a],1);assert.equal(c.blocksMove(a,0,.1),false);
 const fresh=new DoorController([spec]),restored={id:0,x:0,z:0,floor:0};
 assert.equal(fresh.blocksMove(restored,0,.1),false,"already on plane: allow safe departure");
 fresh.step(1/60,[restored]);assert.equal(fresh.get("door").phase,"opening");
 tick(fresh,[restored],1);assert.equal(fresh.get("door").phase,"held");
});
test("outward hinged sweep: office side can approach .44m, swing side stops beyond leaf + body",()=>{
 const s={...spec,swingSide:1 as const,sweepDepth:1.15,approachDistance:1.70};
 const c=new DoorController([s]);
 // A standing office-side actor near the doorway is not an interaction.
 const idle={id:1,x:0,z:-.6,floor:0};
 tick(c,[idle],1);assert.equal(c.get("door").phase,"closed");
 const a=actor(1,0,-.50,2);
 assert.equal(c.blocksMove(a,0,-.46),false,"office side not forced to remote-side guard");
 assert.equal(c.blocksMove(a,0,-.42),true);
 const b=actor(2,0,1.44,-2);
 assert.equal(c.blocksMove(b,0,1.43),false);
 assert.equal(c.blocksMove(b,0,1.39),true,"leaf length + body safety");
 // Tangential arrival while closed also cannot enter the reserved arc.
 assert.equal(c.blocksMove({id:3,x:1.5,z:.70,floor:0},1.30,.70),true);
 c.step(1/60,[a,b]);assert.equal(c.get("door").phase,"opening");
 assert.deepEqual(c.get("door").gestureActors,[1]);
 tick(c,[a,b],.9);assert.equal(c.get("door").passable,true);
 tick(c,[actor(9,.8,.8,2)],3);assert.equal(c.get("door").phase,"held","actor in open leaf arc prevents any closure");
});
test("restored initial overlap uses safe open pose; later partial swing freezes and retries after retreat",()=>{
 const s={...spec,swingSide:1 as const,sweepDepth:1.15,approachDistance:1.70};
 const restored=actor(8,.2,.6,2),fresh=new DoorController([s]);
 fresh.step(1/60,[restored]);assert.equal(fresh.get("door").progress,1);
 assert.equal(fresh.get("door").phase,"held");
 const c=new DoorController([s]),a=actor(0,0,-.5,2);
 tick(c,[],.1);tick(c,[a],1);assert.equal(c.get("door").passable,true);
 tick(c,[],1.45);assert.equal(c.get("door").phase,"closing");
 const angle=c.get("door").progress;
 // Simulates an unexpected occupant (restore/new role/teleport) entering
 // a partial closing arc despite its normal candidate movement barrier.
 tick(c,[restored],.5);assert.equal(c.get("door").progress,angle);
 assert.equal(c.get("door").passable,false);
 assert.equal(c.blocksMove(restored,.2,1.5),false,"permit outward retreat");
 c.step(1/60,[]);assert.equal(c.get("door").phase,"opening");
 assert.ok(c.get("door").progress>angle&&c.get("door").progress<1);
 tick(c,[],1);assert.equal(c.get("door").passable,true);
});
test("mirrored swing direction and normal axis respect outward guard",()=>{
 const c=new DoorController([{...spec,axis:"x",swingSide:-1,sweepDepth:1.1,approachDistance:1.65}]);
 const inside={id:2,x: .46,z:0,floor:0},outside={id:1,x:-1.40,z:0,floor:0};
 c.step(1/60,[inside,outside]);assert.equal(c.get("door").phase,"closed");
 assert.equal(c.blocksMove(inside,.42,0),true);
 assert.equal(c.blocksMove(outside,-1.32,0),true);
});
test("manual actors do not trigger early gestures on longer unswept approach",()=>{
 const c=new DoorController([{...spec,swingSide:1,sweepDepth:1.15,approachDistance:1.70}]);
 const a={id:7,x:0,z:-1.55,floor:0};
 c.step(1/60,[a]);
 assert.equal(c.blocksMove(a,0,-1.50),false);a.z=-1.50;
 c.step(1/60,[a]);assert.equal(c.get("door").phase,"closed");
 a.z=-.46;assert.equal(c.blocksMove(a,0,-.42),true);
 c.step(1/60,[a]);assert.equal(c.get("door").phase,"opening");assert.deepEqual(c.get("door").gestureActors,[7]);
});
test("caller locomotion body radius cannot shrink the configured physical leaf-sweep guard",()=>{
 const c=new DoorController([{...spec,swingSide:1,sweepDepth:1.10,approachDistance:1.65,bodyRadius:.24}]);
 const a={id:0,x:0,z:1.39,floor:0};c.step(1/60,[a]);
 assert.equal(c.blocksMove(a,0,1.35,.20),true);
 c.step(1/60,[a]);assert.equal(c.get("door").phase,"opening");
});
