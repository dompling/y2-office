export type NoticeKind="success"|"error";
export type Notice={id:number;text:string;kind:NoticeKind;count:number;omitted:number};
const MAX_ROUTINE_PENDING=16;
export function enqueueNotice(queue:readonly Notice[],notice:Notice):Notice[]{
  // Coalesce only adjacent equal notices: never reorder distinct events.
  const tail=queue.at(-1);
  if(tail?.text===notice.text&&tail.kind===notice.kind)return [...queue.slice(0,-1),{...tail,count:tail.count+1}];
  if(notice.kind==="success"&&queue.slice(1).filter(n=>n.kind==="success").length>=MAX_ROUTINE_PENDING){
    // The current card is never removed and errors are never discarded.
    const i=queue.findIndex((n,i)=>i>0&&n.kind==="success");
    if(i>=0)return [...queue.slice(0,i),...queue.slice(i+1),{...notice,omitted:queue[i]!.omitted+queue[i]!.count}];
  }
  return [...queue,notice];
}
export function dismissNotice(queue:readonly Notice[],id:number):Notice[]{
  return queue[0]?.id===id?queue.slice(1):[...queue];
}
export function noticeDuration(text:string):number{
  return Array.from(text).length>70||/\n/.test(text)?8000:Array.from(text).length>20?5000:2800;
}
