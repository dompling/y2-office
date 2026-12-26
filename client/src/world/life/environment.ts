export function sky(minutes:number){
  const day=Math.floor(minutes/1440),hour=Math.floor(minutes/60)%24;
  const season=["春","夏","秋","冬"][Math.floor(day/7)%4];
  const night=hour<6||hour>=19;
  const weather=day%3===1?(season==="冬"?"雪":"雨"):day%3===2?"多云":"晴";
  const color=night?"#71869f":weather==="雨"?"#b6cbd2":weather==="雪"?"#eff6ff":
    season==="秋"?"#edc897":season==="夏"?"#a9deda":"#c9e2c6";
  return {season,weather,night,color};
}
export type Pet={last:number;bond:number;simple:boolean};
export function petState(input?:Pet):Pet{
  return {simple:input?.simple===true,last:input&&Number.isSafeInteger(input.last)?input.last:-60,
    bond:input&&Number.isInteger(input.bond)&&input.bond>=0&&input.bond<=100?input.bond:0};
}
