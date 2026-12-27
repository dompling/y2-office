import type {compileParcel} from "../domain/compile";
import type {Slot} from "../domain/blueprint";

type Parcel=ReturnType<typeof compileParcel>;
export type Seat=Parcel["slots"][number];
type Claim={actor:string;seat:Seat;revision:number;expires:number;occupied:boolean};
export function kitSeats(asset:string):Slot[]{
  // Measured cushion heights and local offsets on the bundled v1 meshes.
  const slot=(x:number,y:number):Slot=>({id:x<0?"left":x>0?"right":"center",verb:"sit",
    local:[x,y,75],approach:[x,0,900]});
  switch(asset){
    case "day-bed":return [{id:"bed",verb:"sit",local:[0,460,0],approach:[0,0,950]}];
    case "work-chair":return [{id:"work",verb:"sit",local:[0,450,0],approach:[500,0,0]}];
    case "loungechair":return [slot(0,442)];
    case "loungesofa":return [slot(-400,432),slot(400,432)];
    default:return [];
  }
}

// A lease is scoped to one compiled revision. Only the exact issued handle
// can claim or release it; a delayed cancellation cannot evict a new owner.
export function seating(parcel:Parcel){
  const leases=new Map<Seat,Claim>();
  let closed=false;
  function expire(now:number){
    for(const [s,c] of leases)if(c.expires<=now)leases.delete(s);
  }
  function available(s:Seat,now:number){
    expire(now);
    if(closed||!parcel.slots.includes(s)||leases.has(s))return false;
    return ![...leases.keys()].some(v=>v.floor===s.floor&&
      (Math.hypot(v.support[0]-s.support[0],v.support[2]-s.support[2])<.45||
       Math.hypot(v.approach[0]-s.approach[0],v.approach[2]-s.approach[2])<.4));
  }
  return {
    available,
    reserve(actor:string,seat:Seat,revision:number,now:number){
      if(!actor.trim()||revision!==parcel.revision||!available(seat,now)||
        [...leases.values()].some(v=>v.actor===actor))return;
      const claim={actor,seat,revision,expires:now+30000,occupied:false};
      leases.set(seat,claim);return claim;
    },
    sit(claim:Claim,now:number){
      expire(now);
      if(closed||leases.get(claim.seat)!==claim||claim.occupied)return false;
      claim.occupied=true;claim.expires=Infinity;return true;
    },
    release(claim:Claim){
      return leases.get(claim.seat)===claim&&leases.delete(claim.seat);
    },
    close(){closed=true;leases.clear();},
    count:()=>leases.size,
  };
}
