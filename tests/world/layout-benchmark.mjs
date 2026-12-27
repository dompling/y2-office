// Synthetic rectangles for CPU comparison only. No renderer or navigation work.
import {registerWorldImports} from "./maps.mjs"
const hooks=registerWorldImports()
const {groupChange}=await import("../../client/src/world/editor/layoutGroup.ts");
hooks.deregister();
const assets=Array.from({length:128},(_,i)=>({id:"s"+i,size:[400,350,400]}));
const items=Array.from({length:256},(_,i)=>({id:"f"+i,asset:"s"+(i%128),yaw:0,at:[(i%16)*500+250,Math.floor(i/16)*500+500]}));
const l={id:"L0",items,walls:[],openings:[]},p={levels:[l],assets,footprint:{width:16000,depth:14000}};
for(const n of [16,64,256]){
  const ids=items.slice(0,n).map(i=>i.id),t=[];
  for(let i=0;i<23;i++){let now=performance.now();groupChange(p,l,ids,[8000,0],true);t.push(performance.now()-now)}
  t.splice(0,3);t.sort((a,b)=>a-b);console.log({copies:n,medianMs:t[9],p95Ms:t[18]})
}
