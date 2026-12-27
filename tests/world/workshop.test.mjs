import {test} from "node:test";
import assert from "node:assert/strict";
import {Raycaster,Vector3} from "three";
import {registerWorldImports} from "./maps.mjs";
const hooks=registerWorldImports();
const {workshop,sample,draw,outline,validateRoom,walker,rectangle}=await import("../../client/src/world/editor/room.ts");
const {buildScene}=await import("../../client/src/world/editor/view.ts");
hooks.deregister();

function setup(demo=true){
  const session=workshop();
  const level=()=>session.read().blueprint.levels[0];
  const edit=op=>session.edit(session.read(),op);
  const click=(tool,p,start,yaw)=>edit(draw(level(),tool,p,start,yaw));
  const preview=()=>session.prepare().preview;
  const check=()=>validateRoom(level(),preview());
  if(demo)edit(sample());
  return {session,level,click,edit,preview,check};
}
test("build from blank land, detect area and reject invalid openings atomically",()=>{
  const {click,level,check}=setup(false);
  click("wall",[7000,1000],[1000,1000]);
  click("wall",[7000,5000],[7000,1000]);
  click("wall",[1000,5000],[7000,5000]);
  assert.throws(check,/闭合/);
  click("wall",[1000,1000],[1000,5000]);
  assert.throws(check,/入口/);
  click("door",[4000,5000]);click("window",[4000,1000]);
  const before=level();
  assert.throws(()=>click("window",[4500,5000]),/重叠/);
  assert.deepEqual(level(),before);
  click("chair",[4000,2500]);
  assert.equal(check().area,24);
});
test("walk through doorway, sit, stand and stop at the back of the chair",()=>{
  const {preview,check}=setup();check();
  const p=walker(preview());
  p.interact();assert.equal(p.pose().seated,false);
  p.move(2.7,0);assert.ok(p.pose().canSit);
  p.interact();p.move(5,0);
  assert.deepEqual(p.pose(),{x:4,y:1.2,z:2.5,yaw:Math.PI,seated:true,canSit:false});
  p.interact();assert.equal(p.pose().z,3.3);
  p.move(4,Math.PI);assert.ok(p.pose().z>=2.95);
});
test("remove, undo, redo the only entrance and reject a stale preview",()=>{
  const {session,preview,click,check,edit}=setup();
  const old=session.prepare();
  click("erase",[4000,5000]);
  assert.equal(old.commit(),false);
  assert.throws(check,/缺少入口/);
  const p=walker(preview());p.move(10,0);assert.ok(p.pose().z>5.2);
  edit("undo");check();assert.ok(preview().navigation.free(0,4,5));
  edit("redo");assert.throws(check,/缺少入口/);
});
test("Three geometry has a real door, window sill and visible chair",()=>{
  const {preview,check}=setup(),v=preview();
  const model=buildScene(v,check().points);
  model.scene.updateMatrixWorld(true);
  function hit(x,y,z,far=2){
    return new Raycaster(new Vector3(x,y,z),new Vector3(0,0,-1),0,far).intersectObjects(model.scene.children,true).length>0;
  }
  assert.equal(hit(4,1.5,6),false);
  assert.equal(hit(4,2.5,6),true);
  assert.equal(hit(3,1.5,6),true);
  assert.equal(hit(4,1.5,2),false);
  assert.equal(hit(4,.6,2),true);
  assert.equal(hit(4,.42,3.3,1),true);
  assert.equal(v.navigation.free(0,4,1),false);
  model.dispose();
});
test("reject a wall crossing and accept a concave plan",()=>{
  function polygon(corners){
    const {click,level}=setup(false);
    corners.forEach((a,i)=>click("wall",corners[(i+1)%corners.length],a));
    return outline(level());
  }
  assert.throws(()=>polygon([[500,500],[5000,500],[5000,4000],[2500,4000],[2500,0],[500,0]]),/交叉/);
  assert.equal(polygon([[0,0],[5000,0],[5000,3000],[3000,3000],[3000,5000],[0,5000]]).area,21);
});
test("rotated seat uses its own approach and cannot stand through a wall",()=>{
  const {click,preview,check,edit}=setup();
  click("erase",[4000,2500]);click("chair",[6500,2500],undefined,90);
  assert.throws(check,/起身/);edit("undo");
  click("chair",[6500,2500],undefined,270);
  assert.deepEqual(preview().parcel.slots[0].approach,[5.7,0,2.5]);check();
});
test("a sealed perimeter with a door facing off site has no path",()=>{
  const {click,check}=setup(false);
  const corners=[[0,0],[7000,0],[7000,5000],[0,5000]];
  corners.forEach((a,i)=>click("wall",corners[(i+1)%4],a));
  click("door",[4000,0]);assert.throws(check,/无法进屋/);
});
test("wall removal includes its openings and undo restores both",()=>{
  const {click,level,edit,check}=setup();
  click("erase",[2000,5000]);
  assert.equal(level().openings.length,1);
  assert.throws(check,/闭合/);
  edit("undo");assert.equal(level().openings.length,2);check();
});

test("rectangle creates one reversible shell in all four drag directions",()=>{
  for(const x of [1000,7000])for(const y of [1000,5000]){
    const {session,level,edit,click,check}=setup(false);
    assert.throws(()=>rectangle(level(),[0,0],[500,3000]),/至少/);
    edit(rectangle(level(),[x,y],[8000-x,6000-y]));
    assert.equal(outline(level()).area,24);
    assert.equal(level().walls.length,4);
    assert.throws(()=>rectangle(level(),[0,0],[2000,2000]),/已有墙体/);
    edit("undo");assert.equal(level().walls.length,0);
    edit("redo");assert.equal(level().walls.length,4);
    click("door",[4000,5000]);check();session.close();
  }
});
