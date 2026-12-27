import {walk,obstacles,canClimb,standingSpot} from "./traffic";
import {rehouse} from "./relayout";
import {petState,type Pet} from "./environment";
import {ledger,settle,type Ledger,type Trip} from "./community";
import {profile,bonds,type Profile} from "./profiles";
import type {Point} from "../domain/blueprint";
import type {Preview} from "../editor/room";
import {seating,type Seat} from "../runtime/seats";
import {route} from "../runtime/route";

export const names=["安静","多啦A","Hana","Ziggy","恒恒","Gemini","大宝"];
export const needs=["精力","饱腹","社交"] as const;
export type Need=typeof needs[number];
type Status="空闲"|"寻路"|"楼梯"|"休息"|"睡眠"|"用餐"|"交谈"|"工作"|"接管"|"通勤"|"参观"|"值班";
type Claim=NonNullable<ReturnType<ReturnType<typeof seating>["reserve"]>>;
export type Person={
  waiting?:number;retryAt?:number;yielding?:boolean;pauseUntil?:number;
  nap?:Claim;requestNap?:boolean;trip?:Trip;profile:Profile;id:number;name:string;at:Point;floor:number;status:Status;reason:string;
  levels:Record<Need,number>;path:Point[];target:Seat|null;claim:Claim|null;
  remaining:number;next:Point[]|null;manual:Need|null;hold:boolean;
};
export type LifeSave={version:1;pet?:Pet;book?:Ledger;minutes:number;updated:number;relationships?:number[][];people:{levels:Record<Need,number>;profile?:Profile}[]};
const clamp=(x:number)=>Math.max(0,Math.min(100,x));
const xz=([x,,z]:[number,number,number]):Point=>[x,z];
function activity(s:Seat):Need{
  if(s.item.startsWith("coffee-"))return "饱腹";
  if(s.item.startsWith("meet-"))return "社交";
  return "精力";
}
const action:Record<Need,Status>={精力:"休息",饱腹:"用餐",社交:"交谈"};
const speed=1.55;

