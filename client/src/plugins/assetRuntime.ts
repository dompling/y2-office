import type { AssetResource } from "./types";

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
const cacheKey = (r: AssetResource) => r.id + "@" + r.version + ":" + r.url;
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
export interface AssetLease<T>{value:T;release:()=>void}
export function clearAssetCache() { cache.clear(); cacheBytes = 0; }

function sameOriginUrl(url: string): URL {
  const resolved = new URL(url, globalThis.location.href);
  if (resolved.origin !== globalThis.location.origin ||
      (resolved.protocol !== "http:" && resolved.protocol !== "https:") ||
      resolved.username || resolved.password) throw new Error("Asset URL must remain on the current origin");
  return resolved;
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
    const key=cacheKey(resource);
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
    const value=await this.load(resource,parse,options);
    if(this.closed){options.dispose?.(value);throw abortError();}
    return {value,release:this.retain(resource)};
  }
  load<T>(resource: AssetResource, parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
    options: { priority?: number; attempts?: number; dispose?: (value:T) => void } = {}): Promise<T> {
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
  private async perform<T>(r: AssetResource,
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
      const bump = () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(abort, 15_000);
      };
      let loaded = 0, total = 0;
      let cacheHit = false;
      try {
        if (this.abort.signal.aborted) throw abortError();
        let bytes = attempt === 1 ? cache.get(key) : undefined;
        if (bytes) {
          cacheHit = true;
          cache.delete(key); cache.set(key, bytes);
          loaded = total = bytes.byteLength;
        } else {
          const url = sameOriginUrl(r.url);
          if (attempt > 1) url.searchParams.set("asset-retry", String(attempt) + "-" + Date.now());
          bump();
          deadline = setTimeout(abort, 60_000);
          this.emit({id:r.id, phase:"fetching", attempt, loaded, total});
          const response = await fetch(url.href, { signal: controller.signal, credentials: "same-origin",
            cache: attempt === 1 ? "default" : "reload", redirect: "error" });
          if (!response.ok) throw new Error("HTTP " + response.status);
          total = Number(response.headers.get("content-length")) || 0;
          if (total > Math.max(r.maxTransferBytes,r.maxDecodedBytes)) throw new Error("Declared transfer exceeds asset budget");
          if (!response.body) throw new Error("Asset response has no readable body");
          const raw = await collect(response.body, Math.max(r.maxTransferBytes,r.maxDecodedBytes), controller.signal, n => {
            loaded = n; bump();
            this.emit({id:r.id, phase:"fetching", attempt, loaded, total});
          });
          this.emit({id:r.id, phase:"decoding", attempt, loaded, total});
          let decoded = raw;
          if (r.kind === "glb" && raw[0] === 0x1f && raw[1] === 0x8b) {
            if(raw.byteLength > r.maxTransferBytes) throw new Error("Compressed asset exceeds transfer budget");
            if (typeof DecompressionStream === "undefined")
              throw new Error("This browser does not support gzip streaming; use a current browser");
            const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
            decoded = await collect(stream, r.maxDecodedBytes, controller.signal, () => bump());
          }
          if (decoded.byteLength > r.maxDecodedBytes) throw new Error("Expanded asset exceeds byte budget");
          assertBytes(r, decoded);
          bytes = decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset+decoded.byteLength) as ArrayBuffer;
        }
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
