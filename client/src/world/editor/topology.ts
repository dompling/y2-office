import type {Level,Point,Wall} from "../domain/blueprint";

export function segment(l:Level,w:Wall){
  const a=l.vertices[w.from]!,b=l.vertices[w.to]!;
  const dx=Math.sign(b[0]-a[0]),dz=Math.sign(b[1]-a[1]);
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const at=(offset:number):Point=>[a[0]+dx*offset,a[1]+dz*offset];
  return {a,b,length,at,project:([x,z]:Point)=>(x-a[0])*dx+(z-a[1])*dz};
}

// Retain the editable wall and its local opening offsets. Only the graph is
// split at junctions, so removing a divider also restores the original edge.
export function graph(l:Level){
  const lines=l.walls.map(w=>{
    const s=segment(l,w);
    if(!s.length||s.a[0]!==s.b[0]&&s.a[1]!==s.b[1])throw Error("请保留正交墙体");
    return {...s,w,cuts:new Set([0,s.length])};
  });
  for(const [i,s] of lines.entries()){
    for(const t of lines.slice(i+1)){
      const lo=(k:0|1)=>Math.max(Math.min(s.a[k],s.b[k]),Math.min(t.a[k],t.b[k]));
      const hi=(k:0|1)=>Math.min(Math.max(s.a[k],s.b[k]),Math.max(t.a[k],t.b[k]));
      if(hi(0)<lo(0)||hi(1)<lo(1))continue;
      if(hi(0)>lo(0)||hi(1)>lo(1))throw Error("墙体重叠");
      const p:Point=[lo(0),lo(1)];
      for(const line of [s,t]){
        const d=line.project(p);
        if(l.openings.some(o=>o.wall===line.w.id&&Math.abs(o.offset-d)<o.width/2+60))
          throw Error("交点太靠近门窗，请先移动门窗");
        line.cuts.add(d);
      }
    }
  }
  const nodes=new Map<string,Point[]>(),owners=new Map<string,string>();
  function link(a:Point,b:Point){
    const key=a.join();
    if(!nodes.has(key))nodes.set(key,[]);
    nodes.get(key)!.push(b);
  }
  for(const line of lines){
    const cuts=[...line.cuts].sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
      const a=line.at(cuts[i-1]!),b=line.at(cuts[i]!);
      link(a,b);link(b,a);
      owners.set(a+"/"+b,line.w.id+"+");owners.set(b+"/"+a,line.w.id+"-");
    }
  }
  return {nodes,owners};
}
export function inside(points:Point[],x:number,z:number){
  let odd=false;
  points.forEach(([ax,az],i)=>{
    const [,bz]=points[(i+1)%points.length]!;
    if((az>z*1000)!==(bz>z*1000)&&ax>x*1000)odd=!odd;
  });
  return odd;
}
export function outline(l:Level){
  const {nodes,owners}=graph(l);
  if(!nodes.size||[...nodes.values()].some(v=>v.length<2))throw Error("请将墙体首尾闭合");
  for(const [key,adj] of nodes){
    const [x,z]=key.split(",").map(Number);
    const angle=([a,b]:Point)=>Math.atan2(b-z!,a-x!);
    adj.sort((a,b)=>angle(a)-angle(b));
  }
  const visited=new Set<string>(),outside:Point[][]=[];
  const rooms:{points:Point[];area:number;anchor:Point;use:string;boundary:string}[]=[];
  // Walk each directed edge once, keeping the face on the right in screen X/Z.
  for(const [key,adj] of nodes)for(const dest of adj){
    let a=key,b=dest;
    if(visited.has(a+"/"+b))continue;
    const points:Point[]=[],seen=new Set<string>(),sides=new Set<string>();
    let twice=0;
    do{
      if(seen.has(a))throw Error("墙体交叉形成悬边或仅角点相连");
      sides.add(owners.get(a+"/"+b)!);
      seen.add(a);visited.add(a+"/"+b);
      const p=a.split(",").map(Number) as Point;
      points.push(p);twice+=p[0]*b[1]-p[1]*b[0];
      const next=nodes.get(b.join())!;
      const index=next.findIndex(v=>v.join()===a);
      a=b.join();b=next[(index+next.length-1)%next.length]!;
    }while(a!==key||b.join()!==dest.join());
    if(twice<0){outside.push(points);continue;}
    const sorted=points.slice().sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
    const [x,z]=sorted[0]!;
    const anchor:Point=[x+250,z+250];
    const uses=l.uses?.filter(u=>inside(points,u.at[0]/1000,u.at[1]/1000))??[];
    rooms.push({points,boundary:[...sides].sort().join(","),area:twice/2e6,anchor,use:uses.length>1?"待确认":uses[0]?.use??""});
  }
  if(outside.length!==1||!rooms.length)throw Error("请将房间连接为一栋建筑");
  return {points:outside[0]!,rooms,area:rooms.reduce((n,r)=>n+r.area,0)};
}
