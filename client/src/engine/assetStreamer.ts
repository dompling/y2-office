/**
 * Lightweight priority asset streaming scheduler (MVP 4A).
 *
 * Designed to coexist with `plugins/assetRuntime.ts` (`AssetSession`) and
 * `plugins/persistentAssetCache.ts` without replacing or mutating their LRU.
 *
 * - Feature flag: `?streaming=0|1` (default enabled; `0`/`false`/`off` bypasses).
 * - Priority tiers: CORE (0) -> NEAR (1) -> BACKGROUND (2), FIFO within tier.
 * - Concurrency caps: mobile 2, desktop 4.
 * - Cancellation: epoch generation token + per-task `AbortController` so map
 *   switches and `dispose()` cancel queued/in-flight work and block stale
 *   callbacks from mutating the new scene.
 * - Memory guard: ref-counted LRU byte budget that invokes `dispose()` when
 *   evicting zero-ref resident entries.
 * - Reserved KTX2/ORM manifest contract with capability-based WebP/PNG fallback.
 */

export const STREAM_PRIORITY = {
  CORE: 0,
  NEAR: 1,
  BACKGROUND: 2,
} as const;

export type StreamPriorityLevel = (typeof STREAM_PRIORITY)[keyof typeof STREAM_PRIORITY];

export const STREAM_CONCURRENCY_MOBILE = 2;
export const STREAM_CONCURRENCY_DESKTOP = 4;
export const STREAM_DEFAULT_MAX_BYTES_MOBILE = 48 * 1024 * 1024;
export const STREAM_DEFAULT_MAX_BYTES_DESKTOP = 128 * 1024 * 1024;

export type TextureFormat = "ktx2" | "webp" | "png";
export type TextureChannel = "baseColor" | "orm" | "normal" | "emissive";

export interface TextureVariant {
  readonly url: string;
  readonly bytes: number;
  readonly width?: number;
  readonly height?: number;
}

export interface TextureManifestEntry {
  readonly id: string;
  readonly channel: TextureChannel;
  readonly ktx2?: TextureVariant;
  readonly webp?: TextureVariant;
  readonly png?: TextureVariant;
}

export interface TextureSupportCapabilities {
  readonly ktx2: boolean;
  readonly webp: boolean;
  readonly png: boolean;
}

export interface SelectedTextureVariant {
  readonly id: string;
  readonly channel: TextureChannel;
  readonly format: TextureFormat;
  readonly variant: TextureVariant;
  readonly fallbackUsed: boolean;
}

export function resolveStreamingEnabled(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  if (!raw) return true;
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const flag = params.get("streaming");
  if (flag === null) return true;
  const normalized = flag.trim().toLowerCase();
  if (normalized === "0" || normalized === "false" || normalized === "off") return false;
  return true;
}

export function resolveStreamingConcurrency(isMobile: boolean): number {
  return isMobile ? STREAM_CONCURRENCY_MOBILE : STREAM_CONCURRENCY_DESKTOP;
}

export function resolveStreamingMaxBytes(isMobile: boolean): number {
  return isMobile ? STREAM_DEFAULT_MAX_BYTES_MOBILE : STREAM_DEFAULT_MAX_BYTES_DESKTOP;
}

export function detectTextureSupport(
  hasKtx2Transcoder = false,
  supportsWebp = true,
): TextureSupportCapabilities {
  return {
    ktx2: Boolean(hasKtx2Transcoder),
    webp: Boolean(supportsWebp),
    png: true,
  };
}

/**
 * Selects the best supported texture variant from a reserved KTX2/ORM manifest.
 * Falls back cleanly in order: ktx2 -> webp -> png.
 */
export function selectTextureVariant(
  entry: TextureManifestEntry,
  support: TextureSupportCapabilities,
): SelectedTextureVariant | null {
  if (support.ktx2 && entry.ktx2) {
    return {
      id: entry.id,
      channel: entry.channel,
      format: "ktx2",
      variant: entry.ktx2,
      fallbackUsed: false,
    };
  }
  const wantedKtx2 = Boolean(entry.ktx2);
  if (support.webp && entry.webp) {
    return {
      id: entry.id,
      channel: entry.channel,
      format: "webp",
      variant: entry.webp,
      fallbackUsed: wantedKtx2,
    };
  }
  if (support.png && entry.png) {
    return {
      id: entry.id,
      channel: entry.channel,
      format: "png",
      variant: entry.png,
      fallbackUsed: wantedKtx2 || Boolean(entry.webp),
    };
  }
  return null;
}

