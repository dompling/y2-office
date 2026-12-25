import test from "node:test";
import assert from "node:assert/strict";
import {dismissNotice,enqueueNotice,noticeDuration,type Notice} from "../client/src/ui/noticeQueue";
import {readTheme,resolvedTheme} from "../client/src/ui/officeTheme";
const n=(id:number,text:string,kind:"success"|"error"="success"):Notice=>({id,text,kind,count:1,omitted:0});
test("FIFO preserves long text, coalesces adjacent identical notice, stale timer cannot dismiss successor",()=>{
  const long=("连续中文\n"+"x".repeat(500)+" https://example.invalid/"+"z".repeat(500)+" 🙂").repeat(2);
  let q=enqueueNotice([],n(1,long,"error"));
  q=enqueueNotice(q,n(2,long,"error"));assert.equal(q[0]!.count,2);assert.equal(q[0]!.id,1);assert.equal(q[0]!.text,long);
  q=enqueueNotice(q,n(3,"已保存"));q=enqueueNotice(q,n(4,long,"error"));assert.deepEqual(q.map(x=>x.id),[1,3,4]);
  q=dismissNotice(q,1);assert.equal(q[0]!.id,3);assert.deepEqual(dismissNotice(q,1),q);
});
test("routine overflow preserves head and every error, and reports omitted count",()=>{
  let q:Notice[]=[n(0,"当前"),n(1,"真正失败","error")];
  for(let id=2;id<50;id++)q=enqueueNotice(q,n(id,"普通"+id));
  assert.equal(q[0]!.id,0);assert.equal(q[1]!.id,1);
  assert.equal(q.slice(1).filter(x=>x.kind==="success").length,16);
  assert.equal(q.reduce((a,x)=>a+x.omitted,0),32);
  for(let id=50;id<70;id++)q=enqueueNotice(q,n(id,"故障"+id,"error"));
  assert.equal(q.filter(x=>x.kind==="error").length,21);
});
test("visible time differentiates brief, medium, long, newline and Unicode",()=>{
  assert.equal(noticeDuration("已保存"),2800);assert.equal(noticeDuration("中".repeat(40)),5000);
  assert.equal(noticeDuration("x".repeat(500)),8000);assert.equal(noticeDuration("a\nb"),8000);
  assert.equal(noticeDuration("🙂".repeat(20)),2800);
});
test("theme invalid/blocked storage safely follows system; explicit settings override live OS",()=>{
  assert.equal(readTheme(),"system");assert.equal(readTheme({getItem:()=>{throw Error("blocked")}}),"system");
  assert.equal(readTheme({getItem:()=>"garbage"}),"system");assert.equal(readTheme({getItem:()=>"dark"}),"dark");
  assert.equal(readTheme({getItem:()=>"light"}),"light");
  assert.equal(resolvedTheme("system",false),"light");assert.equal(resolvedTheme("system",true),"dark");
  assert.equal(resolvedTheme("light",true),"light");assert.equal(resolvedTheme("dark",false),"dark");
});
