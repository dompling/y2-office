export type Ledger={balance:number;paid:number[];meals:number[];events:string[]};
export type Trip={visit?:boolean;to:"商街"|"研究所";day:number;phase:"出门"|"通勤"|"值班"|"参观"|"返程";remaining:number};
export function ledger(source?:Ledger):Ledger{
  const days=(xs?:number[])=>Array.from({length:7},(_,i)=>{
    const d=xs?.[i];return typeof d==="number"&&Number.isSafeInteger(d)&&d>=0?d:-1;
  });
  return {balance:source&&Number.isSafeInteger(source.balance)&&source.balance>=0?source.balance:40,
    paid:days(source?.paid),meals:days(source?.meals),
    events:Array.isArray(source?.events)?source.events.filter(e=>typeof e==="string").slice(0,20):[]};
}
// Only game time is accepted. Separate daily counters make retries idempotent
// even after the visible event list has been truncated.
export function settle(book:Ledger,id:number,day:number,kind:"shift"|"meal"){
  if(!Number.isInteger(id)||id<0||id>=7||!Number.isSafeInteger(day)||day<0)return false;
  const days=kind==="shift"?book.paid:book.meals;
  const delta=kind==="shift"?30:-8;
  if(days[id]!>=day||book.balance+delta<0||!Number.isSafeInteger(book.balance+delta))return false;
  book.balance+=delta;days[id]=day;
  book.events.unshift("第 "+(day+1)+" 天 · "+(id+1)+" 号居民 · "+(delta>0?"值班 +30":"餐食 −8"));
  book.events.length=Math.min(book.events.length,20);
  return true;
}
