import type {Point} from "../domain/blueprint";
import type {Preview} from "../editor/room";
import {route} from "../runtime/route";
import {seating,type Seat} from "../runtime/seats";
import type {Person} from "./simulation";

const xz=([x,,z]:[number,number,number]):Point=>[x,z];
function unchanged(a:Seat,b:Seat){
  return a.yaw===b.yaw&&a.support.every((n,i)=>n===b.support[i])&&a.approach.every((n,i)=>n===b.approach[i]);
}

// Only transforms and finishes are allowed here. Stage leases and paths
// without changing any live resident until the editor accepts the revision.
export function rehouse(people:Person[],next:Preview,now:number){
  const {parcel,navigation,flight}=next,leases=seating(parcel);
  const start=xz(parcel.spawn.at);
  function migrate(p:Person):Person{
    if(p.trip&&p.trip.phase!=="出门")return {...p};
    const stairs=p.status==="楼梯";
    const seated=p.claim?.occupied;
    const landing=(floor:number)=>floor?flight!.high:flight!.low;
    function path(floor:number,from:Point,to:Point){
      const result=route(from,to,(x,z)=>navigation.free(floor,x,z));
      if(!result)throw Error(p.name+" 的通道被挡住了，请换个位置");
      return result;
    }
    function replace(old:NonNullable<Person["claim"]>){
      const s=parcel.slots.find(s=>s.floor===old.seat.floor&&s.item===old.seat.item&&s.id===old.seat.id);
      if(!s)throw Error("交互位置已变化，请返回建造");
      const c=leases.reserve(old.actor,s,parcel.revision,now);
      if(!c||old.occupied&&!leases.sit(c,now))throw Error(p.name+" 的座位冲突");
      c.expires=old.expires;
      return c;
    }
    const changed=seated&&p.target&&!parcel.slots.some(s=>s.item===p.target!.item&&s.floor===p.floor&&
      s.id===p.target!.id&&unchanged(s,p.target!));
    if(changed){
      const at=xz(p.target!.approach);
      path(p.floor,at,p.floor?landing(1):start);
      return {...p,at,claim:null,target:null,nap:undefined,status:"空闲",reason:"家具已移动，重新安排",
        path:[],next:null,remaining:0};
    }
    const claim=p.claim?replace(p.claim):null,nap=p.nap?replace(p.nap):undefined;
    const updated={...p,claim,nap,target:claim?.seat??null};
    if(seated)return updated;
    if(!claim&&!p.trip){
      path(p.floor,p.at,p.floor?landing(1):start);
      return updated;
    }
    const dest=claim?xz(claim.seat.approach):start;
    const floor=claim?.seat.floor??0;
    if(floor!==p.floor){
      if(!flight)throw Error("楼梯已失效");
      updated.path=stairs?[]:path(p.floor,p.at,landing(p.floor));
      updated.next=path(floor,landing(floor),dest);
    }else{
      updated.path=path(floor,p.at,dest);updated.next=null;
    }
    return updated;
  }
  return {leases,residents:people.map(migrate)};
}
