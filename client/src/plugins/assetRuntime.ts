import { compiledAsset, type AssetResource } from "./types";
import {persistentAssetKey,readPersistentAsset,writePersistentAsset,removePersistentAsset} from "./persistentAssetCache";

export type AssetPhase = "queued" | "fetching" | "decoding" | "ready" | "failed" | "cancelled";
export interface AssetAddressAttempt {
  round: number;
  transport: "http" | "bundle-module";
  address: string;
  sources: readonly string[];
  outcome: "success" | "failure";
  reason?: string;
}
export interface AssetStatus {
  id: string;
  phase: AssetPhase;
  attempt: number;
  loaded: number;
  total: number;
  error?: string;
  cacheHit?: boolean;
  cacheSource?:"memory"|"persistent";
  /** Actual readable HTTP response body bytes. Header totals are only
   * comparable to that stream on same-origin, unencoded responses.
   * Lazy JS-module imports cannot expose in-flight transfer bytes. */
  transfer?: {kind:"http"|"module";loaded:number;total:number|null;elapsedMs:number};
  addressAttempts?: readonly AssetAddressAttempt[];
}
type Notify = (status: AssetStatus) => void;
type Job = { priority: number; sequence: number; run: () => void; reject: (e: unknown) => void };
const abortError = () => new DOMException("Asset session closed", "AbortError");
const cache = new Map<string, ArrayBuffer>();
const references=new Map<string,number>();
const CACHE_BUDGET = 24 * 1024 * 1024;
let cacheBytes = 0;
// All callers use a validated, resolved absolute URL. The raw relative
// manifest string is not a cache identity: document base can change.
type CompiledDeliveryLoader=()=>Promise<{base64:string;sha256:string}>;
// Registration is performed by the build-generated application bootstrap;
// untrusted declarative resources have neither this exact import nor the
// compiled provenance Symbol. No fetch URL is taken from a JSON manifest.
type CompiledDelivery={load:CompiledDeliveryLoader;source:string;sha256?:string;packageBytes?:number};
const compiledDeliveries=new Map<string,CompiledDelivery>();
export function registerCompiledDelivery(url:string,loader:CompiledDeliveryLoader,sourceName?:string,sha256?:string,packageBytes?:number){
  // The original source name is generated from the real static import.
  // A private SDK may emit a signed URL or another transport string. Do
  // not make the entire app fail to initialize just because its import
  // cannot be normalized into the conventional ./assets/ shape.
  const source=sourceName??COMPILED_ASSET.exec(compiledDeliveryPath(url)??"")?.[1];
  if(typeof url!=="string"||!url||!source||!/^[-A-Za-z0-9._]+\.(?:glb\.gz|jpg)$/i.test(source)||
      typeof loader!=="function"||compiledDeliveries.has(url)||
      sha256!==undefined&&!/^[0-9a-f]{64}$/.test(sha256)||
      packageBytes!==undefined&&(!Number.isSafeInteger(packageBytes)||packageBytes<=0||packageBytes>25*1024*1024))
    throw new Error("Invalid or duplicate compiled delivery registration");
  compiledDeliveries.set(url,{load:loader,source,sha256,packageBytes});
}
type AddressCandidate={url:string;sources:string[]};
type ResolvedResource=AssetResource & {readonly candidates:readonly AddressCandidate[];readonly compiled:boolean;readonly delivery?:CompiledDelivery;readonly contentDiskIdentity?:string};
/** The build's source-package bytes (gzip GLB or JPEG), not HTTP Content-Encoding,
 * decoded GLB size, or the size of the generated JS fallback module. */
export function compiledPackageBytes(r:AssetResource):number|undefined {
  return r[compiledAsset]===true?compiledDeliveries.get(r.url)?.packageBytes:undefined;
}
const cacheKey=(r:ResolvedResource)=>JSON.stringify([r.id,r.version,r.kind,r.candidates.map(c=>c.url),r.compiled,r.delivery?r.url:null,r.sha256??null]);
function forget(key: string) {
  const prior = cache.get(key);
  if (prior) cacheBytes -= prior.byteLength;
  cache.delete(key);
}
function retain(key: string, bytes: ArrayBuffer) {
  if (bytes.byteLength > CACHE_BUDGET) return;
  forget(key);
  cache.set(key, bytes);
  cacheBytes += bytes.byteLength;
  while (cacheBytes > CACHE_BUDGET) {
    const first=[...cache.keys()].find(k=>!(references.get(k)??0));
    if(first===undefined){forget(key);break;}
    forget(first);
  }
}
export function assetCacheStats() { return { entries: cache.size, bytes: cacheBytes,
  leases:[...references.values()].reduce((a,b)=>a+b,0),
  pinnedBytes:[...cache.entries()].filter(([k])=>(references.get(k)??0)>0).reduce((n,[,b])=>n+b.byteLength,0) }; }
export interface AssetLease<T>{
  value:T;release:()=>void;
  /** Transfer the exact canonical byte pin without resolving a URL again. */
  transferTo:(target:AssetSession)=>AssetLease<T>;
}
export function clearAssetCache() { cache.clear(); cacheBytes = 0; }