export class StreamCancelledError extends Error {
  readonly key: string;
  readonly reason: string;

  constructor(key: string, reason: string) {
    super(`Stream cancelled for "${key}": ${reason}`);
    this.name = "StreamCancelledError";
    this.key = key;
    this.reason = reason;
  }
}

export interface StreamLoadContext {
  readonly signal: AbortSignal;
  readonly epoch: number;
  readonly isStale: () => boolean;
}

export interface StreamTaskRequest<T> {
  readonly key: string;
  readonly priority: StreamPriorityLevel;
  readonly estimatedBytes?: number;
  readonly load: (ctx: StreamLoadContext) => Promise<T>;
  readonly dispose?: (value: T) => void;
  readonly onCommit?: (value: T, ctx: StreamLoadContext) => void;
  readonly byteSize?: (value: T) => number;
}

export interface StreamerOptions {
  readonly enabled?: boolean;
  readonly isMobile?: boolean;
  readonly maxConcurrency?: number;
  readonly maxBytes?: number;
  readonly now?: () => number;
}

export interface StreamerStats {
  readonly enabled: boolean;
  readonly disposed: boolean;
  readonly epoch: number;
  readonly queued: number;
  readonly inFlight: number;
  readonly completed: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly evicted: number;
  readonly residentCount: number;
  readonly residentBytes: number;
  readonly maxBytes: number;
  readonly peakConcurrency: number;
  readonly maxConcurrency: number;
  readonly lastCancelLatencyMs: number;
}

interface ResidentEntry {
  readonly key: string;
  readonly value: unknown;
  readonly bytes: number;
  readonly dispose?: (value: unknown) => void;
  refs: number;
  lastAccessSeq: number;
}

interface QueuedTask {
  readonly key: string;
  readonly priority: StreamPriorityLevel;
  readonly seq: number;
  readonly epoch: number;
  readonly controller: AbortController;
  readonly estimatedBytes: number;
  readonly load: (ctx: StreamLoadContext) => Promise<unknown>;
  readonly dispose?: (value: unknown) => void;
  readonly onCommit?: (value: unknown, ctx: StreamLoadContext) => void;
  readonly byteSize?: (value: unknown) => number;
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: unknown) => void;
}

interface InFlightTask {
  readonly key: string;
  readonly epoch: number;
  readonly controller: AbortController;
}

export class AssetStreamer {
  readonly enabled: boolean;
  readonly maxConcurrency: number;
  readonly maxBytes: number;

  private readonly now: () => number;
  private disposed = false;
  private epoch = 0;
  private nextSeq = 0;
  private accessSeq = 0;

  private readonly queue: QueuedTask[] = [];
  private readonly inFlight = new Set<InFlightTask>();
  private readonly residents = new Map<string, ResidentEntry>();

  private residentBytes = 0;
  private completed = 0;
  private failed = 0;
  private cancelled = 0;
  private evicted = 0;
  private peakConcurrency = 0;
  private lastCancelLatencyMs = 0;

  constructor(options: StreamerOptions = {}) {
    const isMobile = options.isMobile ?? false;
    this.enabled = options.enabled ?? true;
    const rawConcurrency = options.maxConcurrency ?? resolveStreamingConcurrency(isMobile);
    this.maxConcurrency = Math.max(1, Math.floor(rawConcurrency));
    const rawMaxBytes = options.maxBytes ?? resolveStreamingMaxBytes(isMobile);
    this.maxBytes = Math.max(0, Math.floor(rawMaxBytes));
    this.now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  }

