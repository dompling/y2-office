/** Optional bounded CPU/asset profiler. Render submission is not GPU time;
 * renderer geometry/texture counts are not GPU bytes. No device identity or
 * conversation data is recorded. No animation timing is changed. */
const FRAME_PHASES = ["simulation", "cameraQuality", "submit", "overlays", "cpuTotal"] as const;
type FramePhase = typeof FRAME_PHASES[number];
type FrameDurations = Record<FramePhase, number>;
type Percentiles = { count:number; p50:number; p95:number; max:number };
const WINDOW = 120;
class Ring {
  private values:number[]=[];
  private cursor=0;
  push(value:number){
    if(!Number.isFinite(value)||value<0)return;
    if(this.values.length<WINDOW)this.values.push(value);
    else {this.values[this.cursor]=value;this.cursor=(this.cursor+1)%WINDOW;}
  }
  summary():Percentiles {
    const sorted=[...this.values].sort((a,b)=>a-b);
    const at=(p:number)=>Math.round((sorted[Math.floor((sorted.length-1)*p)]??0)*100)/100;
    return {count:sorted.length,p50:at(.5),p95:at(.95),max:at(1)};
  }
}
export function gamePerfEnabled(search:string) {
  return new URLSearchParams(search).get("y2Perf")==="1";
}
export class PerformanceProbe {
  private readonly frameIntervals = new Ring();
  private readonly phases = new Map<FramePhase,Ring>(FRAME_PHASES.map(k=>[k,new Ring()]));
  private readonly milestones:Record<string,number>={};
  private readonly assets:Record<string,number|string|boolean>={};
  private frames=0;
  constructor(readonly enabled:boolean,private readonly start=performance.now()){}
  mark(name:string,now=performance.now()){
    if(this.enabled&&!(name in this.milestones))this.milestones[name]=Math.round(Math.max(0,now-this.start)*100)/100;
  }
  asset(name:string,value:number|string|boolean){if(this.enabled)this.assets[name]=value;}
  /** Observe frame intervals, but instrument CPU phases only once per 8 frames. */
  sampleFrame(interval:number){
    if(!this.enabled)return false;
    this.frameIntervals.push(interval);
    return ++this.frames%8===0;
  }
  record(phases:FrameDurations){
    if(!this.enabled)return;
    for(const phase of FRAME_PHASES)this.phases.get(phase)!.push(phases[phase]);
  }
  snapshot(extra:{
    worldActive:boolean; stagedWorld:boolean; activeWorldHeld:boolean;
    calls:number;triangles:number;geometries:number;textures:number;
    bufferWidth:number;bufferHeight:number;cacheBytes:number;cacheLeases:number;pinnedBytes:number;
    preflightMs?:number;
  }){
    if(!this.enabled)return undefined;
    return {version:1,clock:"performance.now CPU wall time; not GPU timer or VRAM bytes",
      sampling:"1/8 CPU frames, bounded 120 samples per series",
      milestones:{...this.milestones},assets:{...this.assets},frameIntervalMs:this.frameIntervals.summary(),
      cpuMs:Object.fromEntries(FRAME_PHASES.map(k=>[k,this.phases.get(k)!.summary()])),...extra};
  }
}
