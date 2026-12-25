import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LIVE_FEED_EMPTY_TEXT,
  LIVE_FEED_MAX_ITEMS,
  buildLiveFeed,
  formatLiveFeedTime,
  initialLiveFeedCollapsed,
  resolveLiveFeedEnabled,
  toggleLiveFeedCollapsed,
} from "../client/src/ui/liveFeed";

describe("liveFeed MVP (4C)", () => {
  it("parses ?livefeed=0|1 feature flag and defaults to expanded", () => {
    assert.equal(resolveLiveFeedEnabled(""), true);
    assert.equal(resolveLiveFeedEnabled("?livefeed=1"), true);
    assert.equal(resolveLiveFeedEnabled("?livefeed=0"), false);
    assert.equal(resolveLiveFeedEnabled("?foo=bar&livefeed=false"), false);
    assert.equal(resolveLiveFeedEnabled("?livefeed=OFF"), false);

    assert.equal(initialLiveFeedCollapsed(), false);
    assert.equal(toggleLiveFeedCollapsed(false), true);
    assert.equal(toggleLiveFeedCollapsed(true), false);
  });

  it("returns empty array with zero fabricated messages when no real records exist", () => {
    assert.equal(LIVE_FEED_EMPTY_TEXT, "暂无实时动态");
    assert.deepEqual(buildLiveFeed({}), []);
    assert.deepEqual(
      buildLiveFeed({ tasks: [], announcements: [], speeches: [], activity: [] }),
      [],
    );
    assert.deepEqual(
      buildLiveFeed({
        tasks: [{ id: 1, title: "   ", createdAt: "2026-12-25T10:00:00.000Z" }],
        activity: [{ id: 2, text: "", createdAt: "2026-12-25T10:00:00.000Z" }],
      }),
      [],
    );
  });

  it("normalizes tasks, announcements, speeches, and activity in newest-first order", () => {
    const items = buildLiveFeed({
      tasks: [
        {
          id: 10,
          title: "流式管线 4A 验收",
          status: "done",
          createdAt: "2026-12-25T08:00:00.000Z",
          completedAt: "2026-12-25T10:30:00.000Z",
        },
      ],
      announcements: [
        {
          id: 3,
          title: "本周发版说明",
          body: "合入 4A 流式调度器",
          pinned: true,
          createdAt: "2026-12-25T10:20:00.000Z",
        },
      ],
      speeches: [
        {
          id: 7,
          authorName: "大宝",
          body: "补丁已回归通过",
          createdAt: "2026-12-25T10:25:00.000Z",
        },
      ],
      activity: [
        {
          id: 99,
          text: "Space 构建已启动",
          createdAt: "2026-12-25T10:15:00.000Z",
        },
      ],
    });

    assert.equal(items.length, 4);
    assert.deepEqual(
      items.map((i) => i.key),
      ["task:10", "speech:7", "announcement:3", "activity:99"],
    );
    assert.equal(items[0]?.sourceLabel, "任务");
    assert.equal(items[0]?.summary, "已完成");
    assert.equal(items[1]?.member, "大宝");
    assert.equal(items[2]?.pinned, true);
    assert.equal(items[3]?.sourceLabel, "动态");
  });

  it("deduplicates entries by source:id and keeps the newer timestamp", () => {
    const items = buildLiveFeed({
      tasks: [
        {
          id: 42,
          title: "旧状态",
          status: "discussing",
          createdAt: "2026-12-25T09:00:00.000Z",
        },
        {
          id: 42,
          title: "新状态",
          status: "done",
          createdAt: "2026-12-25T09:00:00.000Z",
          completedAt: "2026-12-25T11:00:00.000Z",
        },
      ],
    });
    assert.equal(items.length, 1);
    assert.equal(items[0]?.title, "新状态");
    assert.equal(items[0]?.summary, "已完成");
  });

  it("caps output strictly at LIVE_FEED_MAX_ITEMS (30) retaining newest entries", () => {
    const activity = Array.from({ length: 45 }, (_, i) => ({
      id: i + 1,
      text: `事件 ${i + 1}`,
      createdAt: new Date(Date.UTC(2026, 11, 25, 0, i, 0)).toISOString(),
    }));
    const items = buildLiveFeed({ activity });
    assert.equal(LIVE_FEED_MAX_ITEMS, 30);
    assert.equal(items.length, 30);
    assert.equal(items[0]?.id, 45);
    assert.equal(items[29]?.id, 16);
  });

  it("formats valid ISO timestamps safely and returns empty string for invalid input", () => {
    assert.match(formatLiveFeedTime("2026-12-25T10:05:00.000Z"), /^\d{2}:\d{2}$/);
    assert.equal(formatLiveFeedTime("not-a-date"), "");
    assert.equal(formatLiveFeedTime(""), "");
  });
});
