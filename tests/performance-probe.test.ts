import test from "node:test";
import assert from "node:assert/strict";
import { PerformanceProbe, gamePerfEnabled } from "../client/src/engine/performanceProbe";
const extra={worldActive:true,stagedWorld:false,activeWorldHeld:false,calls:42,triangles:1000,geometries:12,textures:5,bufferWidth:780,bufferHeight:1688,cacheBytes:2000,cacheLeases:3,pinnedBytes:1000};
test("performance profiling is opt-in and samples bounded CPU windows without fake GPU metrics",()=>{
  assert.equal(gamePerfEnabled("?y2Perf=1"),true);
  assert.equal(gamePerfEnabled("?y2Perf=0"),false);
  const disabled=new PerformanceProbe(false,100);
  assert.equal(disabled.sampleFrame(16),false);
  disabled.mark("asset",200);
  assert.equal(disabled.snapshot(extra),undefined);
  const p=new PerformanceProbe(true,100);
  p.mark("asset",110);p.mark("asset",135);
  p.asset("cacheHit",true);
  let sampled=0;
  for(let i=0;i<1100;i++)if(p.sampleFrame(16+i%2)){
    sampled++;
    p.record({simulation:2,cameraQuality:1,submit:5,overlays:.5,cpuTotal:8.5});
  }
  assert.equal(sampled,Math.floor(1100/8));
  const r=p.snapshot(extra)!;
  assert.deepEqual(r.milestones,{asset:10});
  assert.deepEqual(r.assets,{cacheHit:true});
  assert.deepEqual(r.frameIntervalMs,{count:120,p50:16,p95:17,max:17});
  assert.deepEqual(r.cpuMs.submit,{count:120,p50:5,p95:5,max:5});
  assert.equal(r.calls,42);assert.match(r.clock,/not GPU timer or VRAM bytes/);
});
