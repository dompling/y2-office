import test from "node:test";
import assert from "node:assert/strict";
import { FloorBoundsIndex,NearestNavIndex,type IndexedNavPoint } from "../client/src/engine/navigationIndex";
import { MAP_PLUGINS } from "../client/src/maps";
import type { MapCollider,MapCircleCollider } from "../client/src/maps/types";
import { stairBlockedOnFloor,stairHeight } from "../client/src/engine/navigationSurface";
type Pt=[number,number];
function blocksRect(o:MapCollider,x:number,z:number,r:number,ignore:Pt[]){
 const rr=Math.max(r,o.clearance??0);
 if(!(x>o.x0-rr&&x<o.x1+rr&&z>o.z0-rr&&z<o.z1+rr))return false;
 if(o.seat){
  const pts=ignore.filter(p=>p[0]>o.x0-.12&&p[0]<o.x1+.12&&p[1]>o.z0-.12&&p[1]<o.z1+.12&&Math.hypot(x-p[0],z-p[1])<1.8);
  if(pts.some(p=>Math.hypot(x-p[0],z-p[1])<.95))return false;
 }return true;
}
const blocksCircle=(c:MapCircleCollider,x:number,z:number,r:number)=>Math.hypot(x-c.x,z-c.z)<c.r+r;
test("actual three map collision indexes preserve narrow-phase results at randomized positions, radii and authored seat endpoints",()=>{
 let comparisons=0,examined=0,reference=0,seed=824472;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(const map of MAP_PLUGINS){
  const rect=new FloorBoundsIndex(map.colliders,o=>{const c=Math.max(0,o.clearance??0);return {floor:o.floor,x0:o.x0-c,x1:o.x1+c,z0:o.z0-c,z1:o.z1+c};},1.5,true);
  const circles=new FloorBoundsIndex(map.circles,c=>({floor:c.floor,x0:c.x-c.r,x1:c.x+c.r,z0:c.z-c.r,z1:c.z+c.r}),1.5,true);
  const q=(floor:number,x:number,z:number,r:number,ignore:Pt[])=>{
   const a=map.colliders.filter(o=>o.floor===floor&&blocksRect(o,x,z,r,ignore)),b=map.circles.filter(c=>c.floor===floor&&blocksCircle(c,x,z,r));
   const aa=rect.query(floor,x,z,r).filter(o=>blocksRect(o,x,z,r,ignore)),bb=circles.query(floor,x,z,r).filter(c=>blocksCircle(c,x,z,r));
   assert.deepEqual(aa,a,map.id+" rectangle equivalence");assert.deepEqual(bb,b,map.id+" circle equivalence");comparisons++;
  };
  for(let floor=0;floor<map.floors;floor++){
   for(let i=0;i<1600;i++){
    const x=map.bounds.x0+(map.bounds.x1-map.bounds.x0)*random(),z=map.bounds.z0+(map.bounds.z1-map.bounds.z0)*random();
    q(floor,x,z,[.14,.2,.26,.36,0,.8][i%6]!,i%3?[]:[[x,z]]);
   }
   for(const o of map.colliders.filter(x=>x.floor===floor)){
    for(const x of [o.x0-.36,o.x0-.14,o.x0,(o.x0+o.x1)/2,o.x1+.14,o.x1+.36])
     for(const z of [o.z0-.26,o.z0,(o.z0+o.z1)/2,o.z1+.26])q(floor,x,z,.26,[[x,z],[(o.x0+o.x1)/2,(o.z0+o.z1)/2]]);
   }
  }
  const a=rect.snapshot(),b=circles.snapshot();examined+=a.examined+b.examined;reference+=a.referenceCandidates+b.referenceCandidates;
  console.log("NAV COLLISION",map.id,"candidate checks",a.examined+b.examined,"reference",a.referenceCandidates+b.referenceCandidates);
 }
 assert.ok(comparisons>6000);assert.ok(examined<reference*.4,{examined,reference,comparisons});
});
test("nearest index returns exactly the original ordered top 100, including weighted Y ramp, ties and real map grid bounds",()=>{
 let total=0,examined=0,reference=0;
 for(const map of MAP_PLUGINS){
  const points:IndexedNavPoint[]=[];let index=0;
  for(let floor=0;floor<map.floors;floor++)for(let z=map.bounds.z0+.2;z<map.bounds.z1-.2;z+=.26)for(let x=map.bounds.x0+.2;x<map.bounds.x1-.2;x+=.26){
   const i=index++;
   if(map.stair&&stairBlockedOnFloor(map.stair,floor,x,z))continue;
   if(map.colliders.some(o=>o.floor===floor&&blocksRect(o,x,z,.27,[]))||map.circles.some(c=>c.floor===floor&&blocksCircle(c,x,z,.27)))continue;
   points.push({index:i,floor,x,y:floor*map.floorHeight,z});
  }
  const stair=map.stair;if(stair)for(let k=0;k<=20;k++){
   const z=stair.zBottom+(stair.zTop-stair.zBottom)*k/20,y=stairHeight(stair,map.floorHeight,z);
   points.push({index:index++,floor:y>map.floorHeight/2?1:0,x:stair.centerX,y,z});
  }
  // Explicit repeated coordinates/tie index to verify stable original order.
  if(points[0])points.push({...points[0],index:index++});
  const ix=new NearestNavIndex(points,1.04,true);
  for(let floor=0;floor<map.floors;floor++)for(let i=0;i<90;i++){
   const x=map.bounds.x0+(map.bounds.x1-map.bounds.x0)*((i*37%91)/90),z=map.bounds.z0+(map.bounds.z1-map.bounds.z0)*((i*53%91)/90),y=floor*map.floorHeight+(i%7===0?.6:0);
   const expected=points.filter(p=>p.floor===floor).map(p=>[(p.x-x)**2+(p.z-z)**2+(p.y-y)**2*4,p.index] as [number,number]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).slice(0,100);
   assert.deepEqual(ix.nearest(x,y,z,floor),expected,map.id+" nearest exact order");total++;
  }
  const s=ix.snapshot();examined+=s.examined;reference+=s.referenceCandidates;
  console.log("NAV NEAREST",map.id,"scored",s.examined,"reference",s.referenceCandidates);
 }
 assert.ok(total>=360);assert.ok(examined<reference*.2,{examined,reference,total});
});
