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
  type Step={point:Point;distance:number;score:number;previous?:Step};
  const heap:Step[]=[],best=new Map<string,number>();
  function push(step:Step){
    heap.push(step);
    let i=heap.length-1;
    while(i>0){
      const parent=(i-1)>>1;
      if(heap[parent]!.score<=step.score)break;
      heap[i]=heap[parent]!;i=parent;
    }
    heap[i]=step;
  }
  function pop(){
    const top=heap[0]!,last=heap.pop()!;
    if(heap.length){
      let i=0;
      while(i*2+1<heap.length){
        let child=i*2+1;
        if(child+1<heap.length&&heap[child+1]!.score<heap[child]!.score)child++;
        if(heap[child]!.score>=last.score)break;
        heap[i]=heap[child]!;i=child;
      }
      heap[i]=last;
    }
    return top;
  }
  push({point:start,distance:0,score:0});
  while(heap.length&&best.size<=25000){
    const current=pop(),p=current.point;
    if(current.distance>(best.get(p.join())??Infinity))continue;
    if(Math.hypot(end[0]-p[0],end[1]-p[1])<.2&&clear(p,end)){
      const path:Point[]=[end];
      for(let step:Step=current;step.previous;step=step.previous)path.push(step.point);
      return path.reverse();
    }
    const x=Math.round(p[0]*10),z=Math.round(p[1]*10);
    for(const [a,b] of [[1,0],[0,1],[-1,0],[0,-1],[0,0]] as const){
      const next:Point=[(x+a)/10,(z+b)/10],key=next.join();
      const distance=current.distance+Math.hypot(next[0]-p[0],next[1]-p[1]);
      if((best.get(key)??Infinity)<=distance+1e-7||!clear(p,next))continue;
      best.set(key,distance);
      const estimate=Math.abs(next[0]-end[0])+Math.abs(next[1]-end[1]);
      push({point:next,distance,score:distance+estimate*1.001,previous:current});
    }
  }
  return null;
}