/** Resolve as a browser resource URL, but accept only unambiguous same-
 * origin HTTP(S). document.baseURI is the normal browser base (including
 * a same-origin Muse subpath); a different-origin base must fail closed
 * for relative resources. A URL is resolved exactly once per acquisition.
 *
 * allowBaseOrigin is for compiled-in bundle assets only ("./assets/…"
 * from the bundler): the Muse shell may serve the page itself from a
 * different origin — or a non-HTTP document (srcdoc/custom scheme) —
 * while document.baseURI points at the gateway that actually serves
 * the bundle and its assets, which is where the browser resolves the
 * script, styles and images from. A relative compiled asset resolving
 * to that base origin is the same trust as the bundle itself, so it is
 * accepted; absolute URLs (data-driven content packs) still must match
 * the page origin exactly. On the owner's phone the strict check
 * rejected every asset pre-fetch (building and Mint rig alike) while
 * the audit's same-origin page passed, so the office never loaded. */
export function sameOriginUrl(raw: string, pageHref=globalThis.location.href,
  baseHref=typeof document!=="undefined"?document.baseURI:pageHref,
  options:{allowBaseOrigin?:boolean}={}): URL {
  const denied=()=>new Error("Asset URL must remain on the current origin");
  // Reject authority ambiguities and parser-discarded whitespace/control
  // characters instead of silently allowing them to be normalized.
  if(typeof raw!=="string"||!raw||/[\\\\\x00-\x20\x7f]/.test(raw)||raw.startsWith("//")||
      /%(?![0-9a-f]{2})/i.test(raw)||
      (/^[a-z][a-z0-9+.-]*:/i.test(raw)&&!/^https?:\/\/[^/]/i.test(raw)))throw denied();
  let page:URL,base:URL,resolved:URL;
  try{page=new URL(pageHref);base=new URL(baseHref);resolved=new URL(raw,baseHref);}catch{throw denied();}
  const relative=!/^[a-z][a-z0-9+.-]*:/i.test(raw);
  const pageOk=/^https?:$/.test(page.protocol)&&resolved.origin===page.origin;
  const baseOk=options.allowBaseOrigin===true&&relative&&COMPILED_ASSET.test(raw)&&
    /^https?:$/.test(base.protocol)&&resolved.origin===base.origin;
  if(!/^https?:$/.test(resolved.protocol)||(!pageOk&&!baseOk)||
      resolved.username||resolved.password||
      /%(?:0[0-9a-f]|1[0-9a-f]|7f|2f|5c)/i.test(resolved.pathname))throw denied();
  // Fragments are never part of a network fetch. Canonicalize cache/lease
  // identity to the actual request target; keep query bytes intact.
  resolved.hash="";
  return resolved;
}
/** Only the flat filenames emitted by the bundled application.
 * Root-relative and arbitrary absolute content URLs retain the
 * existing same-origin behavior. */
const COMPILED_ASSET=/^(?:\.\/)?assets\/([A-Za-z0-9][A-Za-z0-9._-]*)$/;
// SDK wrappers may emit a root-relative or absolute static import. Only
// the exact build-registered import gets to normalize this broader form.
function compiledDeliveryPath(raw:string):string|null{
  if(COMPILED_ASSET.test(raw))return raw;
  const root=/^\/assets\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(raw);
  if(root)return "./assets/"+root[1];
  const u=safeHttpAddress(raw);
  if(!u||u.search||u.hash)return null;
  const match=/\/assets\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(u.pathname);
  return match?"./assets/"+match[1]:null;
}

export type CompiledAddressContext={
  pageHref?:string;
  baseHref?:string;
  moduleHref?:string;
  effectiveOrigin?:string;
  secureContext?:boolean;
  /** Browser-observed app entry script, not a query parameter or referrer. */
  entryHref?:string;
  /** Optional absolute HTTP(S) directory of emitted assets, supplied by
   * trusted host HTML, not a downloadable manifest. */
  assetBaseHref?:string;
};

function safeHttpAddress(value:string|undefined,secure=false):URL|null{
  if(!value||/[\\\x00-\x20\x7f]/.test(value))return null;
  try{
    const u=new URL(value);
    if(!/^https?:$/.test(u.protocol)||secure&&u.protocol!=="https:"||u.username||u.password)return null;
    const host=u.hostname.toLowerCase().replace(/\.$/,"");
    // URL normalizes alternate IPv4 spellings (e.g. 127.1). A phone
    // cannot reach the build machine through its own loopback address.
    if(host==="localhost"||host.endsWith(".localhost")||host==="0.0.0.0"||
      /^127\./.test(host)||/^\[(?:::|::1|::ffff:(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0))\]$/.test(host))return null;
    if(/%(?:0[0-9a-f]|1[0-9a-f]|7f|2f|5c)/i.test(u.pathname))return null;
    u.hash="";
    return u;
  }catch{return null;}
}
function observedOrigin(href:string|undefined):string|undefined{
  try{
    if(!href||/[\\\x00-\x20\x7f]/.test(href))return;
    const u=new URL(href);
    // A blob URL retains its creator's actual origin, but cannot
    // itself be a base for resolving relative assets.
    const source=u.protocol==="blob:"?href.slice(5):href;
    if(!safeHttpAddress(source))return;
    return safeHttpAddress(u.origin)?.origin;
  }catch{return undefined;}
}
function directory(u:URL):URL{
  const result=new URL(u.href);result.search="";result.hash="";
  if(!result.pathname.endsWith("/"))result.pathname+="/";
  return result;
}
/** Pure address planning for trusted compiled imports. Candidates are
 * frozen before queue/cache acquisition. Only HTTP(S) origins observed
 * on this document, its application scripts or explicit host HTML
 * can extend the search. An opaque shell without such a source fails
 * closed. The actual fetch must still validate response bytes. */
