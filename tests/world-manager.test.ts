import test from "node:test";
import assert from "node:assert/strict";
import {WorldManager} from "../client/src/engine/worldManager";
function fixture(){
 type T={id:string;key:number};
 const active={id:"office",key:0},released:string[]=[],callbacks=new Map<number,()=>void>(),cleared:number[]=[];let n=0;
 const world=new WorldManager<T>(active,{set(fn){const i=++n;callbacks.set(i,fn);return i as unknown as ReturnType<typeof setTimeout>;},clear(timer){cleared.push(timer as unknown as number);}});
 const begin=(id:string)=>world.begin(key=>({slot:{id,key},release:()=>released.push(id)}));
 return {world,active,released,cleared,callbacks,begin};
}
test("active world remains authoritative until matching ready token commits",()=>{
 const {world,active,begin,released,cleared,callbacks}=fixture(),t=begin("island");
 assert.equal(world.active,active);assert.equal(world.staged,t.slot);
 assert.equal(world.commit(999),null);assert.equal(world.active,active);
 assert.equal(world.armTimeout(t,45000,()=>assert.fail("cleared timer")),true);
 assert.equal(world.armTimeout(t,30000,()=>assert.fail("cleared second timer")),true);callbacks.get(1)!();
 assert.equal(world.commit(t.slot.key),t.slot);assert.equal(world.active,t.slot);assert.equal(world.staged,null);
 assert.deepEqual(released,["island"]);assert.deepEqual(cleared,[1,2]);
 assert.equal(world.commit(t.slot.key),null);world.discard();assert.deepEqual(released,["island"]);
});
test("rapid competing staging requests cancel only stale pending tokens and reject late callbacks",()=>{
 const {world,active,begin,released,callbacks,cleared}=fixture();
 const a=begin("island");let timeout=0;world.armTimeout(a,45000,()=>timeout++);
 const b=begin("station");world.armTimeout(b,45000,()=>timeout++);
 assert.equal(world.active,active);assert.deepEqual(released,["island"]);assert.deepEqual(cleared,[1]);
 assert.equal(world.owns(a),false);assert.equal(world.owns(b),true);callbacks.get(1)!();assert.equal(timeout,0);
 assert.equal(world.commit(a.slot.key),null);assert.equal(world.staged,b.slot);
 assert.equal(world.failureKind(a.slot.key),"stale");assert.equal(world.failureKind(b.slot.key),"staged");
 assert.equal(world.failureKind(active.key),"active-with-stage");world.discard();
 assert.deepEqual(released,["island","station"]);assert.deepEqual(cleared,[1,2]);callbacks.get(2)!();assert.equal(timeout,0);
 assert.equal(world.commit(b.slot.key),null);assert.equal(world.active,active);assert.equal(world.staged,null);
});
test("staging timeout retires once without publishing, future transactions keep monotonic keys",()=>{
 const {world,begin,released,callbacks,cleared,active}=fixture(),a=begin("station");
 world.armTimeout(a,45000,()=>world.discard());callbacks.get(1)!();callbacks.get(1)!();
 assert.deepEqual(released,["station"]);assert.deepEqual(cleared,[1]);assert.equal(world.active,active);
 assert.equal(world.commit(a.slot.key),null);
 const b=begin("island");assert.ok(b.slot.key>a.slot.key);
 assert.equal(world.armTimeout(a,45000,()=>assert.fail()),false);assert.equal(world.commit(b.slot.key),b.slot);
 assert.deepEqual(released,["station","island"]);
});
test("same map update requires a strictly newer committed revision; failed staging preserves live map",()=>{
 const world=new WorldManager<{id:string;key:number;revision?:number}>({id:"office",key:0});
 const begin=(revision?:number)=>world.begin(key=>({slot:{id:"office",key,revision},release:()=>{}}));
 assert.throws(()=>begin(),/identity/);
 const first=begin(2);assert.equal(world.active.revision,undefined);world.discard();
 assert.equal(world.commit(first.slot.key),null);assert.equal(world.active.revision,undefined);
 const second=begin(2);assert.equal(world.commit(second.slot.key)?.revision,2);
 assert.throws(()=>begin(2),/identity/);assert.throws(()=>begin(1),/identity/);
 const rollback=begin(3);assert.equal(world.commit(rollback.slot.key)?.revision,3);
});