export function life(v:Preview,save?:LifeSave,clock=Date.now()){
  let {parcel,flight,navigation}=v,leases=seating(parcel);
  const start=xz(parcel.spawn.at);
  const log:string[]=[];
  const pet=petState(save?.version===1?save.pet:undefined);
  const book=ledger(save?.version===1?save.book:undefined);
  let elapsed=0,minutes=480,closed=false,stairUser=-1;
  // Spread arrivals along the entrance only where the route back is clear.
  function arrival(id:number):Point{
    const dx=(id%2?1:-1)*Math.ceil(id/2)*.72;
    for(let i=1;i<=20;i++)if(!navigation.free(0,start[0]+dx*i/20,start[1]))return [...start];
    return [start[0]+dx,start[1]];
  }
  const placed:Point[]=[];
  const people:Person[]=names.map((name,id)=>({
    profile:profile(),id,name,at:spawn(id),floor:0,status:"空闲",reason:"等待安排",path:[],target:null,claim:null,
    levels:{精力:id%3===0?32:77,饱腹:id%3===1?29:74,社交:id%3===2?26:64},
    remaining:id*.45,next:null,manual:null,hold:false,
  }));
  function spawn(id:number){
    const at=standingSpot(arrival(id),placed,free(0))??arrival(id);
    placed.push(at);
    return at;
  }
  let relationships=bonds(people.length);
  if(save?.version===1&&Number.isFinite(save.minutes)&&Number.isFinite(save.updated)&&
      Array.isArray(save.people)&&save.people.length===people.length&&
      save.people.every(p=>needs.every(k=>Number.isFinite(p?.levels?.[k])))){
    const away=Math.max(0,Math.min(120,(clock-save.updated)/60000));
    minutes=save.minutes+away;
    relationships=bonds(people.length,save.relationships);
    for(const p of people)p.profile=profile(save.people[p.id]!.profile,p.id);
    for(const p of people)for(const k of needs)p.levels[k]=clamp(save.people[p.id]!.levels[k]-away*.09);
    log.push("恢复生活进度 · 离线补算 "+Math.floor(away)+" 分钟");
  }
  function event(p:Person,what:string){
    log.unshift(p.name+" · "+what);
    if(log.length>12)log.pop();
  }
  function free(floor:number){return (x:number,z:number)=>navigation.free(floor,x,z);}
  function release(p:Person){
    if(p.claim){
      if(p.claim.occupied){
        const at=xz(p.claim.seat.approach);
        p.at=standingSpot(at,obstacles(p,people,flight),free(p.floor))??at;
      }
      leases.release(p.claim);
    }
    if(p.nap)leases.release(p.nap);
    delete p.waiting;delete p.retryAt;delete p.yielding;delete p.pauseUntil;
    delete p.nap;delete p.requestNap;
    if(stairUser===p.id)stairUser=-1;
    p.claim=null;p.target=null;p.path=[];p.next=null;p.remaining=0;
    p.status=p.hold?"接管":"空闲";
  }
  function plan(p:Person){
    const liked:Need=p.profile.likes==="热闹"?"社交":p.profile.likes==="咖啡"?"饱腹":"精力";
    const score=(k:Need)=>p.levels[k]-(liked===k?6:0);
    const goal=p.manual??needs.reduce((a,b)=>score(a)<=score(b)?a:b);
    const shift=p.profile.job==="店员"?660:p.profile.job==="自由职业"?600:540;
    const work=!p.manual&&p.levels[goal]>=54&&minutes%1440>=shift&&minutes%1440<shift+480;
    const sleep=p.requestNap||(!work&&goal==="精力"&&(minutes%1440>=1320||minutes%1440<360));
    const desired=(s:Seat)=>work?s.item.startsWith("desk-seat-"):activity(s)===goal;
    const candidates=parcel.slots.filter(s=>leases.available(s,elapsed*1000)&&desired(s));
    const pair=(s:Seat)=>s.id==="left"||s.id==="right"?parcel.slots.find(other=>
      other!==s&&other.item===s.item&&other.floor===s.floor&&leases.available(other,elapsed*1000)):undefined;
    const cost=(s:Seat)=>(sleep&&s.id==="bed"?-200:sleep&&pair(s)?-100:0)+Math.hypot(s.approach[0]-p.at[0],s.approach[2]-p.at[1])+(s.floor===p.floor?0:5);
    candidates.sort((a,b)=>cost(a)-cost(b));
    for(const s of candidates){
      const other=sleep?pair(s):undefined;
      if(p.requestNap&&!other&&s.id!=="bed")continue;
      if(s.id==="bed"&&goal!=="精力")continue;
      const cross=s.floor!==p.floor;
      if(cross&&!flight)continue;
      const dest=xz(s.approach);
      const leg=route(p.at,cross?(p.floor?flight!.high:flight!.low):dest,free(p.floor));
      if(!leg)continue;
      const second=cross?route(s.floor?flight!.high:flight!.low,dest,free(s.floor)):null;
      if(cross&&!second)continue;
      const c=leases.reserve(String(p.id),s,parcel.revision,elapsed*1000);
      if(!c)continue;
      if(other){
        const nap=leases.reserve("nap-"+p.id,other,parcel.revision,elapsed*1000);
        if(!nap){leases.release(c);continue;}
        p.nap=nap;
      }
      delete p.requestNap;
      p.path=leg;p.next=second;p.claim=c;p.target=s;p.status="寻路";
      p.reason=work?"工作时段":(p.manual?"玩家安排":"优先补充")+goal;
      p.manual=null;return;
    }
    p.reason=p.requestNap?"需要可达的空床或双人沙发":goal+" · 暂无可达空位";p.remaining=3;
  }
  function step(p:Person,dt:number){
    for(const k of needs)p.levels[k]=clamp(p.levels[k]-dt*(k==="饱腹" ? .22 : .16));
    if(p.hold)return;
    p.remaining=Math.max(0,p.remaining-dt);
    const trip=p.trip;
    if(trip&&trip.phase!=="出门"){
      trip.remaining=Math.max(0,trip.remaining-dt);
      if(trip.remaining===0){
        if(trip.phase==="通勤"){
          trip.phase=trip.visit?"参观":"值班";p.status=trip.phase;
          trip.remaining=trip.visit?12:24;event(p,"到达"+trip.to);
        }else if(trip.phase==="参观"){
          trip.phase="返程";trip.remaining=6;p.status="通勤";event(p,"参观结束");
        }
        else if(trip.phase==="值班"){
          if(settle(book,p.id,trip.day,"shift")){p.profile.experience++;event(p,"完成值班 +30");}
          trip.phase="返程";trip.remaining=6;p.status="通勤";
        }else{
          const at=standingSpot(start,obstacles(p,people,flight),free(0));
          if(!at){trip.remaining=.4;return;}
          p.at=at;delete p.trip;p.status="空闲";p.reason="已返回住宅";event(p,"返回住宅");
        }
      }
      return;
    }
    if(p.status==="空闲"){if(!p.remaining)plan(p);return;}
    if(!trip&&(!p.claim||!p.target||p.claim.expires<=elapsed*1000)){
      // A queue can consume the lease while the resident is on the
      // stairs. Return to the reserved landing, never onto a blocked tread.
      if(p.status==="楼梯")p.at=p.floor?flight!.high:flight!.low;
      release(p);return;
    }
    if(p.status==="楼梯"){
      const t=1-p.remaining/2.6;
      p.at=flight!.point(((p.floor?1-t:t)-.5)*4.4);
      if(!p.remaining){
        p.floor=trip?0:p.target!.floor;p.path=p.next!;p.next=null;stairUser=-1;p.status="寻路";
      }
      return;
    }
    if(p.status==="寻路"){
      if(p.next&&flight){
        const entry=p.floor?flight.high:flight.low;
        if(Math.hypot(p.at[0]-entry[0],p.at[1]-entry[1])<.9){
          if(stairUser===-1&&canClimb(p,people,flight))stairUser=p.id;
          if(stairUser!==p.id){p.waiting??=elapsed;return;}
        }
      }
      walk(p,obstacles(p,people,flight),speed*dt,elapsed,free(p.floor));
      if(p.path.length)return;
      if(p.next){
        if(stairUser===p.id&&canClimb(p,people,flight!)){
          delete p.waiting;p.status="楼梯";p.remaining=2.6;
        }
        return;
      }
      if(trip){trip.phase="通勤";trip.remaining=6;p.status="通勤";return;}
      if(!p.claim||!p.target||!leases.sit(p.claim,elapsed*1000)){release(p);return;}
      if(p.nap&&!leases.sit(p.nap,elapsed*1000)){release(p);return;}
      p.at=xz(p.target.support);
      if(p.target.id==="bed"){
        p.status="睡眠";p.reason="上床睡觉";p.remaining=24;event(p,p.reason);return;
      }
      if(p.nap){
        const [x,z]=xz(p.nap.seat.support);
        p.at=[(p.at[0]+x)/2,(p.at[1]+z)/2];
        p.status="睡眠";p.reason="沙发小睡";p.remaining=18;event(p,p.reason);return;
      }
      p.status=p.reason==="工作时段"?"工作":action[activity(p.target)];
      p.remaining=12;event(p,p.status+" · "+p.target.item);return;
    }
    if(!p.target)return;
    const need=activity(p.target);
    if(p.status!=="工作"&&(need!=="社交"||people.some(q=>q!==p&&q.status==="交谈"&&q.floor===p.floor)))
      p.levels[need]=clamp(p.levels[need]+dt*4);
    if(p.status==="交谈")for(const q of people){
      if(q.id<=p.id||q.status!=="交谈"||q.floor!==p.floor||Math.hypot(p.at[0]-q.at[0],p.at[1]-q.at[1])>4)continue;
      const value=clamp(relationships[p.id]![q.id]!+dt*.6);
      relationships[p.id]![q.id]=value;relationships[q.id]![p.id]=value;
    }
    if(!p.remaining){
      if(p.status==="工作")p.profile.experience++;
      release(p);p.remaining=1;
    }
  }
  return {
    book,
    relayout(next:Preview,commit:()=>void){
      if(closed||next.parcel.revision!==parcel.revision+1||
        next.parcel.levels.length!==parcel.levels.length||
        next.flight?.axis!==flight?.axis||next.flight?.low.join()!==flight?.low.join()||
        next.parcel.spawn.at.join()!==parcel.spawn.at.join())throw Error("装修版本不匹配");
      const staged=rehouse(people,next,elapsed*1000);
      commit();
      leases.close();
      leases=staged.leases;
      ({parcel,flight,navigation}=next);
      people.forEach((p,i)=>{
        Object.assign(p,staged.residents[i]);
        delete p.waiting;delete p.retryAt;delete p.yielding;delete p.pauseUntil;
      });
    },
    commute(id:number,visit?:Trip["to"]){
      const p=people[id],day=Math.floor(minutes/1440);
      if(!p||closed||p.trip||p.status==="楼梯")return "暂不可出发";
      if(!visit&&book.paid[id]!>=day)return "今天已值班";
      const at=p.claim?.occupied?xz(p.claim.seat.approach):p.at;
      const first=route(at,p.floor?flight!.high:start,free(p.floor));
      const second=p.floor?route(flight!.low,start,free(0)):null;
      if(!first||p.floor&&!second)return "出口不可达";
      p.hold=false;release(p);p.path=first;p.next=second;p.manual=null;
      const to=visit??(p.profile.job==="研究员"||p.profile.job==="工程师"?"研究所":"商街");
      p.trip={to,day,visit:!!visit,phase:"出门",remaining:0};p.status="寻路";p.reason="前往"+to;
      return "已安排";
    },
    buyMeal(id:number){
      const p=people[id];
      if(closed||!p||p.trip||!settle(book,id,Math.floor(minutes/1440),"meal"))return "余额不足或今日已用餐";
      p.levels.饱腹=clamp(p.levels.饱腹+35);return "饱腹增加 35";
    },
    pet,
    play(id:number){
      const p=people[id];
      if(closed||!p||p.trip||!p.hold)return "请先接管家里的居民";
      const now=Math.floor(minutes);
      if(now-pet.last<60)return "小橘在休息，满一小时可再玩";
      pet.last=now;
      pet.bond=clamp(pet.bond+5);
      p.levels.社交=clamp(p.levels.社交+15);
      event(p,"陪小橘玩毛线球");
      return "小橘很开心";
    },
    people,log,relationships,time:()=>minutes,
    tick(seconds:number){
      if(closed||!Number.isFinite(seconds)||seconds<=0)return;
      let remaining=Math.min(seconds,600);
      while(remaining>0){
        const dt=Math.min(.1,remaining);remaining-=dt;elapsed+=dt;minutes+=dt*2;
        for(const p of people)step(p,dt);
      }
    },
    direct(id:number,request:Need|"接管"|"自主"|"小睡"){
      const p=people[id];if(!p||closed)return;
      if(p.trip&&p.trip.phase!=="出门"){
        const at=standingSpot(start,obstacles(p,people,flight),free(0));
        if(!at)return;
        p.at=at;
      }
      delete p.trip;
      if(p.status==="楼梯")p.at=p.floor?flight!.high:flight!.low;
      p.hold=request==="接管";release(p);p.requestNap=request==="小睡";
      p.manual=request==="自主"||request==="接管"?null:request==="小睡"?"精力":request;
      p.reason=request;event(p,request);
    },
    snapshot(updated=Date.now()):LifeSave{
      return {version:1,minutes,updated,pet:{...pet},book:ledger(book),relationships:relationships.map(row=>row.slice()),people:people.map(p=>({levels:{...p.levels},profile:profile(p.profile,p.id)}))};
    },
    reservations:()=>leases.count(),
    close(){closed=true;for(const p of people)release(p);leases.close();},
  };
}
