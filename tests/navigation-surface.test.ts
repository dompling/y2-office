import test from "node:test";
import assert from "node:assert/strict";
import {nextWalkSurface,stairBlockedOnFloor,stairHeight,stairCameraHeight,stairWalkingHeight,stairInterior,stairLane,stairBodyHeading,stairTravelHeading,stairTreadCenter} from "../client/src/engine/navigationSurface";
import type {MapStair} from "../client/src/maps/types";
const s:MapStair={x0:5.74,x1:7.64,centerX:6.69,zBottom:4.55,zTop:-3.06,treads:20,railClearance:.60};
const FH=3.8,free=(floor:number,x:number,z:number)=>x>-7.3&&x<7.3&&z>-6&&z<6&&!stairBlockedOnFloor(s,floor,x,z);
test("physical twenty treads follow the authored GLB, with safe lane clear of the left rail and outer wall",()=>{
  assert.equal(stairHeight(s,FH,s.zBottom),0);
  assert.equal(stairHeight(s,FH,s.zTop),FH);
  assert.equal(stairHeight(s,FH,s.zBottom-.02),.19);
  assert.equal(stairHeight(s,FH,(s.zBottom+s.zTop)/2),1.9);
  assert.ok(stairLane(s,6.69));assert.ok(!stairLane(s,5.78));assert.ok(!stairLane(s,7.55));
  assert.ok(stairBlockedOnFloor(s,1,5.50,1));assert.ok(stairBlockedOnFloor(s,0,6.69,1));
  assert.ok(!stairBlockedOnFloor(s,0,6.69,4.78));assert.ok(!stairBlockedOnFloor(s,1,6.69,-3.38));
});
test("actual centreline substeps walk from lower landing to upper and back without floor jumps",()=>{
  let p={x:s.centerX,y:0,z:s.zBottom+.42};let steps=0,maxDelta=0;
  for(const end of [s.zTop-.43,s.zBottom+.42]){
    const direction=Math.sign(end-p.z);
    while(Math.abs(end-p.z)>.001){
      const z=p.z+direction*Math.min(.055,Math.abs(end-p.z));
      const y=nextWalkSurface(s,FH,2,p,p.x,z,free);
      assert.notEqual(y,null,JSON.stringify({p,z}));
      maxDelta=Math.max(maxDelta,Math.abs(y!-p.y));
      if(stairInterior(s,z))assert.equal(y,stairHeight(s,FH,z));
      p={x:p.x,y:y!,z};steps++;
    }
    assert.ok(Math.abs(p.y-(direction<0?FH:0))<1e-6);
  }
  assert.ok(steps>300);assert.ok(maxDelta<=.190001);
});
test("side entry and mid-stair side exit reject rather than teleport to other floor",()=>{
  const mid={x:6.69,y:1.9,z:(s.zTop+s.zBottom)/2};
  assert.equal(nextWalkSurface(s,FH,2,mid,5.80,mid.z,free),null);
  assert.equal(nextWalkSurface(s,FH,2,{x:5.1,y:0,z:mid.z},6.69,mid.z,free),null);
  assert.equal(nextWalkSurface(s,FH,2,{x:6.69,y:0,z:5},6.69,mid.z,free),null);
  assert.equal(nextWalkSurface(s,FH,2,{x:6.69,y:3.8,z:-3.6},6.69,mid.z,free),null);
  assert.equal(nextWalkSurface(s,FH,2,mid,3.2,mid.z,free),null);
  assert.equal(nextWalkSurface(undefined,FH,1,{x:0,y:0,z:0},1,1,()=>true),0);
  assert.equal(nextWalkSurface(undefined,FH,1,{x:0,y:1.9,z:0},1,1,()=>true),null);
});

test("stopped stair actor faces the tread centre instead of straddling adjacent risers sideways",()=>{
  const z=stairTreadCenter(s,.8);assert.ok(Math.abs(stairHeight(s,FH,z)-1.9)<1e-6);
  assert.equal(stairHeight(s,FH,z-.125),stairHeight(s,FH,z+.125));
  assert.equal(stairBodyHeading(Math.PI/2),0);assert.equal(stairBodyHeading(Math.PI*.75),Math.PI);
  for(let i=0;i<20;i++){const a=s.zBottom-(i+.12)*(s.zBottom-s.zTop)/20,c=stairTreadCenter(s,a);assert.equal(stairHeight(s,FH,a),stairHeight(s,FH,c));}
});


test("stair presentation rises continuously without ever rendering below the physical support",()=>{
 const width=(s.zBottom-s.zTop)/s.treads!;
 const rise=FH/s.treads!;
 let prev=0,prevCamera=0;
 for(let j=0;j<=20400;j++){
  const z=s.zBottom+.20-j/2000;
  const visual=stairWalkingHeight(s,FH,z),physical=stairHeight(s,FH,z),camera=stairCameraHeight(s,FH,z);
  assert.ok(visual>=physical-1e-8&&visual<=physical+rise+1e-8);
  assert.ok(visual>=prev-1e-8&&visual-prev<.005);
  assert.ok(camera>=prevCamera-1e-8&&camera-prevCamera<.001);
  prev=visual;prevCamera=camera;
 }
 assert.equal(stairCameraHeight(s,FH,s.zTop),FH);
 assert.equal(stairWalkingHeight(s,FH,s.zBottom-.5*width),rise);
});

test("accepted stair reversal immediately chooses longitudinal direction without changing physical support",()=>{
  for(let i=0;i<20;i++){
    const z=stairTreadCenter(s,s.zBottom-(i+.5)*(s.zBottom-s.zTop)/20);
    const position={x:s.centerX,y:stairHeight(s,FH,z),z};
    assert.equal(stairTravelHeading(s,FH,position,-.03),Math.PI);
    assert.equal(stairTravelHeading(s,FH,position,.03),0);
    assert.equal(stairTravelHeading(s,FH,position,0),undefined);
    assert.equal(stairTravelHeading(s,FH,{...position,x:s.x0},.03),undefined);
    assert.equal(stairTravelHeading(s,FH,{...position,y:position.y+.45},.03),undefined);
  }
  assert.equal(stairTravelHeading(s,FH,{x:s.centerX,y:0,z:s.zBottom+.4},.03),undefined);
  assert.equal(stairTravelHeading(undefined,FH,{x:0,y:0,z:0},.03),undefined);
});
