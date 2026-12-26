import type {Point} from "../domain/blueprint";

// Deterministic 10 cm search used for click-to-sit; test intermediate steps
// against the same body collision function used by the manual walker.
export function route(start:Point,end:Point,free:(x:number,z:number)=>boolean){
  function clear(a:Point,b:Point){
    const steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/.04));
    for(let i=1;i<=steps;i++)if(!free(a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps))return false;
    return true;
  }
  if(!free(...start)||!free(...end))return null;
  if(clear(start,end))return [end];
  const queue:Point[]=[start],parent=[-1],seen=new Set<string>();
  for(let i=0;i<queue.length&&i<12000;i++){
    const p=queue[i]!;
    if(Math.hypot(end[0]-p[0],end[1]-p[1])<.2&&clear(p,end)){
      const path:Point[]=[end];
      for(let j=i;j>0;j=parent[j]!)path.push(queue[j]!);
      return path.reverse();
    }
    const x=Math.round(p[0]*10),z=Math.round(p[1]*10);
    for(const [a,b] of [[1,0],[0,1],[-1,0],[0,-1],[0,0]] as const){
      const next:Point=[(x+a)/10,(z+b)/10];
      if(seen.has(next.join())||!clear(p,next))continue;
      seen.add(next.join());queue.push(next);parent.push(i);
    }
  }
  return null;
}
