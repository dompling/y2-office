import {test} from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import perf from "./workshop-perf.cjs";

test("performance defaults and bounded overrides", () => {
  const c = perf.settings({});
  assert.deepEqual([c.headed,c.rounds,c.warmup,c.samples,c.cycles],[false,3,20,120,3]);
  assert.equal(perf.settings({Y2_HEADED:"1"}).headed,true);
  for (const [key,value] of Object.entries({Y2_HEADED:"yes",Y2_PERF_CYCLES:"-1",
    Y2_PERF_ROUNDS:"1.5",Y2_PERF_SAMPLES:"NaN",Y2_PERF_WARMUP:"0",Y2_PERF_TIMEOUT_MS:"Infinity"}))
    assert.throws(() => perf.settings({[key]:value}),new RegExp(key));
});

test("nearest ranks preserve input and long tails", () => {
  const v = Array.from({length:120},(_,i) => 120-i);
  assert.deepEqual(perf.stats(v),{n:120,p50:60,p95:114,p99:119,max:120});
  assert.equal(v[0],120);
  for (const bad of [[],[NaN],[-1]]) assert.throws(() => perf.stats(bad));
});

test("blank and render streams warm up independently and stop after exactly N gaps", async () => {
  for (const game of [false,true]) {
    let now = 0, next;
    const window = {__resources:{foregroundLost:false}};
    const result = vm.runInNewContext('('+perf.collect+')({warmup:2,samples:3,game})',{
      game, window, document:{hidden:false,hasFocus:()=>true}, performance:{now:()=>now},
      requestAnimationFrame(fn){next=fn;return 1;}, cancelAnimationFrame(){next=null;}
    });
    for (now=1;now<=10;now++) {
      next?.();
      if (now%2===0) window.__renderSample?.(now,{calls:now===2?500:now});
    }
    const raw = await result;
    assert.deepEqual([...raw.raf],[1,1,1]);
    if (game) {
      assert.deepEqual([...raw.render],[2,2,2]);
      assert.equal(raw.peak.calls,10);
    } else assert.equal(raw.render,undefined);
    assert.equal(next,null);
    assert.equal(window.__renderSample,undefined);
  }
});

test("renderer instrumentation fails on drift and records disposal without retaining renderer", () => {
  const ctor = "new T.WebGLRenderer({canvas,antialias:true})";
  assert.match(perf.instrument(ctor,"life"),/__trackRenderer/);
  for (const source of ["",ctor+ctor]) assert.throws(() => perf.instrument(source,"life"));
  const window = {addEventListener(){}};
  vm.runInNewContext('('+perf.installProbe+')()',{
    window, performance:{now:()=>1}, document:{hidden:false,hasFocus:()=>true,addEventListener(){}}
  });
  const renderer = {domElement:{addEventListener(){}},info:{render:{calls:4,triangles:7},memory:{geometries:1,textures:2}},
    render(){return 3;}, dispose(){this.info.memory.textures=0;}};
  assert.equal(window.__trackRenderer(renderer,"decor"),renderer);
  assert.equal(renderer.render(),3);
  renderer.dispose();
  const row = window.__resources.renderers[0];
  assert.equal(row.peak.triangles,7);
  assert.equal(row.beforeDispose.textures,2);
  assert.equal(row.afterDispose.textures,0);
  assert.equal(row.disposed,true);
});

test("slow blank, transient focus loss and timeout cannot silently pass", async () => {
  const phase = {visible:true,focused:true,resources:{},rafMs:{p95:215}};
  const pair = {blank:phase,game:{...phase,foregroundLost:true}};
  assert.deepEqual(perf.warnings(pair,perf.settings({})),["slow-blank","game-background"]);
  await assert.rejects(perf.deadline(new Promise(()=>{}),5,"frame"),/frame timed out/);
  assert.equal(perf.summary([{view:"desktop",complete:false}])[0].rounds,0);
});
