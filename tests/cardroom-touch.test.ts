import {test} from "node:test";
import assert from "node:assert/strict";
import {CardroomTouchGate} from "../client/src/world/runtime/cardroomTouch";
test("touch up confirms once even if browser suppressed click after a canvas swipe",()=>{
 const g=new CardroomTouchGate(),a={};
 g.down(1);g.up(1);g.down(2);g.start(2,a,10,20,100);
 assert.equal(g.finish(2,a,11,21,180),true);
 assert.equal(g.suppressClick(181,1),true);
 assert.equal(g.suppressClick(181,0),false);
 g.up(2);g.down(3);g.start(3,a,10,20,220);
 assert.equal(g.finish(3,a,10,20,240),true);assert.equal(g.suppressClick(241,1),true);g.mouseDown();assert.equal(g.suppressClick(242,1),false);
});
test("cancel, movement, wrong target and mixed two fingers do not confirm",()=>{
 const a={},b={};const g=new CardroomTouchGate();
 g.down(1);g.start(1,a,10,10,0);g.move(1,40,10);assert.equal(g.finish(1,a,10,10,80),false);assert.equal(g.suppressClick(81,1),true);g.up(1);
 g.down(2);g.start(2,a,10,10,100);g.down(3);assert.equal(g.finish(2,a,10,10,160),false);g.up(2);g.up(3);
 g.down(4);g.start(4,a,10,10,180);g.cancel(4);assert.equal(g.finish(4,a,10,10,200),false);g.up(4);
 g.down(5);g.start(5,a,10,10,220);assert.equal(g.finish(5,b,10,10,240),false);
});
