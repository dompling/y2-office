import {profile,bonds,type Profile} from "./profiles";
import type {Point} from "../domain/blueprint";
import type {Preview} from "../editor/room";
import {seating,type Seat} from "../runtime/seats";
import {route} from "../runtime/route";

export const names=["安静","多啦A","Hana","Ziggy","恒恒","Gemini","大宝"];
export const needs=["精力","饱腹","社交"] as const;
export type Need=typeof needs[number];
type Status="空闲"|"寻路"|"楼梯"|"休息"|"用餐"|"交谈"|"工作"|"接管";
type Claim=NonNullable<ReturnType<ReturnType<typeof seating>["reserve"]>>;
type Person={
  profile:Profile;id:number;name:string;at:Point;floor:number;status:Status;reason:string;
  levels:Record<Need,number>;path:Point[];target:Seat|null;claim:Claim|null;
  remaining:number;next:Point[]|null;manual:Need|null;hold:boolean;
};
export type LifeSave={version:1;minutes:number;updated:number;relationships?:number[][];people:{levels:Record<Need,number>;profile?:Profile}[]};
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
  const {parcel,flight,navigation}=v,leases=seating(parcel);
  const start=xz(parcel.spawn.at);
  const log:string[]=[];
  let elapsed=0,minutes=480,closed=false,stairUser=-1;
  const people:Person[]=names.map((name,id)=>({
    profile:profile(),id,name,at:[...start],floor:0,status:"空闲",reason:"等待安排",path:[],target:null,claim:null,
    levels:{精力:id%3===0?32:77,饱腹:id%3===1?29:74,社交:id%3===2?26:64},
    remaining:id*.45,next:null,manual:null,hold:false,
  }));
  let relationships=bonds(people.length);
  if(save?.version===1&&Number.isFinite(save.minutes)&&Number.isFinite(save.updated)&&
      Array.isArray(save.people)&&save.people.length===people.length&&
      save.people.every(p=>needs.every(k=>Number.isFinite(p?.levels?.[k])))){
    const away=Math.max(0,Math.min(120,(clock-save.updated)/60000));
    minutes=save.minutes+away;
    relationships=bonds(people.length,save.relationships);
    for(const p of people)p.profile=profile(save.people[p.id]!.profile);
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
      if(p.claim.occupied)p.at=xz(p.claim.seat.approach);
      leases.release(p.claim);
    }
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
    const desired=(s:Seat)=>work?s.item.startsWith("desk-seat-"):activity(s)===goal;
    const candidates=parcel.slots.filter(s=>leases.available(s,elapsed*1000)&&desired(s));
    const cost=(s:Seat)=>Math.hypot(s.approach[0]-p.at[0],s.approach[2]-p.at[1])+(s.floor===p.floor?0:5);
    candidates.sort((a,b)=>cost(a)-cost(b));
    for(const s of candidates){
      const cross=s.floor!==p.floor;
      if(cross&&!flight)continue;
      const dest=xz(s.approach);
      const leg=route(p.at,cross?(p.floor?flight!.high:flight!.low):dest,free(p.floor));
      if(!leg)continue;
      const second=cross?route(s.floor?flight!.high:flight!.low,dest,free(s.floor)):null;
      if(cross&&!second)continue;
      const c=leases.reserve(String(p.id),s,parcel.revision,elapsed*1000);
      if(!c)continue;
      p.path=leg;p.next=second;p.claim=c;p.target=s;p.status="寻路";
      p.reason=work?"工作时段":(p.manual?"玩家安排":"优先补充")+goal;
      p.manual=null;return;
    }
    p.reason=goal+" · 暂无可达空位";p.remaining=3;
  }
  function step(p:Person,dt:number){
    for(const k of needs)p.levels[k]=clamp(p.levels[k]-dt*(k==="饱腹" ? .22 : .16));
    if(p.hold)return;
    p.remaining=Math.max(0,p.remaining-dt);
    if(p.status==="空闲"){if(!p.remaining)plan(p);return;}
    if(!p.claim||!p.target||p.claim.expires<=elapsed*1000){release(p);return;}
    if(p.status==="楼梯"){
      const t=1-p.remaining/2.6;
      p.at=flight!.point(((p.floor?1-t:t)-.5)*4.4);
      if(!p.remaining){
        p.floor=p.target.floor;p.path=p.next!;p.next=null;stairUser=-1;p.status="寻路";
      }
      return;
    }
    if(p.status==="寻路"){
      let distance=speed*dt;
      while(p.path.length&&distance>0){
        const [x,z]=p.path[0]!,dx=x-p.at[0],dz=z-p.at[1],length=Math.hypot(dx,dz);
        if(length<=distance){p.at=[x,z];distance-=length;p.path.shift();}
        else{p.at=[p.at[0]+dx*distance/length,p.at[1]+dz*distance/length];break;}
      }
      if(p.path.length)return;
      if(p.next){
        if(stairUser===-1){stairUser=p.id;p.status="楼梯";p.remaining=2.6;}
        return;
      }
      if(!leases.sit(p.claim,elapsed*1000)){release(p);return;}
      p.at=xz(p.target.support);p.status=p.reason==="工作时段"?"工作":action[activity(p.target)];
      p.remaining=12;event(p,p.status+" · "+p.target.item);return;
    }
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
    people,log,relationships,time:()=>minutes,
    tick(seconds:number){
      if(closed||!Number.isFinite(seconds)||seconds<=0)return;
      let remaining=Math.min(seconds,600);
      while(remaining>0){
        const dt=Math.min(.1,remaining);remaining-=dt;elapsed+=dt;minutes+=dt*2;
        for(const p of people)step(p,dt);
      }
    },
    direct(id:number,request:Need|"接管"|"自主"){
      const p=people[id];if(!p||closed)return;
      if(p.status==="楼梯")p.at=p.floor?flight!.high:flight!.low;
      p.hold=request==="接管";release(p);p.manual=request==="自主"||request==="接管"?null:request;
      p.reason=request;event(p,request);
    },
    snapshot(updated=Date.now()):LifeSave{
      return {version:1,minutes,updated,relationships:relationships.map(row=>row.slice()),people:people.map(p=>({levels:{...p.levels},profile:profile(p.profile)}))};
    },
    reservations:()=>leases.count(),
    close(){closed=true;for(const p of people)release(p);leases.close();},
  };
}
