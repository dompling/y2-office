import { useEffect, useState } from "react";
import { LIVE_FEED_EMPTY_TEXT, formatLiveFeedTime, initialLiveFeedCollapsed, toggleLiveFeedCollapsed, type LiveFeedItem } from "./liveFeed";
export interface LiveFeedProps { readonly items: readonly LiveFeedItem[]; readonly hidden?: boolean; }
export function LiveFeed({ items, hidden = false }: LiveFeedProps) {
  const [collapsed, setCollapsed] = useState<boolean>(initialLiveFeedCollapsed);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (collapsed || items.length <= 4) return; const id = setInterval(() => setTick(t => t + 1), 4200); return () => clearInterval(id); }, [collapsed, items.length]);
  if (hidden) return null;
  const visible = items.length === 0 ? [] : Array.from({length: Math.min(4, items.length)}, (_, i) => items[(tick + i) % items.length]!);
  return (
    <aside className="live-feed-host" data-live-feed="" aria-label="直播动态">
      <button type="button" className="live-feed-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(toggleLiveFeedCollapsed)}>
        <span className="live-feed-dot" aria-hidden="true" />直播动态{collapsed && items.length > 0 ? ` ${items.length}` : ""}
      </button>
      {!collapsed && (items.length === 0
        ? <div className="live-feed-empty">{LIVE_FEED_EMPTY_TEXT}</div>
        : <ul className="live-feed-list">{visible.map(item => (
            <li key={item.key + "-" + tick} className="live-feed-item" data-feed-source={item.source}>
              <span className="live-feed-avatar" aria-hidden="true">{(item.member || item.sourceLabel || "Y").slice(0,1)}</span>
              <span className="live-feed-body">
                {item.member && <span className="live-feed-member">{item.member}</span>}
                <span className="live-feed-tag">{item.pinned ? "置顶" : item.sourceLabel}</span>
                {item.title}
                {formatLiveFeedTime(item.createdAt) && <span className="live-feed-time">{formatLiveFeedTime(item.createdAt)}</span>}
              </span>
            </li>))}</ul>)}
    </aside>
  );
}
