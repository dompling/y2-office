export const jobs=["自由职业","设计师","工程师","研究员","店员"] as const;
export const likes=["安静","热闹","咖啡"] as const;
export const styles={
  hair:["短发","丸子头","齐耳发","侧分"],
  face:["圆脸","鹅蛋脸","宽脸"],
  coat:["朱红","松绿","蜂蜜","靛蓝","藤紫","湖蓝","陶土"]
} as const;
export type Look=Record<keyof typeof styles,number>;
export function appearance(id:number,data?:Look):Look{
  function read(k:keyof Look){
    const n=data?.[k],count=styles[k].length;
    return n!==undefined&&Number.isInteger(n)&&n>=0&&n<count?n:id%count;
  }
  return {hair:read("hair"),face:read("face"),coat:read("coat")};
}
export type Profile={look?:Look;job:typeof jobs[number];likes:typeof likes[number];notes:string[];experience:number};
export function profile(data?:Profile,id=0):Profile{
  return {
    ...(data?.look?{look:appearance(id,data.look)}:{}),
    job:data&&jobs.includes(data.job)?data.job:jobs[0],
    likes:data&&likes.includes(data.likes)?data.likes:likes[0],
    notes:Array.isArray(data?.notes)?data.notes.filter(v=>typeof v==="string").slice(0,10).map(v=>v.slice(0,80)):[],
    experience:data&&Number.isSafeInteger(data.experience)?Math.min(1000000,Math.max(0,data.experience)):0
  };
}
export function record(p:Profile,i:number,note:string){
  if(!Number.isInteger(i)||i<0||i>p.notes.length||i>=10)throw Error("记忆位置无效");
  const clean=note.trim();
  if(!clean)p.notes.splice(i,1);
  else p.notes[i]=clean.slice(0,80);
}
export function bonds(count:number,source?:number[][]){
  return Array.from({length:count},(_,i)=>Array.from({length:count},(_,j)=>{
    const value=source?.[Math.min(i,j)]?.[Math.max(i,j)]??0;
    return i!==j&&Number.isFinite(value)?Math.max(0,Math.min(100,value)):0;
  }));
}
