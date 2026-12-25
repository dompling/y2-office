import { useState } from "react";
import {
  LIVE_FEED_EMPTY_TEXT,
  formatLiveFeedTime,
  initialLiveFeedCollapsed,
  toggleLiveFeedCollapsed,
  type LiveFeedItem,
} from "./liveFeed";

export interface LiveFeedProps {
  readonly items: readonly LiveFeedItem[];
  readonly hidden?: boolean;
}

export function LiveFeed({ items, hidden = false }: LiveFeedProps) {
  const [collapsed, setCollapsed] = useState<boolean>(initialLiveFeedCollapsed);

  if (hidden) return null;

  return (
    <aside
      className={"live-feed-host" + (collapsed ? " is-collapsed" : "")}
      data-live-feed=""
      data-collapsed={collapsed ? "true" : "false"}
      aria-label="直播动态"
    >
      {collapsed ? (
        <button
          type="button"
          className="live-feed-pill"
          data-live-feed-toggle=""
          aria-expanded="false"
          aria-label="展开直播动态"
          onClick={() => setCollapsed(toggleLiveFeedCollapsed)}
        >
          <span className="live-feed-dot" aria-hidden="true" />
          <span>直播动态</span>
          {items.length > 0 && <span className="live-feed-count">{items.length}</span>}
        </button>
      ) : (
        <section className="live-feed-card" data-live-feed-panel="">
          <header className="live-feed-head">
            <div className="live-feed-title-wrap">
              <span className="live-feed-dot" aria-hidden="true" />
              <span className="live-feed-title">直播动态</span>
              {items.length > 0 && <span className="live-feed-count">{items.length}</span>}
            </div>
            <button
              type="button"
              className="live-feed-collapse"
              data-live-feed-toggle=""
              aria-expanded="true"
              aria-label="收起直播动态"
              onClick={() => setCollapsed(toggleLiveFeedCollapsed)}
            >
              收起
            </button>
          </header>

          {items.length === 0 ? (
            <div className="live-feed-empty" role="status" data-live-feed-empty="">
              {LIVE_FEED_EMPTY_TEXT}
            </div>
          ) : (
            <ul className="live-feed-list" data-live-feed-list="">
              {items.map((item) => {
                const time = formatLiveFeedTime(item.createdAt);
                return (
                  <li
                    key={item.key}
                    className="live-feed-item"
                    data-feed-source={item.source}
                  >
                    <div className="live-feed-meta">
                      <span
                        className={"live-feed-tag live-feed-tag-" + item.source}
                      >
                        {item.pinned ? "置顶" : item.sourceLabel}
                      </span>
                      {item.member && (
                        <span className="live-feed-member">{item.member}</span>
                      )}
                      {time && <time className="live-feed-time">{time}</time>}
                    </div>
                    <div className="live-feed-text">{item.title}</div>
                    {item.summary && (
                      <div className="live-feed-summary">{item.summary}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </aside>
  );
}
