// Original, deterministic synthesized background. No music downloads or samples.
export const CARDROOM_LOOP_RATE=24000;
export const CARDROOM_MUSIC_GAIN=.32;
export const CARDROOM_MUSIC_PREF="y2-cardroom-music-v1";
export type MusicState="idle"|"ready"|"playing"|"muted"|"blocked";
let loop:Float32Array|undefined;
export function makeCardroomLoop():Float32Array{
 if(loop)return loop;
 const rate=CARDROOM_LOOP_RATE,beat=.78,length=Math.round(16*beat*rate),a=new Float32Array(length);
 // Gentle original four-chord lounge texture; sparse independent voices, no borrowed tune.
 const harmony=[[50,57,64,66,73],[47,54,61,62,69],[43,55,59,62,66],[45,55,59,64,69]];
 function note(midi:number,at:number,duration:number,volume:number,soft=false){
  const hz=440*2**((midi-69)/12),start=Math.round(at*rate),total=Math.min(length-start,Math.round(duration*rate));
  for(let i=0;i<total;i++){const t=i/rate,p=2*Math.PI*hz*t,env=Math.min(1,t/.022)*Math.max(0,1-i/total)**2*Math.exp(-t*(soft?1.7:3));a[start+i]=(a[start+i]??0)+volume*env*(Math.sin(p)+.19*Math.sin(2*p+.12*Math.sin(p))+.055*Math.sin(3*p));}
 }
 harmony.forEach((h,b)=>{const base=b*4*beat;note(h[0]!,base,2.6*beat,.25,true);note(h[1]!,base+2*beat,1.6*beat,.16,true);
  [0,.75,1.5,2.5,3.25].forEach((p,i)=>note(h[2+(i+b)%3]!,base+p*beat,1.1*beat,.19));
  note(h[2]!-12,base,1.7*beat,.105,true);
 });
 let seed=197603;
 for(let k=0;k<16;k++){const start=Math.round((k+.5)*beat*rate);let s=0;for(let i=0;i<rate*.115&&start+i<length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const n=seed/2147483648-1;s=.8*s+.2*n;a[start+i]=(a[start+i]??0)+.024*(n-s)*Math.exp(-i/(rate*.034));}}
 const edge=Math.round(rate*.025);let peak=0;for(let i=0;i<length;i++){a[i]=(a[i]??0)*Math.min(1,i/edge,(length-1-i)/edge);peak=Math.max(peak,Math.abs(a[i]!));}for(let i=0;i<length;i++)a[i]=(a[i]??0)*.57/Math.max(.57,peak);
 a[0]=0;a[length-1]=0;return loop=a;
}
function nativeContext():AudioContext{
 const C=globalThis.AudioContext??(globalThis as typeof globalThis&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
 if(!C)throw Error("音频不可用");return new C();
}
export class CardroomMusic{
 state:MusicState="idle";
 private ctx:AudioContext|null=null;
 private source:AudioBufferSourceNode|null=null;
 private gain:GainNode|null=null;
 private round:string|null=null;
 private enabled=true;
 private hidden=false;
 constructor(private factory:()=>AudioContext=nativeContext,private change:(state:MusicState)=>void=()=>{}){}
 private setState(s:MusicState){if(this.state!==s){this.state=s;this.change(s);}}
 // Must run directly in a trusted start/toggle gesture, before the asynchronous RPC.
 unlock(){
  if(!this.enabled||this.hidden)return;
  try{const ctx=this.ctx??(this.ctx=this.factory());ctx.onstatechange=()=>{if(this.ctx===ctx)this.sync();};if(ctx.state==="running"){this.sync();return;}
   void ctx.resume().then(()=>{if(this.ctx===ctx)this.sync();}).catch(()=>{if(this.ctx===ctx){this.close();this.sync();}});
  }catch{this.close();this.sync();}
 }
 setRound(id:string|null){if(id===this.round)return;const prior=this.round;this.round=id;
  if(prior){this.close();}this.sync();}
 setEnabled(enabled:boolean){this.enabled=enabled;if(!enabled)this.close();this.sync();}
 setHidden(hidden:boolean){this.hidden=hidden;this.sync();}
 releasePrime(){if(!this.round){this.close();this.sync();}}
 private stop(){const source=this.source,gain=this.gain;this.source=null;this.gain=null;
  if(source){try{source.stop();}catch{}try{source.disconnect();}catch{}}if(gain)try{gain.disconnect();}catch{}}
 private close(){this.stop();const c=this.ctx;this.ctx=null;if(c&&c.state!=="closed")try{void c.close().catch(()=>{});}catch{}}
 private sync(){
  if(!this.enabled){this.stop();this.setState("muted");return;}
  if(!this.round||this.hidden){this.stop();this.setState(this.ctx?.state==="running"?"ready":"idle");return;}
  const c=this.ctx;if(!c||c.state!=="running"){this.stop();this.setState("blocked");return;}
  if(this.source){this.setState("playing");return;}
  try{const pcm=makeCardroomLoop(),b=c.createBuffer(1,pcm.length,CARDROOM_LOOP_RATE);b.copyToChannel(pcm,0);
   const src=c.createBufferSource(),g=c.createGain();this.source=src;this.gain=g;src.buffer=b;src.loop=true;src.connect(g);g.connect(c.destination);g.gain.setValueAtTime(0,c.currentTime);g.gain.linearRampToValueAtTime(CARDROOM_MUSIC_GAIN,c.currentTime+.08);src.start();this.setState("playing");
  }catch{this.close();this.setState("blocked");}
 }
 dispose(){this.round=null;this.close();this.setState(this.enabled?"idle":"muted");}
}
