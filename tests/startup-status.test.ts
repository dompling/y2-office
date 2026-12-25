import {expect,test} from "bun:test";
import {deferCoveredStartupDraw, describeAsset, StartupPackageLedger} from "../client/src/startupStatus";
import {compiledContentDiskIdentity} from "../client/src/plugins/assetRuntime";

test("unknown or content-encoded stream length is not a false percentage",()=>{
 const a=describeAsset({id:"map",phase:"fetching",transfer:{kind:"http",loaded:3072,total:null,elapsedMs:1200}});
 expect(a.bytes).toBeUndefined();
 expect(a.detail).toContain("总量未知");
 expect(a.detail).not.toContain("预计");
});
test("actual comparable response stream reports bytes, rate and estimate; decoding is separate",()=>{
 const transfer={kind:"http" as const,loaded:1024,total:2048,elapsedMs:1000};
 expect(describeAsset({id:"map",phase:"fetching",transfer}).bytes).toEqual({loaded:1024,total:2048});
 expect(describeAsset({id:"map",phase:"fetching",transfer}).detail).toContain("预计 1 秒");
 expect(describeAsset({id:"map",phase:"decoding",transfer}).bytes).toBeUndefined();
 expect(describeAsset({id:"map",phase:"ready",cacheHit:true}).detail).toContain("已校验缓存");
});
test("native lazy module is indeterminate, including a request with an old byte count",()=>{
 const a=describeAsset({id:"map",phase:"fetching",transfer:{kind:"module",loaded:0,total:null,elapsedMs:4000}});
 expect(a.bytes).toBeUndefined();expect(a.detail).toContain("传输大小未知");
});
test("verified compiled bytes can reuse an unsigned same-page scope across emitted build paths only",()=>{
 const ctx={pageHref:"https://example.test/space/office?session=x",effectiveOrigin:"https://example.test",secureContext:true};
 const args=["role","jpeg","role-a.jpg","a".repeat(64)] as const;
 const key=(u:string,c=ctx)=>compiledContentDiskIdentity(c,[u],...args);
 const a=key("https://example.test/build1/assets/role-old.jpg");expect(a).toBeDefined();
 expect(key("https://example.test/build2/assets/role-new.jpg")).toBe(a);
 expect(key("https://example.test/build2/assets/role-new.jpg",{...ctx,pageHref:"https://example.test/space/other?session=x"})).not.toBe(a);
 expect(key("https://example.test/build2/assets/role-new.jpg",{...ctx,pageHref:"https://example.test/space/office?session=y"})).not.toBe(a);
 expect(key("https://example.test/build2/assets/role-new.jpg?token=secret")).toBeUndefined();
 expect(key("https://cdn.test/build2/assets/role-new.jpg")).toBeUndefined();
 expect(key("https://example.test/build2/assets/role-new.jpg",{...ctx,effectiveOrigin:"null"})).toBeUndefined();
 expect(compiledContentDiskIdentity(ctx,["https://example.test/build1/assets/role-old.jpg"],"role","jpeg","role-a.jpg","b".repeat(64))).not.toBe(a);
});
test("package ledger counts only successful verification; actual cache and reads have separate units",()=>{
 const ledger=new StartupPackageLedger([{id:"map",bytes:100},{id:"role",bytes:200},{id:"old"}]);
 ledger.note({id:"map",phase:"decoding",cacheSource:"persistent"});expect(ledger.snapshot().verified).toBe(0);
 ledger.note({id:"map",phase:"ready",cacheSource:"persistent"});
 ledger.note({id:"role",phase:"ready"});
 ledger.note({id:"unplanned-hd",phase:"ready"});
 ledger.note({id:"role",phase:"ready",cacheSource:"memory"}); // do not re-label the first actual read
 const s=ledger.snapshot();
 expect(s.verified).toBe(2);expect(s.counts).toEqual({memory:0,persistent:1,read:1,pending:1});
 expect(s.totals).toEqual({memory:0,persistent:100,read:200,pending:null});
 expect(ledger.text()).toContain("不是网络实传字节");
});

test("covered startup suppresses invisible draw, never the required first playable frame or fallback preview",()=>{
 expect(deferCoveredStartupDraw(true,false,true,false,false)).toBe(true);
 expect(deferCoveredStartupDraw(true,false,true,true,false)).toBe(true);
 expect(deferCoveredStartupDraw(true,false,true,false,true)).toBe(true);
 expect(deferCoveredStartupDraw(true,false,true,true,true)).toBe(false);
 expect(deferCoveredStartupDraw(true,true,true,true,true)).toBe(false);
 expect(deferCoveredStartupDraw(true,false,false,false,false)).toBe(false);
 expect(deferCoveredStartupDraw(false,false,true,false,false)).toBe(false);
});
