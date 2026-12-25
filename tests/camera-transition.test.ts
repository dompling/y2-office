import test from "node:test";
import assert from "node:assert/strict";
import {cameraPosition,type ManualCameraPose} from "../client/src/engine/cameraInput";
import {cameraTransitionKind,cameraBlendSeconds,blendCameraPose,shortestCameraAngle,cameraFadeStep,cameraTransitionDt,restoredPersonalDistance} from "../client/src/engine/cameraTransition";
const start:ManualCameraPose={target:[0,.9,0],yaw:Math.PI-.03,elevation:.16,distance:2.6,zoomDistance:5.2};
const close={...start,target:[1,.9,0] as const,yaw:-Math.PI+.03};
test("short same-floor switching blends the real pose via the shortest angle, keeps requested zoom and has exact endpoints",()=>{
  assert.equal(cameraTransitionKind(start,close,"boss","boss",3.8,false),"blend");
  assert.equal(blendCameraPose(start,close,0),start);
  assert.equal(blendCameraPose(start,close,1),close);
  const middle=blendCameraPose(start,close,.5);
  assert.ok(Math.abs(shortestCameraAngle(middle.yaw,Math.PI))<1e-8);
  assert.equal(middle.target[0],.5);assert.equal(middle.zoomDistance,5.2);assert.equal(middle.distance,2.6);
  const duration=cameraBlendSeconds(start,close);
  assert.ok(duration>=.18&&duration<=.35);
  for(const fps of [30,60,120]){
    let t=0,last=start;
    for(let i=0;i<60&&t<1;i++){t=Math.min(1,t+1/(fps*duration));const p=blendCameraPose(start,close,t);
      assert.ok(p.target[0]>=last.target[0]&&p.target[0]<=1);
      assert.ok(Math.abs(shortestCameraAngle(last.yaw,p.yaw))<=.06+1e-9);
      last=p;
    }
    assert.deepEqual(last,close);
  }
});
test("no fly-through for cross-floor, God, large displacement or yaw; reduced motion cuts safely",()=>{
  for(const target of [{...close,target:[1,4.7,0] as const},{...close,target:[9,.9,0] as const},{...close,yaw:0}])
    assert.equal(cameraTransitionKind(start,target,"boss","boss",3.8,false),"fade");
  assert.equal(cameraTransitionKind(start,close,"boss","god",3.8,false),"fade");
  assert.equal(cameraTransitionKind(start,close,"boss","boss",3.8,true),"none");
  assert.equal(cameraTransitionKind(start,start,"boss","boss",3.8,false),"none");
  assert.ok(cameraPosition(start).every(Number.isFinite));
});
test("interrupted blends rebase from the rendered pose instead of a stale destination",()=>{
  const actual=blendCameraPose(start,close,.37);
  const newer={...start,target:[-.2,.9,0] as const};
  assert.equal(blendCameraPose(actual,newer,0),actual);
  assert.equal(blendCameraPose(actual,newer,1),newer);
  assert.notDeepEqual(actual,close);
});
test("fade-out always reaches full cover before revealing even at throttled frame rates",()=>{
  const a=cameraFadeStep("out",0,.02);assert.ok(a.opacity>0&&a.opacity<1&&!a.complete);
  const b=cameraFadeStep("out",a.elapsed,.2);assert.equal(b.opacity,1);assert.equal(b.complete,true);
  const c=cameraFadeStep("in",0,.02);assert.ok(c.opacity<1&&c.opacity>0);
  const d=cameraFadeStep("in",c.elapsed,.2);assert.equal(d.opacity,0);assert.equal(d.complete,true);
  assert.equal(cameraFadeStep("out",0,NaN).opacity,0);
});

test("slow rendered frames cannot skip the entire short blend",()=>{
  assert.equal(cameraTransitionDt(.2),.075);
  assert.equal(cameraTransitionDt(1/30),1/30);
  assert.equal(cameraTransitionDt(-1),0);
  assert.equal(cameraTransitionDt(NaN),0);
  assert.ok(cameraTransitionDt(.2)/cameraBlendSeconds(start,close)<.5);
});

test("God exit restores collision-shortened actual distance without consuming the requested zoom",()=>{
  const previouslySafe={...start,distance:1.3259475850145988,zoomDistance:1.45};
  assert.equal(restoredPersonalDistance(previouslySafe,1.45,true),previouslySafe.distance);
  assert.equal(restoredPersonalDistance(previouslySafe,1.45,false),1.45);
  assert.equal(restoredPersonalDistance(previouslySafe,1.1,true),1.1);
  assert.equal(previouslySafe.zoomDistance,1.45);
});
