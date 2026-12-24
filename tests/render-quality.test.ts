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
