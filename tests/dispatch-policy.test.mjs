import test from "node:test";
import assert from "node:assert/strict";
import { dispatchDiagnostic, expectedMeetingAction } from "../server/src/dispatchPolicy.ts";

test("zero recipients require a conclusion, never an empty delivery report",()=>{
  assert.equal(expectedMeetingAction(0),"setConclusion");
  for(const n of [1,4]) assert.equal(expectedMeetingAction(n),"confirmMeetingCall");
});
for(const [reason,label] of [
  ["403 denied","权限不足"],["网络失败","网络异常"],["timeout","请求超时"],
  ["tool not found","工具不可用"],["429","请求受限"],["unknown","原因未分类"],
]) test("bounded report category "+label,()=>{
  assert.equal(dispatchDiagnostic(reason+" chat_id=private meetingToken=secret"),label);
});
