import test from "node:test";
import assert from "node:assert/strict";
import {qualityProfile} from "../client/src/plugins/quality";
test("normal mobile software and GPU profiles stay at least CSS-sharp",()=>{
 for(const software of [true,false]) {
   const q=qualityProfile(390,844,2,software,1.4);
   assert.ok(q.ratio>=1&&q.minRatio===1);
   assert.ok(q.ratio<= (software?1.12:1.75));
   assert.ok(q.ratio*q.ratio*390*844<=(software?450000:1500000));
 }
});
test("large or low DPR displays never exceed capped pixel workload",()=>{
 const q=qualityProfile(2000,2000,3,true,1.4);
 assert.ok(q.minRatio<=q.ratio);assert.ok(q.ratio*q.ratio*2000*2000<=700001);
 const phone=qualityProfile(390,844,.8,false,1.4);assert.equal(phone.ratio,.8);assert.equal(phone.minRatio,.8);
 const desktop=qualityProfile(1366,768,3,false,1.4);assert.ok(desktop.ratio<=1.4);
 assert.equal(qualityProfile(390,844,2,false,1.4).targetMs,33.33);
});

test("explicit mobile tiers use exact 1.5x and 2x drawing buffer when supported",()=>{
 const balanced=qualityProfile(390,844,2,true,1.4,"balanced");
 const hd=qualityProfile(390,844,2,true,1.4,"hd");
 assert.equal(balanced.ratio,1.5);assert.equal(hd.ratio,2);
 assert.equal(hd.minRatio,2);assert.ok(hd.ratio*hd.ratio*390*844<=1500000);
 assert.equal(qualityProfile(390,844,1.5,false,1.4,"hd").ratio,1.5);
 assert.ok(qualityProfile(390,844,3,false,1.4,"hd",1000).ratio*844<=1000.001);
});
test("manual quality guard ignores isolated spikes but counts sustained severe frames",async()=>{
 const {slowManualFrames,textureAnisotropy}=await import("../client/src/plugins/quality");
 let n=0;for(let i=0;i<6;i++)n=slowManualFrames(n,900);assert.equal(n,6);
 assert.equal(slowManualFrames(n,250),0);assert.equal(textureAnisotropy("hd",true,true,4),4);
});

test("AA reads observed default-framebuffer state, not requests or bound render targets",async()=>{
 const {readNativeAA,hasNativeMsaa}=await import("../client/src/plugins/quality");
 const gl=(antialias:boolean|null,samples:unknown,binding:unknown=null)=>{
   const FRAMEBUFFER_BINDING=0x8ca6,SAMPLES=0x80a9;
   return {FRAMEBUFFER_BINDING,SAMPLES,getContextAttributes:()=>antialias===null?null:{antialias},getParameter:(p:number)=>p===FRAMEBUFFER_BINDING?binding:samples} as unknown as Parameters<typeof readNativeAA>[0];
 };
 const native=readNativeAA(gl(true,4));assert.deepEqual(native,{antialias:true,samples:4});assert.ok(hasNativeMsaa(native));
 const no=readNativeAA(gl(false,0));assert.deepEqual(no,{antialias:false,samples:0});assert.equal(hasNativeMsaa(no),false);
 const bound=readNativeAA(gl(true,8,{}));assert.deepEqual(bound,{antialias:true,samples:null});assert.equal(hasNativeMsaa(bound),false);
 assert.deepEqual(readNativeAA(gl(null,NaN)),{antialias:null,samples:null});
 assert.equal(hasNativeMsaa(readNativeAA(gl(true,1))),false);
});

test("HD supersampling is bounded; native mobile and adaptive Auto retain their original budgets",()=>{
 const native={antialias:true,samples:4},fallback={antialias:false,samples:0};
 const profile=(w:number,h:number,dpr:number,aa:typeof native,mode:"auto"|"balanced"|"hd",max=8192)=>qualityProfile(w,h,dpr,true,1.4,mode,max,aa);
 for(const aa of [native,fallback]){
   assert.equal(profile(1366,768,1,aa,"hd").ratio,1.25);
   assert.equal(profile(1366,768,1,aa,"balanced").ratio,1);
   assert.deepEqual(profile(390,844,2,aa,"auto"),qualityProfile(390,844,2,true,1.4));
   assert.deepEqual(profile(1366,768,1,aa,"auto"),qualityProfile(1366,768,1,true,1.4));
 }
 assert.equal(profile(390,844,2,native,"balanced").ratio,1.5);
 assert.equal(profile(390,844,2,native,"hd").ratio,2);
 assert.equal(profile(390,844,2,fallback,"balanced").ratio,1.5);
 const extra=profile(390,844,2,fallback,"hd").ratio;
 assert.ok(extra>2&&extra<=2.15&&extra*extra*390*844<=1_500_000.001);
 const limited=profile(390,844,2,fallback,"hd",1024);
 assert.ok(limited.ratio*844<=1024.001);
 assert.ok(profile(3000,2100,1,native,"hd").ratio**2*3000*2100<=2_600_000.001);
 assert.equal(profile(1366,768,1.5,native,"hd").ratio,1.5);
});

test("AA coverage is limited to real masked, depth-writing materials with native MSAA",async()=>{
 const {alphaCoverageAllowed}=await import("../client/src/plugins/quality");
 const native={antialias:true,samples:4},opaqueMask={transparent:false,alphaTest:.5,depthWrite:true};
 assert.ok(alphaCoverageAllowed(native,opaqueMask));
 assert.equal(alphaCoverageAllowed(native,{...opaqueMask,transparent:true}),false);
 assert.equal(alphaCoverageAllowed(native,{...opaqueMask,depthWrite:false}),false);
 assert.equal(alphaCoverageAllowed(native,{...opaqueMask,alphaTest:0}),false);
 assert.equal(alphaCoverageAllowed({antialias:false,samples:0},opaqueMask),false);
 assert.equal(alphaCoverageAllowed({antialias:null,samples:null},opaqueMask),false);
});

test("AA telemetry labels actual backing pixels per physical display pixel",async()=>{
 const {aaDisplaySampling}=await import("../client/src/plugins/quality");
 const native={antialias:true,samples:4},fallback={antialias:false,samples:0};
 const desktop=aaDisplaySampling(native,1707,960,1366,768,1);
 assert.equal(desktop.mode,"native-msaa+supersample");assert.ok(desktop.factor>1.24&&desktop.factor<=1.25);
 assert.equal(aaDisplaySampling(native,780,1688,390,844,2).mode,"native-msaa");
 const mobileFallback=aaDisplaySampling(fallback,832,1801,390,844,2);
 assert.equal(mobileFallback.mode,"supersample");assert.ok(mobileFallback.factor>1.06);
 assert.equal(aaDisplaySampling(fallback,390,844,390,844,2).mode,"no-msaa");
 assert.equal(aaDisplaySampling({antialias:null,samples:null},780,1688,390,844,2).mode,"unknown");
});

test("PC HD keeps shadows enabled while mobile and software renderers stay off",()=>{
 for(const mode of ["auto","balanced","hd"] as const){
   assert.equal(qualityProfile(1366,768,1,false,1.4,mode).shadows,true,`desktop ${mode} should enable shadows`);
   assert.equal(qualityProfile(390,844,2,false,1.4,mode).shadows,false,`phone ${mode} should keep shadows off`);
   assert.equal(qualityProfile(1366,768,1,true,1.4,mode).shadows,false,`software ${mode} should keep shadows off`);
 }
});
