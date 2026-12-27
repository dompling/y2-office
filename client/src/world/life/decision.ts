import type {Life} from "./actors";
type Person=Life["people"][number];
const actions={rest:"精力",eat:"饱腹",chat:"社交"} as const;
type Choice=keyof typeof actions;
type LocalModel={
  availability:()=>Promise<string>;
  create:(args:{signal:AbortSignal})=>Promise<{prompt:(text:string,args:{signal:AbortSignal})=>Promise<string>;destroy:()=>void}>;
};
export function facts(p:Person){
  return {energy:Math.round(p.levels.精力),hungerSatisfied:Math.round(p.levels.饱腹),
    social:Math.round(p.levels.社交),preference:p.profile.likes==="安静"?"rest":p.profile.likes==="咖啡"?"eat":"chat"};
}
export async function suggest(p:Person,model?:LocalModel,timeout=4500){
  const input=facts(p);
  const scores={rest:input.energy,eat:input.hungerSatisfied,chat:input.social};
  scores[input.preference as Choice]-=6;
  const local=(Object.keys(actions) as Choice[]).sort((a,b)=>scores[a]-scores[b])[0]!;
  const fallback={need:actions[local],source:"本地规则"};
  if(!model)return fallback;
  const control=new AbortController(),signal=control.signal;
  let timer:ReturnType<typeof setTimeout>|undefined;
  async function choose(api:LocalModel){
    if(await api.availability()!=="available"||signal.aborted)return fallback;
    const session=await api.create({signal});
    try{
      if(signal.aborted)return fallback;
      const raw=(await session.prompt("Pick one game activity for these satisfaction scores (lower is worse). Reply only rest, eat or chat. "+JSON.stringify(input),{signal})).trim();
      if(signal.aborted||!Object.hasOwn(actions,raw))return fallback;
      return {need:actions[raw as Choice],source:"设备模型"};
    }finally{session.destroy();}
  }
  try{
    return await Promise.race([choose(model),new Promise<typeof fallback>(resolve=>{
      timer=setTimeout(()=>{control.abort();resolve(fallback);},timeout);
    })]);
  }catch{return fallback;}
  finally{clearTimeout(timer);}
}
export function deviceModel(){
  return (globalThis as typeof globalThis&{LanguageModel?:LocalModel}).LanguageModel;
}