  getEpoch(): number {
    return this.epoch;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Advances the epoch generation token, aborting all queued & in-flight tasks
   * from the previous epoch so stale callbacks cannot touch the new scene.
   */
  advanceEpoch(reason = "map-switch"): number {
    this.epoch += 1;
    this.cancelAll(reason);
    return this.epoch;
  }

  /**
   * Cancels all queued and in-flight tasks without advancing the epoch.
   */
  cancelAll(reason = "cancelled"): number {
    const start = this.now();
    let count = 0;
    const drained = this.queue.splice(0, this.queue.length);
    for (const task of drained) {
      count += 1;
      this.cancelled += 1;
      task.controller.abort(reason);
      task.reject(new StreamCancelledError(task.key, reason));
    }
    for (const active of this.inFlight) {
      count += 1;
      active.controller.abort(reason);
    }
    this.lastCancelLatencyMs = Math.max(0, this.now() - start);
    return count;
  }

  /**
   * Registers an already-loaded asset into the ref-counted LRU budget pool.
   */
  registerResident<T>(
    key: string,
    value: T,
    bytes: number,
    dispose?: (val: T) => void,
    initialRefs = 1,
  ): void {
    const existing = this.residents.get(key);
    if (existing) {
      this.residentBytes -= existing.bytes;
      this.residents.delete(key);
    }
    const safeBytes = Math.max(0, Math.floor(bytes));
    const entry: ResidentEntry = {
      key,
      value,
      bytes: safeBytes,
      dispose: dispose ? (val) => dispose(val as T) : undefined,
      refs: Math.max(0, Math.floor(initialRefs)),
      lastAccessSeq: ++this.accessSeq,
    };
    this.residents.set(key, entry);
    this.residentBytes += safeBytes;
    this.enforceBudget(key);
  }

  acquire<T>(key: string): T | undefined {
    const entry = this.residents.get(key);
    if (!entry) return undefined;
    entry.refs += 1;
    entry.lastAccessSeq = ++this.accessSeq;
    return entry.value as T;
  }

  release(key: string): boolean {
    const entry = this.residents.get(key);
    if (!entry) return false;
    if (entry.refs > 0) entry.refs -= 1;
    this.enforceBudget();
    return true;
  }

  hasResident(key: string): boolean {
    return this.residents.has(key);
  }

  /**
   * Evicts zero-ref LRU entries until `residentBytes <= maxBytes`.
   * Returns total bytes evicted.
   */
  enforceBudget(protectedKey?: string): number {
    if (this.residentBytes <= this.maxBytes) return 0;
    let freed = 0;
    while (this.residentBytes > this.maxBytes) {
      let oldest: ResidentEntry | undefined;
      for (const entry of this.residents.values()) {
        if (entry.refs > 0) continue;
        if (protectedKey && entry.key === protectedKey) continue;
        if (!oldest || entry.lastAccessSeq < oldest.lastAccessSeq) {
          oldest = entry;
        }
      }
      if (!oldest) break;
      this.residents.delete(oldest.key);
      this.residentBytes -= oldest.bytes;
      freed += oldest.bytes;
      this.evicted += 1;
      if (oldest.dispose) {
        try {
          oldest.dispose(oldest.value);
        } catch {
          // Swallow dispose errors during eviction so remaining entries clean up.
        }
      }
    }
    return freed;
  }

  /**
   * Enqueues a load task respecting priority ordering and concurrency caps.
   * When `enabled` is false, bypasses queuing/budgeting and invokes `load` directly.
   */
  enqueue<T>(req: StreamTaskRequest<T>): Promise<T> {
    if (this.disposed) {
      this.cancelled += 1;
      return Promise.reject(new StreamCancelledError(req.key, "disposed"));
    }

    const epoch = this.epoch;
    if (!this.enabled) {
      const controller = new AbortController();
      const ctx: StreamLoadContext = {
        signal: controller.signal,
        epoch,
        isStale: () => this.disposed || this.epoch !== epoch || controller.signal.aborted,
      };
      return req.load(ctx).then((value) => {
        if (ctx.isStale()) {
          req.dispose?.(value);
          this.cancelled += 1;
          throw new StreamCancelledError(req.key, "stale-epoch");
        }
        req.onCommit?.(value, ctx);
        this.completed += 1;
        return value;
      });
    }

    const cached = this.acquire<T>(req.key);
    if (cached !== undefined) {
      const controller = new AbortController();
      const ctx: StreamLoadContext = {
        signal: controller.signal,
        epoch,
        isStale: () => this.disposed || this.epoch !== epoch,
      };
      req.onCommit?.(cached, ctx);
      this.completed += 1;
      return Promise.resolve(cached);
    }

    return new Promise<T>((resolve, reject) => {
      const task: QueuedTask = {
        key: req.key,
        priority: req.priority,
        seq: ++this.nextSeq,
        epoch,
        controller: new AbortController(),
        estimatedBytes: Math.max(0, Math.floor(req.estimatedBytes ?? 0)),
        load: (ctx) => req.load(ctx),
        dispose: req.dispose ? (val) => req.dispose?.(val as T) : undefined,
        onCommit: req.onCommit ? (val, ctx) => req.onCommit?.(val as T, ctx) : undefined,
        byteSize: req.byteSize ? (val) => req.byteSize?.(val as T) ?? 0 : undefined,
        resolve: (val) => resolve(val as T),
        reject,
      };
      this.insertSorted(task);
      this.pump();
    });
  }

  private insertSorted(task: QueuedTask): void {
    let idx = this.queue.length;
    for (let i = 0; i < this.queue.length; i += 1) {
      const item = this.queue[i];
      if (!item) continue;
      if (task.priority < item.priority || (task.priority === item.priority && task.seq < item.seq)) {
        idx = i;
        break;
      }
    }
    this.queue.splice(idx, 0, task);
  }

  private pump(): void {
    while (!this.disposed && this.inFlight.size < this.maxConcurrency && this.queue.length > 0) {
      const task = this.queue.shift();
      if (!task) break;
      if (task.epoch !== this.epoch || task.controller.signal.aborted) {
        this.cancelled += 1;
        task.reject(new StreamCancelledError(task.key, "stale-epoch"));
        continue;
      }
      const active: InFlightTask = {
        key: task.key,
        epoch: task.epoch,
        controller: task.controller,
      };
      this.inFlight.add(active);
      if (this.inFlight.size > this.peakConcurrency) {
        this.peakConcurrency = this.inFlight.size;
      }

      const ctx: StreamLoadContext = {
        signal: task.controller.signal,
        epoch: task.epoch,
        isStale: () => this.disposed || this.epoch !== task.epoch || task.controller.signal.aborted,
      };

      void Promise.resolve()
        .then(() => task.load(ctx))
        .then((value) => {
          this.inFlight.delete(active);
          if (ctx.isStale()) {
            this.cancelled += 1;
            if (task.dispose) {
              try {
                task.dispose(value);
              } catch {
                // Ignore dispose errors on cancelled tasks.
              }
            }
            task.reject(new StreamCancelledError(task.key, "stale-epoch"));
            this.pump();
            return;
          }
          const bytes = task.byteSize ? task.byteSize(value) : task.estimatedBytes;
          this.registerResident(task.key, value, bytes, task.dispose, 1);
          task.onCommit?.(value, ctx);
          this.completed += 1;
          task.resolve(value);
          this.pump();
        })
        .catch((err: unknown) => {
          this.inFlight.delete(active);
          if (ctx.isStale()) {
            this.cancelled += 1;
            task.reject(new StreamCancelledError(task.key, "aborted"));
            this.pump();
            return;
          }
          this.failed += 1;
          task.reject(err);
          this.pump();
        });
    }
  }

  getStats(): StreamerStats {
    return {
      enabled: this.enabled,
      disposed: this.disposed,
      epoch: this.epoch,
      queued: this.queue.length,
      inFlight: this.inFlight.size,
      completed: this.completed,
      failed: this.failed,
      cancelled: this.cancelled,
      evicted: this.evicted,
      residentCount: this.residents.size,
      residentBytes: this.residentBytes,
      maxBytes: this.maxBytes,
      peakConcurrency: this.peakConcurrency,
      maxConcurrency: this.maxConcurrency,
      lastCancelLatencyMs: this.lastCancelLatencyMs,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.epoch += 1;
    this.cancelAll("disposed");
    for (const entry of this.residents.values()) {
      if (entry.dispose) {
        try {
          entry.dispose(entry.value);
        } catch {
          // Ignore dispose errors during full teardown.
        }
      }
    }
    this.residents.clear();
    this.residentBytes = 0;
  }
}