export function compiledAssetUrls(raw:string,ctx:CompiledAddressContext):string[]{
  return compiledAssetPlan(raw,ctx).map(c=>c.url);
}
function compiledAssetPlan(raw:string,ctx:CompiledAddressContext,registeredImport?:string):AddressCandidate[]{
  const match=COMPILED_ASSET.exec(raw);
  if(!match)return [];
  const file=match[1]!,relative="./assets/"+file;
  const origin=observedOrigin(ctx.effectiveOrigin);
  const secure=ctx.secureContext===true||
    observedOrigin(ctx.pageHref)?.startsWith("https:")===true||origin?.startsWith("https:")===true||
    observedOrigin(ctx.moduleHref)?.startsWith("https:")===true;
  const out:AddressCandidate[]=[],origins=new Map<string,string[]>();
  const push=(u:URL|null,label:string)=>{
    if(!u)return;
    const safe=safeHttpAddress(u.href,secure);
    if(!safe)return;
    const present=out.find(c=>c.url===safe.href);
    if(present){if(!present.sources.includes(label))present.sources.push(label);}
    else out.push({url:safe.href,sources:[label]});
  };
  const from=(target:string,base:URL|null,label:string)=>{
    if(base)try{push(new URL(target,base),label);}catch{/* unsupported base */}
  };
  const originFrom=(href:string|undefined,label:string)=>{
    const value=observedOrigin(href);
    if(value&&safeHttpAddress(value,secure)){
      const labels=origins.get(value)??[];
      if(!labels.includes(label))labels.push(label);origins.set(value,labels);
    }
  };
  const base=safeHttpAddress(ctx.baseHref,secure),page=safeHttpAddress(ctx.pageHref,secure);
  // Relative-first; preserve every actual provenance label if the URLs
  // deduplicate. Do not pretend identical addresses are different retries.
  from(relative,base,"document base");
  const declared=safeHttpAddress(ctx.assetBaseHref,secure);
  if(declared)from(file,directory(declared),"host assets base");
  from(relative,page,"page");
  const scriptBase=(href:string|undefined,label:string)=>{
    const u=safeHttpAddress(href,secure);
    if(!u)return;
    const folder=new URL("./",u);
    from(folder.pathname.endsWith("/assets/")?file:relative,folder,label);
  };
  scriptBase(ctx.moduleHref,"module");scriptBase(ctx.entryHref,"entry");
  for(const [u,label] of [[base,"document mount"],[page,"page mount"]] as const){
    if(u&&!u.pathname.endsWith("/")&&!u.pathname.split("/").pop()?.includes("."))from(relative,directory(u),label);
  }
  for(const [href,label] of [[ctx.pageHref,"page"],[ctx.effectiveOrigin,"effective origin"],[ctx.baseHref,"document base"],
    [ctx.moduleHref,"module"],[ctx.entryHref,"entry"],[ctx.assetBaseHref,"host assets base"]] as const)originFrom(href,label);
  // An emitted absolute import is permitted only on a browser-observed
  // deployment origin. Registration alone does not authorize an origin.
  if(registeredImport){
    const emitted=safeHttpAddress(registeredImport,secure);
    if(emitted&&origins.has(emitted.origin))push(emitted,"registered emitted import");
    else if(registeredImport.startsWith("/assets/"))from(registeredImport,page,"registered root import");
  }
  for(const [o,labels] of origins)for(const label of labels)from(relative,safeHttpAddress(o+"/",secure),label+" origin fallback");
  return out;
}
function actualCompiledContext():CompiledAddressContext{
  const doc=typeof document==="undefined"?undefined:document;
  const loc=globalThis.location;
  const pageHref=loc?.href,baseHref=doc?.baseURI;
  let entryHref:string|undefined,assetBaseHref:string|undefined;
  // Never authorize network access from arbitrary referrers, parent
  // pages, query parameters, analytics scripts or downloaded manifests.
  // A marked entry is authored in index.html. An SDK that removes the
  // marker may still expose one primary module with an emitted filename.
  if(doc&&typeof doc.querySelectorAll==="function"){
    const scripts=Array.from(doc.querySelectorAll<HTMLScriptElement>("script[src]"));
    const marked=scripts.filter(el=>el.hasAttribute("data-y2-entry"));
    const modules=scripts.filter(el=>el.type==="module"&&
      /(?:\/assets\/[^/]+|\/(?:index|main|app)(?:[-.][A-Za-z0-9_-]+)?)\.m?js(?:[?#]|$)/i.test(el.src));
    entryHref=marked.length===1?marked[0]?.src:marked.length===0&&modules.length===1?modules[0]?.src:undefined;
    assetBaseHref=doc.querySelector<HTMLMetaElement>('meta[name="y2-compiled-assets-base"]')?.content||undefined;
  }
  return {pageHref,baseHref,moduleHref:import.meta.url,effectiveOrigin:globalThis.origin??loc?.origin,
    secureContext:globalThis.isSecureContext,entryHref,assetBaseHref};
}
/** Stable byte reuse is deliberately narrower than general delivery.
 * The trusted code already contains exactly these pinned bytes, not
 * arbitrary user/manifest data. Only an ordinary same-origin page with
 * unsigned same-origin resource candidates can ignore emitted build paths.
 * The complete page identity (including query) is kept in the eventual
 * digest, never stored as a raw URL. Opaque/blob views and cross-origin or
 * signed resource candidates keep the existing URL-bound disk key. */
export function compiledContentDiskIdentity(ctx:CompiledAddressContext,candidates:readonly string[],id:string,kind:string,source:string,sha256:string):string|undefined {
  const page=safeHttpAddress(ctx.pageHref,ctx.secureContext===true);
  if(!page||ctx.effectiveOrigin!==page.origin||!candidates.length||!/^[0-9a-f]{64}$/.test(sha256))return;
  if(candidates.some(raw=>{const url=safeHttpAddress(raw,ctx.secureContext===true);return !url||url.origin!==page.origin||!!url.search;}))return;
  return JSON.stringify(["y2-compiled-content-v2",page.href,id,kind,source,sha256]);
}
function addressLabel(value:string|undefined):string{
  if(!value)return "missing";
  try{const u=new URL(value);return /^https?:$/.test(u.protocol)?u.origin:u.protocol;}catch{return "invalid";}
}
function exactRegisteredAddress(raw:string,ctx:CompiledAddressContext):AddressCandidate[]{
  // Only the already-registered static import; never turn an arbitrary
  // parent/referrer/query parameter or signed foreign origin into trust.
  // Preserve a builder-supplied query only on the exact address; do not
  // copy it via alternative deployment roots.
  const secure=ctx.secureContext===true||[ctx.pageHref,ctx.effectiveOrigin,ctx.moduleHref].some(h=>observedOrigin(h)?.startsWith("https:"));
  if(!raw||/[\\\x00-\x20\x7f]/.test(raw)||raw.startsWith("//"))return [];
  const observed=new Set([ctx.pageHref,ctx.baseHref,ctx.moduleHref,ctx.entryHref,ctx.effectiveOrigin,ctx.assetBaseHref].map(observedOrigin).filter(Boolean));
  const candidate=safeHttpAddress(raw,secure);
  if(candidate&&observed.has(candidate.origin))return [{url:candidate.href,sources:["exact registered emitted import"]}];
  if(/^[a-z][a-z0-9+.-]*:/i.test(raw))return [];
  for(const href of [ctx.baseHref,ctx.pageHref]){
    const base=safeHttpAddress(href,secure);if(!base)continue;
    try{const u=safeHttpAddress(new URL(raw,base).href,secure);if(u&&observed.has(u.origin))return [{url:u.href,sources:["exact registered relative import"]}];}catch{/* unsupported */}
  }
  return [];
}
function candidateUrls(r:AssetResource,delivery?:CompiledDelivery):AddressCandidate[]{
  const ctx=actualCompiledContext(),raw=delivery?compiledDeliveryPath(r.url):r.url;
  const out=raw?compiledAssetPlan(raw,ctx,delivery?r.url:undefined):delivery?exactRegisteredAddress(r.url,ctx):[];
  if(!out.length&&!delivery){
    const hints=[["page",ctx.pageHref],["base",ctx.baseHref],["module",ctx.moduleHref],
      ["entry",ctx.entryHref],["origin",ctx.effectiveOrigin],["host assets base",ctx.assetBaseHref]]
      .map(([k,v])=>k+"="+addressLabel(v)).join(", ");
    throw new Error("Compiled asset has no usable HTTP(S) address ("+hints+"; supply the hosted assets directory)");
  }
  return out;
}
/** Display only observed public address components, never URL credentials,
 * signed query strings, fragments or opaque path tokens. */
function diagnosticAddress(raw:string):string{
  try{
    const u=new URL(raw);
    const parts=u.pathname.split("/");
    const safe=parts.map((part,i)=>(part.length>30&&(i<parts.length-1||!/[.](?:glb|gz|jpe?g|png|webp)$/i.test(part)))||/^(?:token|session|auth|key|signature)=/i.test(part)?"[opaque]":part).join("/");
    return u.origin+safe+(u.search?"?[redacted]":"");
  }catch{return "[invalid address]";}
}
function diagnosticReason(error:unknown):string{
  return (error instanceof Error?error.message:String(error))
    .replace(/https?:\/\/[^\s"'<>]+/g,match=>diagnosticAddress(match))
    .replace(/((?:token|signature|password|authorization|access_token|key)=)[^\s&]+/gi,"$1[redacted]")
    .slice(0,600);
}
function failureMessage(list:readonly AssetAddressAttempt[],last:unknown,unique:number){
  const http=list.filter(a=>a.transport==="http"),modules=list.filter(a=>a.transport==="bundle-module");
  const summary=diagnosticReason(last)+" (tried "+unique+" asset address"+(unique===1?"":"es")+
    "; "+http.length+" HTTP attempt"+(http.length===1?"":"s")+
    "; "+modules.length+" compiled module attempt"+(modules.length===1?"":"s")+")";
  return [summary,...list.map(a=>"#"+a.round+" "+a.transport+" "+a.address+
    " ["+a.sources.join(", ")+"] — "+(a.outcome==="success"?"success":a.reason??"failed"))].join("\n");
}

async function collect(stream: ReadableStream<Uint8Array>, limit: number, signal: AbortSignal,
  onChunk: (loaded: number) => void): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      if (signal.aborted) throw abortError();
      const { done, value } = await reader.read();
      if (signal.aborted) throw abortError();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Asset exceeds declared byte budget");
      chunks.push(value);
      onChunk(size);
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    return result;
  } finally {
    signal.removeEventListener("abort", cancel);
    // Cancels fetch/decompression on budget failure instead of orphaning it.
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
function assertBytes(r: AssetResource, bytes: Uint8Array) {
  if (r.kind === "glb") {
    if (bytes.length < 20 || bytes[0] !== 0x67 || bytes[1] !== 0x6c ||
        bytes[2] !== 0x54 || bytes[3] !== 0x46 ||
        new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true) !== bytes.byteLength) {
      throw new Error("Expected complete GLB; look for stale HTML, damaged gzip or missing asset");
    }
    const dv = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const jsonLength = dv.getUint32(12,true);
    if (dv.getUint32(16,true)!==0x4e4f534a || jsonLength>bytes.byteLength-20) throw new Error("Invalid GLB JSON chunk");
    const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLength)));
    if ((doc.buffers??[]).some((x:{uri?:string})=>x.uri) || (doc.images??[]).some((x:{uri?:string})=>x.uri))
      throw new Error("External GLB dependencies are not supported by the asset plugins");
  } else if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("Expected JPEG texture (asset server returned different bytes)");
  }
}

