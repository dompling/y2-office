import {PluginRegistry,type AssetPlugin,type AssetResource,type PluginDependencyVersion,type PluginKind,MiB} from "./types";
import {sameOriginUrl} from "./assetRuntime";
import type {ModelObject} from "../maps/sceneObjects";
export const CONTENT_SCHEMA_VERSION=2;
export const CONTENT_ENGINE_VERSION=1;
const capabilities=new Set(["asset.glb","asset.jpeg","map.building","map.physics","map.navigation","map.hotspots","map.two-floor","scene-object.model","character.rig","character.animation","portrait.svg"]);
const kinds=new Set<PluginKind>(["map","character","scene-object","portrait"]);
type RecordData=Record<string,unknown>;
export interface ContentPackPolicy {
 pageHref:string;baseHref?:string;
 /** Builder-owned binding table; data cannot import code or files. */
 assetUrls?:ReadonlyMap<string,string>;
}
export interface RegisteredContentPack {plugin:AssetPlugin;model?:ModelObject}
function record(v:unknown,label:string):RecordData{
 if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Invalid "+label);
 return v as RecordData;
}
function fields(v:RecordData,allowed:readonly string[],label:string){
 if(Object.keys(v).some(k=>!allowed.includes(k)))throw Error("Unknown "+label+" field");
}
function text(v:unknown,label:string,max=160){
 if(typeof v!=="string"||!v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error("Invalid "+label);
 return v;
}
function id(v:unknown,label:string){
 const s=text(v,label,128);
 if(!/^[a-z0-9][a-z0-9_.\/-]*$/.test(s)||s.split("/").some(p=>!p||p==="."||p===".."))throw Error("Invalid "+label);
 return s;
}
function int(v:unknown,label:string,max=Number.MAX_SAFE_INTEGER){
 if(typeof v!=="number"||!Number.isSafeInteger(v)||v<1||v>max)throw Error("Invalid "+label);
 return v;
}
function array(v:unknown,label:string,max:number){
 if(!Array.isArray(v)||v.length>max)throw Error("Invalid "+label);
 return v as unknown[];
}
function range(raw:unknown,label:string){
 const o=record(raw,label);fields(o,["min","max"],label);
 const min=int(o.min,label+" minimum"),max=int(o.max,label+" maximum");
 if(max<min)throw Error("Invalid "+label+" range");
 return {min,max};
}
function bounded(v:unknown,label:string,min:number,max:number){
 if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)throw Error("Invalid "+label);
 return v;
}
function parseOne(raw:unknown,policy:ContentPackPolicy):RegisteredContentPack{
 const o=record(raw,"content pack");fields(o,["schemaVersion","engine","id","version","kind","label","requiredCapabilities","dependencies","assets","credits","model"],"content pack");
 if(o.schemaVersion!==CONTENT_SCHEMA_VERSION)throw Error("Unsupported content pack schema version");
 const engine=range(o.engine,"engine version");
 if(CONTENT_ENGINE_VERSION<engine.min||CONTENT_ENGINE_VERSION>engine.max)throw Error("Incompatible content pack engine version");
 const kind=text(o.kind,"plugin kind") as PluginKind;
 if(!kinds.has(kind))throw Error("Unsupported plugin kind");
 const pluginId=id(o.id,"plugin id"),version=int(o.version,"plugin version"),label=text(o.label,"plugin label");
 const caps=array(o.requiredCapabilities,"required capabilities",24).map(c=>text(c,"capability"));
 if(new Set(caps).size!==caps.length||caps.some(c=>!capabilities.has(c)))throw Error("Unsupported or duplicate required capability");
 const dependencies=array(o.dependencies,"dependencies",32).map(v=>{
  const d=record(v,"dependency");fields(d,["id","minVersion","maxVersion"],"dependency");
  const dep:PluginDependencyVersion={id:id(d.id,"dependency id"),minVersion:int(d.minVersion,"dependency minimum"),maxVersion:int(d.maxVersion,"dependency maximum")};
  if(dep.maxVersion<dep.minVersion||dep.id===pluginId)throw Error("Invalid dependency version range");
  return dep;
 });
 if(new Set(dependencies.map(d=>d.id)).size!==dependencies.length)throw Error("Duplicate dependencies");
 const assets:AssetResource[]=array(o.assets,"assets",64).map(v=>{
  const a=record(v,"asset");fields(a,["id","version","kind","url","assetKey","sha256","maxTransferBytes","maxDecodedBytes","required"],"asset");
  const k=a.kind;
  if(k!=="glb"&&k!=="texture")throw Error("Unsupported content asset kind");
  if(!caps.includes(k==="glb"?"asset.glb":"asset.jpeg"))throw Error("Missing content asset capability");
  if((a.url===undefined)===(a.assetKey===undefined))throw Error("Specify exactly one asset URL or builder key");
  const rawUrl=a.url!==undefined?text(a.url,"asset URL",2048):policy.assetUrls?.get(id(a.assetKey,"asset binding"));
  if(!rawUrl)throw Error("Missing builder asset binding");
  const sha256=text(a.sha256,"asset SHA-256",64);
  if(!/^[0-9a-f]{64}$/.test(sha256))throw Error("Invalid asset SHA-256");
  if(typeof a.required!=="boolean")throw Error("Invalid required asset flag");
  return {id:id(a.id,"asset id"),version:int(a.version,"asset version"),kind:k,
   url:sameOriginUrl(rawUrl,policy.pageHref,policy.baseHref??policy.pageHref).href,sha256,
   maxTransferBytes:int(a.maxTransferBytes,"transfer budget",25*MiB),maxDecodedBytes:int(a.maxDecodedBytes,"decoded budget",64*MiB),required:a.required};
 });
 if(new Set(assets.map(a=>a.id)).size!==assets.length)throw Error("Duplicate content asset");
 if(assets.reduce((n,a)=>n+a.maxTransferBytes,0)>25*MiB||assets.reduce((n,a)=>n+a.maxDecodedBytes,0)>64*MiB)
  throw Error("Combined content pack byte budget exceeded; split into dependent packs");
 if(kind==="map"&&(!["map.building","map.physics","map.navigation"].every(c=>caps.includes(c))||!assets.some(a=>a.kind==="glb"&&a.required)))
  throw Error("Map content metadata requires building, physics, navigation capabilities and a required GLB");
 const credits=array(o.credits,"credits",24).map(c=>text(c,"credit",1024));
 if(!credits.length)throw Error("Content pack requires provenance credits");
 let model:ModelObject|undefined;
 if(kind==="scene-object"){
  if(!caps.includes("scene-object.model"))throw Error("Missing model capability");
  const m=record(o.model,"model placement");fields(m,["id","asset","floor","x","y","z","yaw","scale","hotspot"],"model placement");
  const asset=assets.find(a=>a.id===m.asset);
  if(!asset||asset.kind!=="glb"||!asset.required)throw Error("Model must reference a required local GLB");
  const floor=bounded(m.floor,"model floor",0,1);
  if(!Number.isInteger(floor))throw Error("Invalid model floor");
  const hotspot=m.hotspot===undefined?undefined:text(m.hotspot,"hotspot");
  if(hotspot&&!/^(tasks|announcements|meeting|coffee|sofa|music|portal|boss|desk:[0-9]{1,2})$/.test(hotspot))throw Error("Unsupported model hotspot");
  model={kind:"model",id:id(m.id,"model id"),asset,floor,x:bounded(m.x,"model x",-1000,1000),y:bounded(m.y,"model y",-1000,1000),z:bounded(m.z,"model z",-1000,1000),
   yaw:m.yaw===undefined?undefined:bounded(m.yaw,"model yaw",-Math.PI*2,Math.PI*2),scale:m.scale===undefined?undefined:bounded(m.scale,"model scale",.01,10),hotspot};
 }else if(o.model!==undefined)throw Error("Model placement only supported by scene-object packs");
 const plugin:AssetPlugin={id:pluginId,version,kind,label,capabilities:caps,dependencies:dependencies.map(d=>d.id),dependencyVersions:dependencies,assets,credits,
  contentContract:{schemaVersion:2,engineMin:engine.min,engineMax:engine.max,requiredCapabilities:caps}};
 // A registered pack is a validated immutable snapshot. Subsequent
 // user-side editing must register another version, never change a pin
 // on a live resource or mutate a dependency behind the registry.
 for(const a of assets)Object.freeze(a);
 for(const d of dependencies)Object.freeze(d);
 Object.freeze(assets);Object.freeze(caps);Object.freeze(credits);
 Object.freeze(plugin.dependencies);Object.freeze(dependencies);Object.freeze(plugin.contentContract);Object.freeze(plugin);
 if(model)Object.freeze(model);
 return Object.freeze({plugin,model});
}
/** Validate arbitrary JSON as bounded data only. Stage the full dependency
 * graph in a separate registry before making any registration visible. */
export function registerContentPacksJson(json:string,registry:PluginRegistry,policy:ContentPackPolicy):RegisteredContentPack[]{
 if(typeof json!=="string"||json.length>256*1024)throw Error("Content pack JSON exceeds budget");
 const data:unknown=JSON.parse(json);
 const rows=Array.isArray(data)?array(data,"content pack batch",32):[data];
 if(!rows.length)throw Error("Empty content pack batch");
 const packs=rows.map(r=>parseOne(r,policy));
 const staging=new PluginRegistry();
 for(const p of registry.list())staging.register(p);
 for(const p of packs)staging.register(p.plugin);
 staging.validateDependencies();
 for(const p of packs)registry.register(p.plugin);
 return packs;
}
