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
