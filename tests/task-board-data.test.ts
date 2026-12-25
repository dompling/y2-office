import test from "node:test";
import assert from "node:assert/strict";
import {currentTaskBoardRows} from "../client/src/engine/taskBoardData";
test("live task board projects real current task title, priority and status; no completed tasks or inferred owner",()=>{
 const rows=currentTaskBoardRows([
  {id:5,title:"已完成不显示",status:"done",priority:"normal"},
  {id:4,title:"待结论",status:"discussing",priority:"high"},
  {id:3,title:"开发真实任务",status:"boss_doing",priority:"urgent"},
  {id:2,title:"待认领",status:"concluded",priority:"low"}
 ]);
 assert.deepEqual(rows,[
  {id:3,title:"开发真实任务",status:"boss_doing",priority:"urgent"},
  {id:4,title:"待结论",status:"discussing",priority:"high"},
  {id:2,title:"待认领",status:"concluded",priority:"low"}
 ]);
 assert.ok(rows.every(row=>!("assignee" in row)));
});
test("empty or done-only task source projects a truthful empty board",()=>{
 assert.deepEqual(currentTaskBoardRows([]),[]);
 assert.deepEqual(currentTaskBoardRows([{id:1,title:"done",status:"done",priority:"normal"}]),[]);
});
