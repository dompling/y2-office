import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AssetStreamer,
  STREAM_CONCURRENCY_DESKTOP,
  STREAM_CONCURRENCY_MOBILE,
  STREAM_PRIORITY,
  StreamCancelledError,
  detectTextureSupport,
  resolveStreamingConcurrency,
  resolveStreamingEnabled,
  selectTextureVariant,
  type TextureManifestEntry,
} from "../client/src/engine/assetStreamer";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("assetStreamer MVP (4A)", () => {
  it("parses ?streaming=0|1 feature flag and bypasses scheduling when disabled", async () => {
    assert.equal(resolveStreamingEnabled(""), true);
    assert.equal(resolveStreamingEnabled("?streaming=1"), true);
    assert.equal(resolveStreamingEnabled("?streaming=0"), false);
    assert.equal(resolveStreamingEnabled("?foo=bar&streaming=false"), false);
    assert.equal(resolveStreamingEnabled("?streaming=OFF"), false);

    assert.equal(resolveStreamingConcurrency(true), STREAM_CONCURRENCY_MOBILE);
    assert.equal(resolveStreamingConcurrency(false), STREAM_CONCURRENCY_DESKTOP);

    const streamer = new AssetStreamer({ enabled: false, isMobile: true });
    const committed: string[] = [];
    const res = await streamer.enqueue({
      key: "direct-asset",
      priority: STREAM_PRIORITY.CORE,
      load: async () => "ok-direct",
      onCommit: (v) => committed.push(v),
    });
    assert.equal(res, "ok-direct");
    assert.deepEqual(committed, ["ok-direct"]);
    const stats = streamer.getStats();
    assert.equal(stats.enabled, false);
    assert.equal(stats.residentCount, 0);
    assert.equal(stats.residentBytes, 0);
    assert.equal(stats.completed, 1);
  });

  it("enforces concurrency caps (mobile 2, desktop 4)", async () => {
    for (const [isMobile, expectedCap] of [
      [true, 2],
      [false, 4],
    ] as const) {
      const streamer = new AssetStreamer({ isMobile });
      const gates = Array.from({ length: 6 }, () => deferred<number>());
      let active = 0;
      let peak = 0;

      const tasks = gates.map((g, i) =>
        streamer.enqueue({
          key: `asset-${i}`,
          priority: STREAM_PRIORITY.NEAR,
          estimatedBytes: 1024,
          load: async () => {
            active += 1;
            if (active > peak) peak = active;
            try {
              return await g.promise;
            } finally {
              active -= 1;
            }
          },
        }),
      );

      await new Promise((r) => setTimeout(r, 10));
      assert.equal(streamer.getStats().inFlight, expectedCap);
      assert.equal(streamer.getStats().queued, 6 - expectedCap);
      assert.equal(peak, expectedCap);

      gates.forEach((g, i) => g.resolve(i));
      const results = await Promise.all(tasks);
      assert.deepEqual(results, [0, 1, 2, 3, 4, 5]);
      assert.equal(streamer.getStats().peakConcurrency, expectedCap);
      assert.equal(streamer.getStats().inFlight, 0);
      assert.equal(streamer.getStats().queued, 0);
      streamer.dispose();
    }
  });

  it("schedules queued tasks in strict priority order (CORE -> NEAR -> BACKGROUND, FIFO within tier)", async () => {
    const streamer = new AssetStreamer({ maxConcurrency: 1 });
    const blocker = deferred<void>();
    const started: string[] = [];

    const first = streamer.enqueue({
      key: "blocker",
      priority: STREAM_PRIORITY.CORE,
      load: async () => {
        started.push("blocker");
        await blocker.promise;
        return "blocker";
      },
    });

    const pBg1 = streamer.enqueue({
      key: "bg-1",
      priority: STREAM_PRIORITY.BACKGROUND,
      load: async () => {
        started.push("bg-1");
        return "bg-1";
      },
    });
    const pNear1 = streamer.enqueue({
      key: "near-1",
      priority: STREAM_PRIORITY.NEAR,
      load: async () => {
        started.push("near-1");
        return "near-1";
      },
    });
    const pCore1 = streamer.enqueue({
      key: "core-1",
      priority: STREAM_PRIORITY.CORE,
      load: async () => {
        started.push("core-1");
        return "core-1";
      },
    });
    const pNear2 = streamer.enqueue({
      key: "near-2",
      priority: STREAM_PRIORITY.NEAR,
      load: async () => {
        started.push("near-2");
        return "near-2";
      },
    });
    const pBg2 = streamer.enqueue({
      key: "bg-2",
      priority: STREAM_PRIORITY.BACKGROUND,
      load: async () => {
        started.push("bg-2");
        return "bg-2";
      },
    });

    blocker.resolve();
    await Promise.all([first, pBg1, pNear1, pCore1, pNear2, pBg2]);
    assert.deepEqual(started, ["blocker", "core-1", "near-1", "near-2", "bg-1", "bg-2"]);
    streamer.dispose();
  });

  it("cancels queued/in-flight tasks on map switch (advanceEpoch) and blocks stale callbacks", async () => {
    const streamer = new AssetStreamer({ maxConcurrency: 1 });
    const inFlightGate = deferred<string>();
    const committed: string[] = [];
    const disposedLate: string[] = [];
    let abortedFlag = false;

    const oldInFlight = streamer.enqueue({
      key: "old-map-mesh",
      priority: STREAM_PRIORITY.CORE,
      estimatedBytes: 4096,
      load: async (ctx) => {
        ctx.signal.addEventListener("abort", () => {
          abortedFlag = true;
        });
        return await inFlightGate.promise;
      },
      onCommit: (v) => committed.push(`old:${v}`),
      dispose: (v) => disposedLate.push(v),
    });

    const oldQueued = streamer.enqueue({
      key: "old-map-tex",
      priority: STREAM_PRIORITY.BACKGROUND,
      load: async () => "should-never-run",
      onCommit: (v) => committed.push(`old-q:${v}`),
    });

    await new Promise((r) => setTimeout(r, 5));
    const newEpoch = streamer.advanceEpoch("switch-to-island");
    assert.equal(newEpoch, 1);
    assert.equal(abortedFlag, true);

    await assert.rejects(() => oldQueued, StreamCancelledError);

    // Late resolution from the previous epoch must NOT commit or pollute residents.
    inFlightGate.resolve("stale-glb");
    await assert.rejects(() => oldInFlight, StreamCancelledError);
    assert.deepEqual(disposedLate, ["stale-glb"]);
    assert.equal(streamer.hasResident("old-map-mesh"), false);

    // New epoch task commits normally without crosstalk.
    const fresh = await streamer.enqueue({
      key: "island-pier",
      priority: STREAM_PRIORITY.CORE,
      estimatedBytes: 2048,
      load: async () => "pier-ok",
      onCommit: (v) => committed.push(`new:${v}`),
    });
    assert.equal(fresh, "pier-ok");
    assert.deepEqual(committed, ["new:pier-ok"]);
    assert.ok(streamer.getStats().lastCancelLatencyMs >= 0);
    streamer.dispose();
  });

  it("enforces ref-counted LRU byte budget and invokes dispose() only on zero-ref entries", () => {
    const disposed: string[] = [];
    const streamer = new AssetStreamer({ maxBytes: 100 });

    streamer.registerResident("a", "val-a", 40, (v) => disposed.push(v), 0);
    streamer.registerResident("b", "val-b", 40, (v) => disposed.push(v), 1); // pinned
    assert.equal(streamer.getStats().residentBytes, 80);

    // Adding "c" (40B) exceeds 100B -> "a" (zero refs, oldest) must be evicted.
    streamer.registerResident("c", "val-c", 40, (v) => disposed.push(v), 0);
    assert.deepEqual(disposed, ["val-a"]);
    assert.equal(streamer.hasResident("a"), false);
    assert.equal(streamer.hasResident("b"), true);
    assert.equal(streamer.hasResident("c"), true);
    assert.equal(streamer.getStats().residentBytes, 80);

    // Releasing "b" keeps it until budget pressure arrives.
    streamer.release("b");
    streamer.registerResident("d", "val-d", 40, (v) => disposed.push(v), 1);
    assert.equal(streamer.getStats().residentBytes, 80);
    assert.equal(streamer.hasResident("b"), false);
    assert.deepEqual(disposed, ["val-a", "val-b"]);

    // Full dispose cleans remaining residents.
    streamer.dispose();
    assert.equal(streamer.getStats().residentBytes, 0);
    assert.equal(streamer.getStats().residentCount, 0);
    assert.ok(disposed.includes("val-c"));
    assert.ok(disposed.includes("val-d"));
  });

  it("selects KTX2 when supported and falls back cleanly to WebP -> PNG", () => {
    const entry: TextureManifestEntry = {
      id: "office-marble",
      channel: "orm",
      ktx2: { url: "/tex/office-marble-orm.ktx2", bytes: 180_000, width: 1024, height: 1024 },
      webp: { url: "/tex/office-marble-orm.webp", bytes: 240_000, width: 1024, height: 1024 },
      png: { url: "/tex/office-marble-orm.png", bytes: 680_000, width: 1024, height: 1024 },
    };

    const sKtx2 = selectTextureVariant(entry, detectTextureSupport(true, true));
    assert.equal(sKtx2?.format, "ktx2");
    assert.equal(sKtx2?.fallbackUsed, false);

    const sWebp = selectTextureVariant(entry, detectTextureSupport(false, true));
    assert.equal(sWebp?.format, "webp");
    assert.equal(sWebp?.fallbackUsed, true);

    const sPng = selectTextureVariant(entry, detectTextureSupport(false, false));
    assert.equal(sPng?.format, "png");
    assert.equal(sPng?.fallbackUsed, true);

    const empty = selectTextureVariant(
      { id: "empty", channel: "normal" },
      detectTextureSupport(true, true),
    );
    assert.equal(empty, null);
  });
});
