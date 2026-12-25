/**
 * Pure data layer for the Y2 Office live activity feed (MVP 4C).
 *
 * Normalizes real office records (tasks, announcements, speeches, activity)
 * into a deduplicated, chronologically ordered, bounded feed.
 * Never fabricates placeholder messages when no real records exist.
 */

export const LIVE_FEED_MAX_ITEMS = 30;
export const LIVE_FEED_EMPTY_TEXT = "暂无实时动态";

export type LiveFeedSource = "task" | "announcement" | "speech" | "activity";

export const LIVE_FEED_SOURCE_LABEL: Record<LiveFeedSource, string> = {
  task: "任务",
  announcement: "公告",
  speech: "发言",
  activity: "动态",
};

const SOURCE_ORDER: Record<LiveFeedSource, number> = {
  announcement: 0,
  task: 1,
  speech: 2,
  activity: 3,
};

const TASK_STATUS_LABEL: Record<string, string> = {
  discussing: "讨论中",
  concluded: "已定结论",
  boss_doing: "推进中",
  done: "已完成",
};

export interface LiveFeedTaskInput {
  readonly id: number;
  readonly title: string;
  readonly status?: string;
  readonly createdAt: string;
  readonly conclusionAt?: string | null;
  readonly completedAt?: string | null;
}

export interface LiveFeedAnnouncementInput {
  readonly id: number;
  readonly title: string;
  readonly body?: string;
  readonly pinned?: boolean;
  readonly createdAt: string;
}

export interface LiveFeedSpeechInput {
  readonly id: number;
  readonly authorName: string;
  readonly authorRole?: string;
  readonly kind?: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface LiveFeedActivityInput {
  readonly id: number;
  readonly text: string;
  readonly createdAt: string;
}

export interface LiveFeedInput {
  readonly tasks?: readonly LiveFeedTaskInput[];
  readonly announcements?: readonly LiveFeedAnnouncementInput[];
  readonly speeches?: readonly LiveFeedSpeechInput[];
  readonly activity?: readonly LiveFeedActivityInput[];
}

export interface LiveFeedItem {
  readonly key: string;
  readonly id: number;
  readonly source: LiveFeedSource;
  readonly sourceLabel: string;
  readonly title: string;
  readonly summary?: string;
  readonly member?: string;
  readonly pinned?: boolean;
  readonly createdAt: string;
  readonly timestampMs: number;
}

export function resolveLiveFeedEnabled(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  if (!raw) return true;
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const flag = params.get("livefeed");
  if (flag === null) return true;
  const normalized = flag.trim().toLowerCase();
  if (normalized === "0" || normalized === "false" || normalized === "off") return false;
  return true;
}

export function initialLiveFeedCollapsed(): boolean {
  return false;
}

export function toggleLiveFeedCollapsed(current: boolean): boolean {
  return !current;
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function compactText(text: string | undefined, maxLen = 72): string {
  const cleaned = (text ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const chars = Array.from(cleaned);
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join("")}…` : cleaned;
}

export function formatLiveFeedTime(iso: string): string {
  const ms = parseTimestamp(iso);
  if (ms <= 0) return "";
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Normalizes real office records into a deduplicated, newest-first list capped
 * at `maxItems` (default 30). Returns `[]` when input has no real entries.
 */
export function buildLiveFeed(
  input: LiveFeedInput,
  maxItems: number = LIVE_FEED_MAX_ITEMS,
): LiveFeedItem[] {
  const cap = Math.max(0, Math.floor(maxItems));
  if (cap === 0) return [];

  const dedupe = new Map<string, LiveFeedItem>();

  for (const task of input.tasks ?? []) {
    const title = compactText(task.title, 48);
    if (!title) continue;
    const key = `task:${task.id}`;
    const timeStr = task.completedAt || task.conclusionAt || task.createdAt;
    const statusLabel = task.status ? TASK_STATUS_LABEL[task.status] ?? task.status : "";
    const item: LiveFeedItem = {
      key,
      id: task.id,
      source: "task",
      sourceLabel: LIVE_FEED_SOURCE_LABEL.task,
      title,
      summary: statusLabel || undefined,
      createdAt: timeStr,
      timestampMs: parseTimestamp(timeStr),
    };
    const prev = dedupe.get(key);
    if (!prev || item.timestampMs >= prev.timestampMs) {
      dedupe.set(key, item);
    }
  }

  for (const ann of input.announcements ?? []) {
    const title = compactText(ann.title, 48);
    if (!title) continue;
    const key = `announcement:${ann.id}`;
    const summary = compactText(ann.body, 64);
    const item: LiveFeedItem = {
      key,
      id: ann.id,
      source: "announcement",
      sourceLabel: LIVE_FEED_SOURCE_LABEL.announcement,
      title,
      summary: summary || undefined,
      pinned: ann.pinned === true ? true : undefined,
      createdAt: ann.createdAt,
      timestampMs: parseTimestamp(ann.createdAt),
    };
    const prev = dedupe.get(key);
    if (!prev || item.timestampMs >= prev.timestampMs) {
      dedupe.set(key, item);
    }
  }

  for (const speech of input.speeches ?? []) {
    const body = compactText(speech.body, 64);
    if (!body) continue;
    const key = `speech:${speech.id}`;
    const member = compactText(speech.authorName, 20) || undefined;
    const item: LiveFeedItem = {
      key,
      id: speech.id,
      source: "speech",
      sourceLabel: LIVE_FEED_SOURCE_LABEL.speech,
      title: body,
      member,
      createdAt: speech.createdAt,
      timestampMs: parseTimestamp(speech.createdAt),
    };
    const prev = dedupe.get(key);
    if (!prev || item.timestampMs >= prev.timestampMs) {
      dedupe.set(key, item);
    }
  }

  for (const act of input.activity ?? []) {
    const text = compactText(act.text, 72);
    if (!text) continue;
    const key = `activity:${act.id}`;
    const item: LiveFeedItem = {
      key,
      id: act.id,
      source: "activity",
      sourceLabel: LIVE_FEED_SOURCE_LABEL.activity,
      title: text,
      createdAt: act.createdAt,
      timestampMs: parseTimestamp(act.createdAt),
    };
    const prev = dedupe.get(key);
    if (!prev || item.timestampMs >= prev.timestampMs) {
      dedupe.set(key, item);
    }
  }

  const list = Array.from(dedupe.values());
  list.sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    const orderDiff = SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source];
    if (orderDiff !== 0) return orderDiff;
    return b.id - a.id;
  });

  return list.slice(0, cap);
}