async function assertIntegrity(r:AssetResource,bytes:ArrayBuffer){
  if(r.sha256===undefined)return;
  if(!globalThis.crypto?.subtle)throw new Error("SHA-256 verification unavailable in this browser context");
  // Digest the decoded GLB/JPEG bytes, not the gzip transport. A gateway
  // may legitimately decode gzip. Cache identity also includes the pin.
  const hash=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  if(hex!==r.sha256)throw new Error("Asset SHA-256 content hash mismatch");
}

/** A single map's resource lifetime. A bounded queue prioritizes the map and
 * shared rig; close() aborts fetch and queued work, and destroys parse results
 * that finish after unmount. Cache holds only validated bytes, never GPU data. */
export class AssetSession {
  private readonly abort = new AbortController();
  private readonly queue: Job[] = [];
  private sequence = 0;
  private active = 0;
  private closed = false;
  private readonly releases=new Set<()=>void>();
  constructor(private readonly concurrency = 2, private readonly notify: Notify = () => {}) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8)
      throw new Error("Invalid asset queue concurrency");
  }
  private emit(s: AssetStatus) { if (!this.closed) this.notify(s); }
  private pump() {
    if (this.closed) return;
    this.queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
    while (this.active < this.concurrency && this.queue.length) {
      const job = this.queue.shift()!;
      this.active++;
      job.run();
    }
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    for (const job of this.queue.splice(0)) job.reject(abortError());
    for(const release of [...this.releases])release();
  }
  get signal() { return this.abort.signal; }

  /** Reference-counted byte lease. Parsed GPU objects are owned by their
   * scene; the cache never keeps GPU data after unloading a map. */
  retain(resource:AssetResource):()=>void {
    if(this.closed)throw abortError();
    return this.retainKey(cacheKey(this.resolveResource(resource)));
  }
  private retainKey(key:string):()=>void {
    if(this.closed)throw abortError();
    references.set(key,(references.get(key)??0)+1);
    let held=true;
    const release=()=>{
      if(!held)return;
      held=false;
      const n=(references.get(key)??1)-1;
      if(n<=0)references.delete(key);else references.set(key,n);
      this.releases.delete(release);
    };
    this.releases.add(release);return release;
  }
  async acquire<T>(resource:AssetResource,parse:(bytes:ArrayBuffer,signal:AbortSignal)=>Promise<T>,
    options:{priority?:number;attempts?:number;dispose?:(value:T)=>void;beforeParse?:()=>Promise<void>}={}):Promise<AssetLease<T>> {
    if(this.closed)throw abortError();
    const resolved=this.resolveResource(resource);
    const value=await this.loadResolved(resolved,parse,options);
    if(this.closed){options.dispose?.(value);throw abortError();}
    return this.makeLease(value,cacheKey(resolved));
  }
  private makeLease<T>(value:T,key:string):AssetLease<T>{
    const unpin=this.retainKey(key);let released=false;
    const release=()=>{if(!released){released=true;unpin();}};
    return {value,release,transferTo:target=>{
      if(released||this.closed)throw abortError();
      // New owner must succeed before old ownership is released. No
      // mutable document base, parse, download or cloned GPU object.
      const next=target.makeLease(value,key);
      release();return next;
    }};
  }
  async load<T>(resource: AssetResource, parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
    options: { priority?: number; attempts?: number; dispose?: (value:T) => void; beforeParse?:()=>Promise<void> } = {}): Promise<T> {
    if(this.closed)throw abortError();
    return this.loadResolved(this.resolveResource(resource),parse,options);
  }
  private resolveResource(resource:AssetResource):ResolvedResource {
    try{
      if(resource.sha256!==undefined&&(typeof resource.sha256!=="string"||!/^[0-9a-f]{64}$/.test(resource.sha256)))throw new Error("Invalid asset SHA-256 pin");
      // Compiled bundle assets ("./assets/<hashed file>", the exact
      // shape the bundler emits) are fetched the way the browser
      // fetched the bundle script itself: relative to the document
      // base, with page-origin and bundle-script fallbacks (see
      // candidateUrls). Manually origin-checking them kept rejecting
      // every asset in the phone shell — page origin, document base
      // and asset gateway are three different things there, and the
      // check guessed wrong twice while the audit's same-origin page
      // passed. The fixed path shape plus byte validation (GLB/JPEG
      // magic, budgets, SHA pin when present) is the guard here.
      // Everything else (content packs, absolute URLs) stays strict.
      const delivery=resource[compiledAsset]===true?compiledDeliveries.get(resource.url):undefined;
      const compiled=resource[compiledAsset]===true&&(COMPILED_ASSET.test(resource.url)||!!delivery);
      const candidates=compiled?candidateUrls(resource,delivery):[{url:sameOriginUrl(resource.url).href,sources:["validated same origin"]}];
      if(delivery?.sha256!==undefined&&resource.sha256!==undefined&&delivery.sha256!==resource.sha256)
        throw new Error("Compiled asset integrity pin mismatch");
      const sha256=resource.sha256??delivery?.sha256;
      const contentDiskIdentity=compiled&&delivery?.sha256&&delivery.sha256===sha256?
        compiledContentDiskIdentity(actualCompiledContext(),candidates.map(c=>c.url),resource.id,resource.kind,delivery.source,sha256):undefined;
      return {...resource,sha256,candidates,compiled,delivery,contentDiskIdentity};
    }
    catch(err){
      const message=err instanceof Error?err.message:String(err);
      this.emit({id:resource.id,phase:"failed",attempt:0,loaded:0,total:0,error:message});
      throw new Error(resource.id+": "+message);
    }
  }
  private loadResolved<T>(resource: ResolvedResource, parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
    options: { priority?: number; attempts?: number; dispose?: (value:T) => void; beforeParse?:()=>Promise<void> }): Promise<T> {
    if (this.closed) return Promise.reject(abortError());
    this.emit({ id: resource.id, phase: "queued", attempt: 1, loaded: 0, total: 0 });
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        priority: options.priority ?? 0, sequence: this.sequence++, reject,
        run: () => {
          void this.perform(resource, parse, options).then(resolve, reject).finally(() => {
            this.active--;
            this.pump();
          });
        },
      });
      this.pump();
    });
  }
  private async perform<T>(r:ResolvedResource,
    parse:(bytes:ArrayBuffer,signal:AbortSignal)=>Promise<T>,
    options:{attempts?:number;dispose?:(value:T)=>void;beforeParse?:()=>Promise<void>}):Promise<T>{
    const key=cacheKey(r),maxAttempts=Math.max(1,Math.min(3,options.attempts??2));
    const history:AssetAddressAttempt[]=[],attemptedUrls=new Set<string>();
    // Only immutable, externally pinned resources are eligible. For v2 data
    // packs require an unsigned same-origin URL and a public HTTP response;
    // the latter is checked on write. Signed v1 compiled imports are keyed
    // by digest, never by storing their address. Reject opaque/no-base views.
    const persistable=r.sha256!==undefined&&r.candidates.length>0&&
      (r.compiled?!!r.delivery?.sha256:r.candidates.every(c=>!new URL(c.url).search));
    let diskKey:string|undefined;

    let last:unknown=new Error("Asset fetch failed");
    const ensureOpen=()=>{if(this.closed||this.abort.signal.aborted)throw abortError();};
    // Each address has its own deadline: a stalled address must not
    // consume a shared timer and skip the remaining valid addresses.
    // The scene/session still cancels all work when closed.
    const run=async<V>(timeout:number,task:(controller:AbortController)=>Promise<V>,dispose?:(value:V)=>void):Promise<V>=>{
      ensureOpen();
      const controller=new AbortController(),abort=()=>controller.abort(abortError());
      this.abort.signal.addEventListener("abort",abort,{once:true});
      const deadline=setTimeout(()=>controller.abort(new Error("Asset address/decode timed out")),timeout);
      try{
        if(this.closed||this.abort.signal.aborted)abort();
        return await new Promise<V>((resolve,reject)=>{
          const onAbort=()=>reject(this.closed?abortError():controller.signal.reason??new Error("Asset address/decode timed out"));
          controller.signal.addEventListener("abort",onAbort,{once:true});
          if(controller.signal.aborted){onAbort();return;}
          void Promise.resolve().then(()=>task(controller)).then(value=>{
            controller.signal.removeEventListener("abort",onAbort);
            if(this.closed||controller.signal.aborted){dispose?.(value);onAbort();}
            else resolve(value);
          },error=>{controller.signal.removeEventListener("abort",onAbort);reject(error);});
        });
      }finally{
        clearTimeout(deadline);this.abort.signal.removeEventListener("abort",abort);
      }
    };
    let loaded=0,total=0;
    let transfer:AssetStatus["transfer"];
    let transferStart=0;
    const publish=(phase:AssetPhase,round:number,extra:Partial<AssetStatus>={})=>
      this.emit({id:r.id,phase,attempt:round,loaded,total,transfer:transfer?{...transfer,elapsedMs:performance.now()-transferStart}:undefined,...extra});
    const verify=async(raw:Uint8Array,signal:AbortSignal,bump:()=>void,deliveryHash?:string)=>{
      let out=raw;
      if(r.kind==="glb"&&raw[0]===0x1f&&raw[1]===0x8b){
        if(raw.byteLength>r.maxTransferBytes)throw new Error("Compressed asset exceeds transfer budget");
        if(typeof DecompressionStream==="undefined")throw new Error("This browser does not support gzip streaming; use a current browser");
        out=await collect(new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip")),r.maxDecodedBytes,signal,()=>bump());
      }
      if(out.byteLength>r.maxDecodedBytes)throw new Error("Expanded asset exceeds byte budget");
      assertBytes(r,out);
      const bytes=out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength) as ArrayBuffer;
      if(deliveryHash!==undefined){
        if(!/^[0-9a-f]{64}$/.test(deliveryHash)||r.sha256!==undefined&&r.sha256!==deliveryHash)
          throw new Error("Compiled module integrity pin mismatch");
        await assertIntegrity({...r,sha256:deliveryHash},bytes);
      }else if(r.sha256!==undefined)await assertIntegrity(r,bytes);
      if(signal.aborted)throw abortError();
      return bytes;
    };
    let parseGatePassed=false;
    const waitParseGate=async(c:AbortController)=>{
      if(!options.beforeParse||parseGatePassed)return;
      // Keep a waiting parser cancellable even if its caller never resolves
      // a gate (unmount, hidden document, or test adapter).
      let cancel:()=>void=()=>{};
      try{
        const aborted=new Promise<never>((_,reject)=>{
          cancel=()=>reject(c.signal.reason??abortError());
          if(c.signal.aborted)cancel();else c.signal.addEventListener("abort",cancel,{once:true});
        });
        await Promise.race([Promise.resolve().then(options.beforeParse),aborted]);ensureOpen();if(c.signal.aborted)throw abortError();
        parseGatePassed=true;
      }finally{c.signal.removeEventListener("abort",cancel);}
    };
    const decode=async(bytes:ArrayBuffer,round:number,cacheHit=false)=>{
      if(bytes.byteLength>r.maxDecodedBytes)throw new Error("Cached asset exceeds decoded byte budget");
      if(cacheHit&&r.sha256!==undefined)await assertIntegrity(r,bytes);
      publish("decoding",round,{cacheHit});
      return run(45_000,async c=>{await waitParseGate(c);return parse(bytes,c.signal);},options.dispose);
    };
    const http=async(candidate:AddressCandidate,round:number)=>run(60_000,async(controller)=>{
      loaded=total=0;transferStart=performance.now();transfer={kind:"http",loaded:0,total:null,elapsedMs:0};publish("fetching",round);
      let stall:ReturnType<typeof setTimeout>|undefined,stalled=false;
      const bump=()=>{
        if(stall!==undefined)clearTimeout(stall);
        stall=setTimeout(()=>{stalled=true;controller.abort(new Error("Asset download stalled"));},15_000);
      };
      try{
        bump();
        const target=candidate.url;
        const response=await fetch(target,{signal:controller.signal,mode:r.compiled?"cors":"same-origin",
          credentials:"same-origin",cache:round===1?"default":"reload",redirect:r.compiled?"follow":"error"});
        if((!r.compiled&&response.redirected)||response.type==="opaque"||response.type==="opaqueredirect")
          throw new Error("Asset redirects and opaque responses are not permitted");
        if(!r.compiled&&response.url&&new URL(response.url).origin!==new URL(target).origin)
          throw new Error("Asset URL must remain on the current origin");
        if(!response.ok||r.compiled&&response.status!==200)throw new Error("HTTP "+response.status);
        if(r.compiled&&response.url&&!safeHttpAddress(response.url,new URL(target).protocol==="https:"))
          throw new Error("Compiled asset response has no usable HTTP(S) address");
        if(r.compiled){
          const mime=response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
          const generic=mime==="application/octet-stream"||mime==="binary/octet-stream";
          const valid=r.kind==="glb"?mime==="model/gltf-binary"||mime==="application/gzip"||mime==="application/x-gzip":mime==="image/jpeg"||mime==="image/jpg";
          if(mime&&!generic&&!valid)throw new Error((r.kind==="glb"?"Expected complete GLB":"Expected JPEG texture")+"; unexpected resource MIME "+mime);
        }
        const policy=response.headers.get("cache-control")??"";
        const privateResponse=/(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(policy);
        const cacheable=!privateResponse&&(r.compiled||/(?:^|,)\s*public\b/i.test(policy));
        total=Number(response.headers.get("content-length"))||0;
        const limit=Math.max(r.maxTransferBytes,r.maxDecodedBytes);
        if(total>limit)throw new Error("Declared transfer exceeds asset budget");
        if(!response.body)throw new Error("Asset response has no readable body");
        // A Fetch stream is content-decoded. Never divide by the compressed
        // Content-Length, nor assume an unexposed CORS header is identity.
        const encoding=response.headers.get("content-encoding");
        transfer={kind:"http",loaded:0,total:response.type==="basic"&&(!encoding||encoding.toLowerCase()==="identity")&&total>0?total:null,elapsedMs:0};
        const raw=await collect(response.body,limit,controller.signal,n=>{
          loaded=n;transfer={kind:"http",loaded:n,total:transfer?.total&&n<=transfer.total?transfer.total:null,elapsedMs:0};
          bump();publish("fetching",round);
        });
        publish("decoding",round);
        return {bytes:await verify(raw,controller.signal,bump),cacheable};
      }catch(error){
        if(stalled&&!this.closed)throw new Error("Asset download stalled");
        throw error;
      }finally{if(stall!==undefined)clearTimeout(stall);}
    });
    const moduleBytes=async(round:number)=>{
      const delivery=r.delivery;if(!delivery)throw new Error("No compiled module delivery");
      return run(60_000,async(controller)=>{
        loaded=total=0;transferStart=performance.now();transfer={kind:"module",loaded:0,total:null,elapsedMs:0};publish("fetching",round);
        const payload=await delivery.load();

        if(controller.signal.aborted)throw abortError();
        const max=Math.max(r.maxTransferBytes,r.maxDecodedBytes);
        if(!payload||typeof payload.base64!=="string"||typeof payload.sha256!=="string"||
          payload.base64.length>4*Math.ceil(max/3)||payload.base64.length%4!==0||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(payload.base64))
          throw new Error("Invalid or oversized compiled module payload");
        const binary=atob(payload.base64);if(binary.length>max)throw new Error("Compiled module exceeds asset budget");
        const raw=new Uint8Array(binary.length);for(let i=0;i<raw.length;i++)raw[i]=binary.charCodeAt(i);
        loaded=total=raw.byteLength;publish("decoding",round);
        return {bytes:await verify(raw,controller.signal,()=>{},payload.sha256),cacheable:!!delivery.sha256};
      });
    };
    function moduleLabel(){
      const file=COMPILED_ASSET.exec(compiledDeliveryPath(r.url)??"")?.[1]??r.delivery?.source??"unknown";
      return "bundle-module:"+file;
    }
    for(let round=1;round<=maxAttempts;round++){
      ensureOpen();
      const cached=round===1?cache.get(key):undefined;
      if(cached){
        try{
          cache.delete(key);cache.set(key,cached);loaded=total=cached.byteLength;
          const value=await decode(cached,round,true);
          if(this.closed){options.dispose?.(value);throw abortError();}
          publish("ready",round,{cacheHit:true,cacheSource:"memory",addressAttempts:[...history]});
          return value;
        }catch(error){
          // Keep the existing fail-closed semantics for a corrupted cached
          // pin: it consumes this round, rather than silently refetching
          // within an attempts:1 acquisition and hiding the rejected pin.
          ensureOpen();last=error;forget(key);continue;
        }
      }
      if(round===1&&persistable){
        diskKey=await persistentAssetKey(r.contentDiskIdentity??"y2-verified-v1:"+key);
        ensureOpen();
        // The first real draw can occupy the main thread longer than an
        // optional IDB deadline. Don't misclassify a valid background cache
        // as missing while that draw is in flight. Non-persistent delivery
        // still reads/validates transport bytes during the first frame.
        if(diskKey&&options.beforeParse)await run(45_000,waitParseGate);
        let disk=diskKey?await readPersistentAsset(diskKey,r.maxDecodedBytes):undefined;
        let foundKey=diskKey;
        // The first update can still reuse the old URL-bound record when
        // its exact old transport identity matches; migrate only validated
        // bytes, never claim an unverified entry as a hit.
        if(!disk&&diskKey&&r.contentDiskIdentity){
          const legacy=await persistentAssetKey("y2-verified-v1:"+key);
          if(legacy&&legacy!==diskKey){disk=await readPersistentAsset(legacy,r.maxDecodedBytes);if(disk)foundKey=legacy;}
        }
        ensureOpen();
        if(disk&&diskKey&&foundKey){
          try{
            // No stored digest is trusted. Re-run format & authoritative
            // manifest/build hash checks before invoking the real parser.
            assertBytes(r,new Uint8Array(disk));
            loaded=total=disk.byteLength;
            const value=await decode(disk,round,true);
            if(this.closed){options.dispose?.(value);throw abortError();}
            if(foundKey!==diskKey)try{await assertIntegrity(r,disk);await writePersistentAsset(diskKey,disk);}catch{/* optional migration */}
            if(this.closed){options.dispose?.(value);throw abortError();}
            retain(key,disk);
            publish("ready",round,{cacheHit:true,cacheSource:"persistent",addressAttempts:[...history]});
            return value;
          }catch(error){
            ensureOpen();last=error;
            await removePersistentAsset(foundKey);
            ensureOpen();
            // A corrupt on-disk cache is not a network attempt. Still try the
            // ordinary validated transports, even with attempts:1.
          }
        }
      }
      const attempts=[...r.candidates.map(candidate=>({transport:"http" as const,address:diagnosticAddress(candidate.url),
        sources:candidate.sources,load:()=>{attemptedUrls.add(candidate.url);return http(candidate,round);}})),
        ...(r.delivery?[{transport:"bundle-module" as const,address:moduleLabel(),sources:["build-generated lazy binary module"],load:()=>moduleBytes(round)}]:[])];
      for(const target of attempts){
        ensureOpen();
        const info={round,transport:target.transport,address:target.address,sources:[...target.sources]};
        try{
          const {bytes,cacheable}=await target.load();
          const value=await decode(bytes,round);
          if(this.closed){options.dispose?.(value);throw abortError();}
          if(diskKey&&cacheable){
            // Parsing must succeed first; check the bytes again in case
            // a parser detached or altered its input buffer. Cache failures
            // must not turn a successfully loaded verified asset into failure.
            try{
              await assertIntegrity(r,bytes);
              await writePersistentAsset(diskKey,bytes);
            }catch{/* storage is optional */}
          }
          if(this.closed){options.dispose?.(value);throw abortError();}
          history.push({...info,outcome:"success"});
          retain(key,bytes);
          publish("ready",round,{cacheHit:false,addressAttempts:[...history]});
          return value;
        }catch(error){
          ensureOpen();last=error;forget(key);
          history.push({...info,outcome:"failure",reason:diagnosticReason(error)});
        }
      }
    }
    const message=failureMessage(history,last,attemptedUrls.size);
    this.emit({id:r.id,phase:"failed",attempt:maxAttempts,loaded:0,total:0,error:message,addressAttempts:[...history]});
    throw new Error(r.id+": "+message);
  }
}
