import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack} from "three";
import {coffeeExpiry,pickupCoffee,readCoffee,writeCoffee,COFFEE_DURATION_MS,coffeeAnimations} from "../client/src/engine/coffeeCarry";

test("only accepted pickup sets deadline, duplicate no extension, exactly 300s",()=>{
 const now=1700000000000;
 assert.equal(pickupCoffee(0,now,false),0);
 const until=pickupCoffee(0,now,true);
 assert.equal(until,now+300000);
 assert.equal(pickupCoffee(until,now+20000,true),until);
 assert.equal(coffeeExpiry(until,until-1),until);
 assert.equal(coffeeExpiry(until,until),0);
 assert.equal(pickupCoffee(until,until,true),until+COFFEE_DURATION_MS);
 for(const bad of [NaN,Infinity,-1,now-1,now+300001,null,{},'junk'])assert.equal(coffeeExpiry(bad,now),0);
});
test("separate role persistence, across maps and refresh; unavailable storage safe",()=>{
 const bag=new Map<string,string>(),storage={getItem:(k:string)=>bag.get(k)??null,setItem:(k:string,v:string)=>{bag.set(k,v);}};
 const now=1_700_000_000_000,until=pickupCoffee(0,now,true);
 writeCoffee(storage,1,until);
 assert.equal(readCoffee(storage,1,now+90_000),until);
 assert.equal(readCoffee(storage,2,now+90_000),0);
 assert.equal(readCoffee(storage,1,until),0);
 assert.equal(readCoffee(null,1,now),0);
 writeCoffee(null,1,until);
});
// Parse original GLB's binary animation accessors; the Three tracks are
// constructed from the actual delivered mesh data, not synthetic poses.
test("real Mint R_Hand mug and Coffee tracks support derived carry/standing without seated root",()=>{
 const buf=gunzipSync(readFileSync("client/src/assets/mint-template.glb.gz"));
 const n=buf.readUInt32LE(12),j=JSON.parse(buf.subarray(20,20+n).toString());
 const mug=j.nodes.find((x:any)=>x.name==="CoffeeMug"),hand=j.nodes.find((x:any)=>x.name==="R_Hand");
 assert.ok(hand.children.includes(j.nodes.indexOf(mug)));assert.ok(mug.mesh>=0);
 function accessor(i:number){const a=j.accessors[i],v=j.bufferViews[a.bufferView],start=28+n+(v.byteOffset??0)+(a.byteOffset??0),size=a.count*({SCALAR:1,VEC3:3,VEC4:4} as Record<string,number>)[a.type]!;assert.equal(a.componentType,5126);return new Float32Array(buf.buffer,buf.byteOffset+start,size).slice();}
 const clips:AnimationClip[]=j.animations.filter((a:any)=>["Coffee","Idle","Walk","Run","SitDown","Typing"].includes(a.name)).map((a:any)=>{
   const tracks=a.channels.map((c:any)=>{
     const sampler=a.samplers[c.sampler],name=j.nodes[c.target.node].name;
     const prop=({rotation:"quaternion",translation:"position",scale:"scale"} as Record<string,string>)[c.target.path]!;
     const Track=prop==="quaternion"?QuaternionKeyframeTrack:VectorKeyframeTrack;
     return new Track(name+"."+prop,accessor(sampler.input),accessor(sampler.output));
   });return new AnimationClip(a.name,-1,tracks);
 });
 const result=coffeeAnimations(clips);
 assert.deepEqual(result.map(c=>c.name).sort(),["CoffeeStanding","IdleCoffeeCarry","RunCoffeeCarry","SitDownCoffeeCarry","WalkCoffeeCarry"].sort());
 const stand=result.find(c=>c.name==="CoffeeStanding")!,coffee=clips.find(c=>c.name==="Coffee")!,idle=clips.find(c=>c.name==="Idle")!;
 assert.deepEqual(stand.tracks.find(t=>t.name==="Root.position")?.values,idle.tracks.find(t=>t.name==="Root.position")?.values);
 assert.notDeepEqual(stand.tracks.find(t=>t.name==="Root.position")?.values,coffee.tracks.find(t=>t.name==="Root.position")?.values);
 assert.ok(!stand.tracks.some(t=>/^.*(?:Thigh|Shin|Foot)/.test(t.name)));
 for(const clip of result){
   assert.ok(clip.tracks.some(t=>t.name==="CoffeeMug.scale"&&t.values.every(v=>v===1)));
   assert.equal(new Set(clip.tracks.map(t=>t.name)).size,clip.tracks.length);
 }
 const walk=result.find(c=>c.name==="WalkCoffeeCarry")!,original=clips.find(c=>c.name==="Walk")!;
 assert.deepEqual(walk.tracks.find(t=>t.name==="L_Thigh.quaternion")?.values,original.tracks.find(t=>t.name==="L_Thigh.quaternion")?.values);
});
