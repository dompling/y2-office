import test from "node:test";
import assert from "node:assert/strict";
import {furthestDirectionalGround,projectedGroundIntent,stairClickTarget} from "../client/src/engine/directionalNavigation";
import {nextWalkSurface,stairBlockedOnFloor,stairHeight,stairInterior,stairTreadCenter} from "../client/src/engine/navigationSurface";
import type {MapStair} from "../client/src/maps/types";
const stair:MapStair={x0:5.74,x1:7.64,centerX:6.69,zBottom:4.55,zTop:-3.06,treads:20,railClearance:.60};
const floorH=3.8,up={x:0,y:1,z:0},front={x:0,y:0,z:1};
test("click beyond boundary stops at last legal point, not the wall's far side",()=>{
  const start={x:0,y:0,z:0};
  let calls=0;
  const p=furthestDirectionalGround(start,{x:10,z:0},20,(_from,x)=>{calls++;return x<2||x>2.4?0:null;});
  assert.ok(p&&p.x<2&&p.x>=1.94);assert.ok(calls<50);
  assert.equal(furthestDirectionalGround(start,{x:10,z:0},20,()=>null),null);
  assert.equal(furthestDirectionalGround(start,{x:.03,z:0},20,()=>0),null);
});
test("sky/empty projections use a bounded forward direction or forward floor intersection",()=>{
  const start={x:0,y:0,z:0},cam={x:0,y:2,z:-3};
  assert.deepEqual(projectedGroundIntent(cam,{x:0,y:.10,z:1},start,12),{x:0,z:12});
  assert.deepEqual(projectedGroundIntent(cam,{x:0,y:-.2,z:1},start,12),{x:0,z:7});
  assert.deepEqual(projectedGroundIntent(cam,{x:0,y:-.01,z:1},start,12),{x:0,z:12});
  assert.equal(projectedGroundIntent(cam,{x:0,y:-1,z:0},start,12),null);
});
test("physical tread points and visible risers select precise centre and height, not rails or underside",()=>{
  for(let index=0;index<20;index++){
    const z=stair.zBottom-(index+.5)*(stair.zBottom-stair.zTop)/20;
    const y=stairHeight(stair,floorH,z);
    const p=stairClickTarget(stair,floorH,{x:5.82,y,z},up,true);
    assert.ok(p);assert.equal(p.x,stair.centerX);assert.equal(p.y,y);assert.equal(p.z,stairTreadCenter(stair,z));
    assert.equal(stairClickTarget(stair,floorH,{x:5.82,y,z},up,false),null);
    assert.equal(stairClickTarget(stair,floorH,{x:6.69,y,z}, {x:0,y:-1,z:0},true),null);
  }
  // Clicking the front of the sixth tread, rather than its top.
  const z=stair.zBottom-5*(stair.zBottom-stair.zTop)/20;
  const p=stairClickTarget(stair,floorH,{x:6.5,y:1.06,z},front,true);
  assert.ok(p);assert.ok(Math.abs(p.y-1.14)<1e-6);
  assert.equal(stairClickTarget(stair,floorH,{x:6.5,y:1.06,z},front,false),null);
  assert.equal(stairClickTarget(stair,floorH,{x:6.5,y:2.2,z},front,true),null);
});
test("fallback cannot side-enter stairs, cross a forbidden level or skip over obstacles",()=>{
  const free=(floor:number,x:number,z:number)=>x>-7.3&&x<7.3&&z>-6&&z<6&&!stairBlockedOnFloor(stair,floor,x,z);
  const next=(from:{x:number;y:number;z:number},x:number,z:number)=>nextWalkSurface(stair,floorH,2,from,x,z,free);
  let p=furthestDirectionalGround({x:4,y:0,z:1},{x:8,z:1},20,next);
  assert.ok(p&&p.x<stair.x0-.52&&p.y===0);
  p=furthestDirectionalGround({x:6.69,y:0,z:5.4},{x:6.69,z:1},20,(from,x,z)=>{
    const y=next(from,x,z);return y!==null&&Math.abs(y)<.035?y:null;
  });
  assert.ok(p&&p.y===0&&p.z>=stair.zBottom-1e-6);
  p=furthestDirectionalGround({x:6.69,y:1.9,z:stairTreadCenter(stair,.8)},{x:6.69,z:-4},20,next);
  assert.ok(p&&p.y===floorH&&!stairInterior(stair,p.z));
});
