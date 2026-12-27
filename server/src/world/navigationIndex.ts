/** Conservative spatial indexes for the static, authored navigation
 * geometry. Narrow-phase collision tests, seat exemptions, A* tie order
 * and connected-component membership remain authoritative. */
export type Bounds2D={floor:number;x0:number;x1:number;z0:number;z1:number};
type Work={queries:number;examined:number;referenceCandidates:number};
const work=():Work=>({queries:0,examined:0,referenceCandidates:0});
const coord=(x:number,cell:number)=>Math.floor(x/cell);
const key=(i:number,j:number)=>i+","+j;
type BoundsFloor<T>={all:T[];large:T[];cells:Map<string,T[]>};
const EMPTY:readonly never[]=[];
// Current body/navigation/seat queries use radii <= .36m. Build one
// conservative candidate list per cell for that common case. Larger or
// non-finite query radii fall back to all same-floor objects.
const CELL_QUERY_RADIUS=.4;
export class FloorBoundsIndex<T>{
  private readonly floors=new Map<number,BoundsFloor<T>>();
  private readonly stats=work();
  constructor(entries:readonly T[],bounds:(item:T)=>Bounds2D,private readonly cell=1.5,private readonly measured=false){
    if(!Number.isFinite(cell)||cell<=0)throw new Error("Invalid navigation index cell");
    for(const item of entries){
      const b=bounds(item);let f=this.floors.get(b.floor);
      if(!f){f={all:[],large:[],cells:new Map()};this.floors.set(b.floor,f);}
      f.all.push(item);
      const i0=coord(b.x0-CELL_QUERY_RADIUS,cell),i1=coord(b.x1+CELL_QUERY_RADIUS,cell),j0=coord(b.z0-CELL_QUERY_RADIUS,cell),j1=coord(b.z1+CELL_QUERY_RADIUS,cell);
      if(![i0,i1,j0,j1].every(Number.isSafeInteger)||i1<i0||j1<j0||(i1-i0+1)*(j1-j0+1)>4096){f.large.push(item);continue;}
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
        const k=key(i,j),list=f.cells.get(k)??[];list.push(item);f.cells.set(k,list);
      }
    }
  }
  query(floor:number,x:number,z:number,r:number):readonly T[]{
    const f=this.floors.get(floor);if(!f)return EMPTY;
    const i=coord(x,this.cell),j=coord(z,this.cell);
    // Exceptional huge bounds keep the original order via the full-list
    // path. Normal repeated collision probes allocate no candidate arrays.
    const candidates=r<=CELL_QUERY_RADIUS&&Number.isFinite(r)&&Number.isSafeInteger(i)&&Number.isSafeInteger(j)&&f.large.length===0
      ?f.cells.get(key(i,j))??EMPTY:f.all;
    if(this.measured){this.stats.queries++;this.stats.examined+=candidates.length;this.stats.referenceCandidates+=f.all.length;}
    return candidates;
  }
  snapshot(){return {...this.stats};}
}
export type IndexedNavPoint={index:number;floor:number;x:number;y:number;z:number};
type Bucket={points:IndexedNavPoint[];x0:number;x1:number;y0:number;y1:number;z0:number;z1:number};
type PointFloor={buckets:Bucket[];size:number};
const intervalDistance=(x:number,lo:number,hi:number)=>x<lo?lo-x:x>hi?x-hi:0;
const score=(x:number,y:number,z:number,p:IndexedNavPoint)=>(p.x-x)**2+(p.z-z)**2+(p.y-y)**2*4;
const order=(a:[number,number],b:[number,number])=>a[0]-b[0]||a[1]-b[1];
/** Exact top-k by the original squared metric and ascending input index on
 * ties. Bucket AABB distance is a lower bound, never a heuristic that can
 * discard a better candidate (including the stairs' weighted Y). */
export class NearestNavIndex{
  private readonly floors=new Map<number,PointFloor>();
  private readonly stats=work();
  constructor(points:readonly IndexedNavPoint[],cell=1.04,private readonly measured=false){
    if(!Number.isFinite(cell)||cell<=0)throw new Error("Invalid navigation point cell");
    const maps=new Map<number,Map<string,Bucket>>();
    for(const p of points){
      let m=maps.get(p.floor);if(!m){m=new Map();maps.set(p.floor,m);}
      const k=key(coord(p.x,cell),coord(p.z,cell));let b=m.get(k);
      if(!b){b={points:[],x0:p.x,x1:p.x,y0:p.y,y1:p.y,z0:p.z,z1:p.z};m.set(k,b);}
      b.points.push(p);b.x0=Math.min(b.x0,p.x);b.x1=Math.max(b.x1,p.x);b.y0=Math.min(b.y0,p.y);b.y1=Math.max(b.y1,p.y);b.z0=Math.min(b.z0,p.z);b.z1=Math.max(b.z1,p.z);
    }
    for(const [floor,b] of maps){const buckets=[...b.values()];this.floors.set(floor,{buckets,size:buckets.reduce((n,c)=>n+c.points.length,0)});}
  }
  nearest(x:number,y:number,z:number,floor:number,count=100):[number,number][]{
    const f=this.floors.get(floor);if(!f||count<=0)return [];
    const ordered=f.buckets.map(b=>({b,d:intervalDistance(x,b.x0,b.x1)**2+intervalDistance(z,b.z0,b.z1)**2+intervalDistance(y,b.y0,b.y1)**2*4})).sort((a,b)=>a.d-b.d);
    let result:[number,number][]=[],examined=0;
    for(const {b,d} of ordered){
      // A tiny conservative epsilon avoids discarding tied candidates
      // due to intermediate floating-point rounding of the lower bound.
      if(result.length>=count&&d>result[count-1]![0]+1e-10)break;
      for(const p of b.points)result.push([score(x,y,z,p),p.index]);
      examined+=b.points.length;
      result.sort(order);if(result.length>count)result.length=count;
    }
    if(this.measured){this.stats.queries++;this.stats.examined+=examined;this.stats.referenceCandidates+=f.size;}
    return result;
  }
  snapshot(){return {...this.stats};}
}
