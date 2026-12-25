import { compiledAsset, type AssetResource } from "./types";

export type AssetPhase = "queued" | "fetching" | "decoding" | "ready" | "failed" | "cancelled";
export interface AssetStatus {
  id: string;
  phase: AssetPhase;
  attempt: number;
  loaded: number;
  total: number;
  error?: string;
  cacheHit?: boolean;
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
type ResolvedResource = AssetResource & { readonly candidates:readonly string[]; readonly compiled:boolean };
const cacheKey = (r: ResolvedResource) => JSON.stringify([r.id,r.version,r.kind,r.candidates,r.compiled,r.sha256??null]);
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
/** Bundler-emitted asset path, e.g. "./assets/y2-office.glb-an3f1978.gz". */
const COMPILED_ASSET=/^\.\/assets\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Fetch targets for one resource, best first. A compiled asset is
 * tried (1) relative, exactly as the browser resolved the bundle
 * script/style/img URLs against the document base; (2) against the
 * page URL, for shells whose base points at an asset gateway that
 * needs the page origin's cookies; (3) beside the bundle script
 * itself (import.meta.url lives in the same assets/ folder), for
 * srcdoc-style documents with no usable base. Non-compiled resources
 * were already validated to one absolute URL. */
function candidateUrls(r:AssetResource):string[]{
  const pageHref=globalThis.location.href;
  const baseHref=typeof document!=="undefined"?document.baseURI:pageHref;
  const out:string[]=[];
  const push=(u:URL)=>{if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password&&!out.includes(u.href))out.push(u.href);};
  // Snapshot the browser-equivalent relative target before entering the queue.
  // A moving <base> cannot redirect an already authorized acquisition/retry.
  try{push(sameOriginUrl(r.url,pageHref,baseHref,{allowBaseOrigin:true}));}catch{/* non-HTTP base */}
  try{push(sameOriginUrl(r.url,pageHref,pageHref));}catch{/* non-HTTP page */}
  try{push(new URL(r.url.slice("./assets/".length),import.meta.url));}catch{/* no script URL */}
  if(!out.length)throw new Error("Compiled asset has no usable HTTP(S) address");
  return out;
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
    options:{priority?:number;attempts?:number;dispose?:(value:T)=>void}={}):Promise<AssetLease<T>> {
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
    options: { priority?: number; attempts?: number; dispose?: (value:T) => void } = {}): Promise<T> {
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
      const compiled=resource[compiledAsset]===true&&COMPILED_ASSET.test(resource.url);
      const candidates=compiled?candidateUrls(resource):[sameOriginUrl(resource.url).href];
      return {...resource,candidates,compiled};
    }
    catch(err){
      const message=err instanceof Error?err.message:String(err);
      this.emit({id:resource.id,phase:"failed",attempt:0,loaded:0,total:0,error:message});
      throw new Error(resource.id+": "+message);
    }
  }
  private loadResolved<T>(resource: ResolvedResource, parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
    options: { priority?: number; attempts?: number; dispose?: (value:T) => void }): Promise<T> {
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
  private async perform<T>(r: ResolvedResource,
    parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
    options: { attempts?: number; dispose?: (value:T) => void }): Promise<T> {
    const key = cacheKey(r);
    const maxAttempts = Math.max(1, Math.min(3, options.attempts ?? 2));
    let last: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.closed) throw abortError();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const controller = new AbortController();
      const abort = () => controller.abort();
      this.abort.signal.addEventListener("abort", abort, { once: true });
      let loaded = 0, total = 0;
      let cacheHit = false;
      try {
        if (this.abort.signal.aborted) throw abortError();
        let bytes = attempt === 1 ? cache.get(key) : undefined;
        if (bytes) {
          if(bytes.byteLength>r.maxDecodedBytes)throw new Error("Cached asset exceeds decoded byte budget");
          cacheHit = true;
          cache.delete(key); cache.set(key, bytes);
          loaded = total = bytes.byteLength;
        } else {
          const compiled=r.compiled;
          const retry=attempt>1?"asset-retry="+attempt+"-"+Date.now():null;
          const candidates=r.candidates.map(u=>retry?u+(u.includes("?")?"&":"?")+retry:u);
          deadline = setTimeout(abort, 60_000);
          this.emit({id:r.id, phase:"fetching", attempt, loaded, total});
          let decoded:Uint8Array|undefined;
          let lastCandidateError:unknown;
          for(const target of candidates){
            if(this.closed||this.abort.signal.aborted||controller.signal.aborted)throw abortError();
            // Per-candidate stall timer: one dead address must not
            // poison the remaining fallbacks in this attempt.
            const fetchController=new AbortController();
            const linkAbort=()=>fetchController.abort();
            this.abort.signal.addEventListener("abort",linkAbort,{once:true});
            controller.signal.addEventListener("abort",linkAbort,{once:true});
            if(controller.signal.aborted||this.abort.signal.aborted)linkAbort();
            let stall:ReturnType<typeof setTimeout>|undefined;
            const bumpStall=()=>{if(stall!==undefined)clearTimeout(stall);stall=setTimeout(linkAbort,15_000);};
            try{
              bumpStall();loaded=0;total=0;
              // Compiled assets fetch like the bundle itself: plain
              // CORS, same-origin credentials, redirects followed
              // (the gateway may hand out a signed asset URL, as it
              // does for images). Byte validation below is the guard.
              // Non-compiled resources keep the strict same-origin,
              // no-redirect policy they were validated under.
              const targetOrigin=new URL(target).origin;
              const response = await fetch(target, { signal: fetchController.signal,
                mode:compiled?"cors":"same-origin",credentials: "same-origin",
                cache: attempt === 1 ? "default" : "reload", redirect: compiled?"follow":"error" });
              if((!compiled&&response.redirected)||response.type==="opaque"||response.type==="opaqueredirect")
                throw new Error("Asset redirects and opaque responses are not permitted");
              if(!compiled&&response.url&&new URL(response.url).origin!==targetOrigin)
                throw new Error("Asset URL must remain on the current origin");
              if (!response.ok) throw new Error("HTTP " + response.status);
              total = Number(response.headers.get("content-length")) || 0;
              if (total > Math.max(r.maxTransferBytes,r.maxDecodedBytes)) throw new Error("Declared transfer exceeds asset budget");
              if (!response.body) throw new Error("Asset response has no readable body");
              const raw = await collect(response.body, Math.max(r.maxTransferBytes,r.maxDecodedBytes), fetchController.signal, n => {
                loaded = n; bumpStall();
                this.emit({id:r.id, phase:"fetching", attempt, loaded, total});
              });
              this.emit({id:r.id, phase:"decoding", attempt, loaded, total});
              let out = raw;
              if (r.kind === "glb" && raw[0] === 0x1f && raw[1] === 0x8b) {
                if(raw.byteLength > r.maxTransferBytes) throw new Error("Compressed asset exceeds transfer budget");
                if (typeof DecompressionStream === "undefined")
                  throw new Error("This browser does not support gzip streaming; use a current browser");
                const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
                out = await collect(stream, r.maxDecodedBytes, fetchController.signal, () => bumpStall());
              }
              if (out.byteLength > r.maxDecodedBytes) throw new Error("Expanded asset exceeds byte budget");
              assertBytes(r, out);
              // A valid but stale GLB from a higher-priority address must
              // not prevent trying the next address with the correct pin.
              if(r.sha256!==undefined)await assertIntegrity(r,out.buffer.slice(out.byteOffset,out.byteOffset+out.byteLength) as ArrayBuffer);
              if(fetchController.signal.aborted)throw abortError();
              decoded=out;break;
            }catch(err){
              if(this.closed||this.abort.signal.aborted)throw abortError();
              lastCandidateError=fetchController.signal.aborted&&!controller.signal.aborted
                ?new Error("Asset download stalled"):err;
            }finally{
              if(stall!==undefined)clearTimeout(stall);
              this.abort.signal.removeEventListener("abort",linkAbort);
              controller.signal.removeEventListener("abort",linkAbort);
            }
          }
          if(!decoded)throw lastCandidateError instanceof Error
            ?new Error(lastCandidateError.message+" (tried "+candidates.length+" asset address"+(candidates.length>1?"es":"")+")")
            :new Error("Asset fetch failed");
          bytes = decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset+decoded.byteLength) as ArrayBuffer;
        }
        // Pinned resources are verified before invoking any parser,
        // including cache hits in case a prior consumer altered its view.
        // Legacy compiled packs retain their original byte validation.
        if(cacheHit&&r.sha256!==undefined)await assertIntegrity(r,bytes);
        if(controller.signal.aborted||this.closed)throw abortError();
        this.emit({id:r.id, phase:"decoding", attempt, loaded, total, cacheHit});
        // Parsing may not be abortable in Three. Dispose late results on
        // session close/timeout instead of attaching to an unloaded scene.
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(abort, 45_000);
        const value = await new Promise<T>((resolve,reject) => {
          const onAbort = () => reject(abortError());
          controller.signal.addEventListener("abort",onAbort,{once:true});
          if(controller.signal.aborted) onAbort();
          void Promise.resolve().then(()=>parse(bytes!,controller.signal)).then(v=>{
            controller.signal.removeEventListener("abort",onAbort);
            if(controller.signal.aborted || this.closed) { options.dispose?.(v); reject(abortError()); }
            else resolve(v);
          }, e=>{ controller.signal.removeEventListener("abort",onAbort); reject(e); });
        });
        if (controller.signal.aborted || this.closed) {
          options.dispose?.(value);
          throw abortError();
        }
        retain(key, bytes);
        this.emit({id:r.id, phase:"ready", attempt, loaded, total, cacheHit});
        return value;
      } catch (err) {
        last = controller.signal.aborted && !this.closed ? new Error("Asset download/decode timed out") : err;
        forget(key);
        controller.abort();
        if (this.closed) throw abortError();
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        if (deadline !== undefined) clearTimeout(deadline);
        this.abort.signal.removeEventListener("abort", abort);
      }
    }
    const message = last instanceof Error ? last.message : String(last);
    this.emit({id:r.id, phase:"failed", attempt:maxAttempts, loaded:0,total:0,error:message});
    throw new Error(r.id + ": " + message);
  }
}
