export type RenderQuality = "auto" | "balanced" | "hd";
export const QUALITY_LABEL:Record<RenderQuality,string>={auto:"自动",balanced:"精细",hd:"高清"};
const STORAGE_KEY="y2-office-render-quality-v1";
export function readRenderQuality():RenderQuality {
  try{const v=window.localStorage.getItem(STORAGE_KEY);return v==="balanced"||v==="hd"?v:"auto";}catch{return "auto";}
}
export function saveRenderQuality(mode:RenderQuality){try{window.localStorage.setItem(STORAGE_KEY,mode);}catch{/* storage unavailable */}}
/** Read only the driver-reported default framebuffer state, never a
 * requested antialias flag or the application's offscreen targets. */
export type NativeAAInfo = {antialias:boolean|null;samples:number|null};
export function readNativeAA(gl:Pick<WebGLRenderingContext,"getContextAttributes"|"getParameter"|"FRAMEBUFFER_BINDING"|"SAMPLES">):NativeAAInfo {
  let antialias:boolean|null=null,samples:number|null=null;
  try{const value=gl.getContextAttributes()?.antialias;if(typeof value==="boolean")antialias=value;}catch{/* context unavailable */}
  try{
    if(gl.getParameter(gl.FRAMEBUFFER_BINDING)===null){
      const value=gl.getParameter(gl.SAMPLES);
      if(typeof value==="number"&&Number.isInteger(value)&&value>=0)samples=value;
    }
  }catch{/* context unavailable */}
  return {antialias,samples};
}
export const hasNativeMsaa=(aa:NativeAAInfo|undefined)=>aa?.antialias===true&&aa.samples!==null&&aa.samples>=2;
export const knownNoMsaa=(aa:NativeAAInfo|undefined)=>!!aa&&(aa.antialias===false||(aa.samples!==null&&aa.samples<2));
export function alphaCoverageAllowed(aa:NativeAAInfo,material:{transparent:boolean;alphaTest:number;depthWrite:boolean}) {
  return hasNativeMsaa(aa)&&!material.transparent&&material.depthWrite&&material.alphaTest>0&&material.alphaTest<1;
}
/** Backing pixels per real display pixel, not just CSS DPR. The browser
 * downsamples an oversized canvas at its normal display size. */
export function aaDisplaySampling(aa:NativeAAInfo,width:number,height:number,cssWidth:number,cssHeight:number,dpr:number) {
  const factor=Math.min(width/Math.max(1,cssWidth*(dpr||1)),height/Math.max(1,cssHeight*(dpr||1)));
  const superSampling=factor>1.01;
  const mode=hasNativeMsaa(aa)?(superSampling?"native-msaa+supersample":"native-msaa"):
    superSampling?"supersample":knownNoMsaa(aa)?"no-msaa":"unknown";
  return {factor,superSampling,mode};
}
/** Bounded drawing buffer. Manual tiers are opt-in, respect real DPR and
 * GPU renderbuffer size, and may use more pixels than the auto software tier. */
export function qualityProfile(width:number,height:number,dpr:number,software:boolean,cap:number,
  mode:RenderQuality="auto",maxDimension=8192,nativeAA?:NativeAAInfo) {
  const phone=width<820;
  const pixelBudget=mode==="auto"?(software?(phone?450_000:700_000):phone?1_500_000:2_300_000):
    mode==="balanced"?(phone?1_200_000:2_000_000):(phone?1_500_000:2_600_000);
  let ceiling=mode==="auto"?(software?(phone?1.12:.85):phone?1.75:cap):mode==="balanced"?1.5:2;
  let requested=dpr||1;
  // Explicit HD may oversample a low-density desktop even with native
  // MSAA. Missing native MSAA on mobile gets a small additional allowance
  // only in HD; all of the original pixel/dimension caps still apply.
  if(mode==="hd"){
    if(!phone&&requested<=1.25)requested=Math.min(1.5,requested*1.25);
    if(phone&&knownNoMsaa(nativeAA)){ceiling=2.15;requested*=1.1;}
  }
  const ratio=Math.min(requested,ceiling,Math.sqrt(pixelBudget/Math.max(1,width*height)),maxDimension/Math.max(1,width,height));
  const minRatio=mode==="auto"?Math.min(ratio,phone?1:software?.6:.85):ratio;
  return {phone,mode,ratio,shadows:!software&&!phone&&mode!=="hd",minRatio,targetMs:software?66.67:phone?33.33:16.67};
}
/** HD deliberately holds its chosen resolution. Six truly slow completed-frame
 * intervals in succession imply a practically unusable view; return to auto.
 * Do not react to isolated shader compilation or a backgrounded tab. */
export function slowManualFrames(previous:number,frameMs:number):number {
  return frameMs>750?previous+1:0;
}
export function textureAnisotropy(mode:RenderQuality,software:boolean,phone:boolean,max:number) {
  const desired=mode==="hd"?8:mode==="balanced"?4:software?2:phone?4:8;
  return Math.max(1,Math.min(max,desired));
}
