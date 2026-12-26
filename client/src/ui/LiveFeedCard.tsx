import { useEffect, useState } from "react";
import { BOSS_AVATAR, avatarForMember, onAvatarError } from "../avatars";
import {
  LIVE_FEED_EMPTY_TEXT,
  initialLiveFeedCollapsed,
  toggleLiveFeedCollapsed,
  type LiveFeedItem,
} from "./liveFeed";

export interface LiveFeedProps {
  readonly items: readonly LiveFeedItem[];
  readonly hidden?: boolean;
}

const MAX_VISIBLE_PC = 3;
const ROTATE_INTERVAL_MS = 4600;

export function LiveFeed({ items, hidden = false }: LiveFeedProps) {
  const [collapsed, setCollapsed] = useState<boolean>(initialLiveFeedCollapsed);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (collapsed || items.length <= MAX_VISIBLE_PC) return;
    const id = setInterval(() => setTick((t) => t + 1), ROTATE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [collapsed, items.length]);

  if (hidden) return null;

  const visibleCount = Math.min(MAX_VISIBLE_PC, items.length);
  const visible: LiveFeedItem[] = [];
  for (let i = 0; i < visibleCount; i += 1) {
    const item = items[(tick + i) % items.length];
    if (item) visible.push(item);
  }

  return (
    <aside
      className={"live-feed-host" + (collapsed ? " is-collapsed" : "")}
      data-live-feed=""
      data-live-feed-variant="compact-glass"
      data-collapsed={collapsed ? "true" : "false"}
      aria-label="直播动态"
    >
      <button
        type="button"
        className="live-feed-toggle"
        aria-expanded={!collapsed}
        aria-label={collapsed ? "展开动态" : "收起动态"}
        onClick={() => setCollapsed(toggleLiveFeedCollapsed)}
      >
        <span className="live-feed-dot" aria-hidden="true" />
        <span>{collapsed ? "动态" : "动态"}</span>
        {collapsed && items.length > 0 && (
          <span className="live-feed-count">{items.length}</span>
        )}
      </button>

      {!collapsed &&
        (items.length === 0 ? (
          <div className="live-feed-empty" role="status">
            {LIVE_FEED_EMPTY_TEXT}
          </div>
        ) : (
          <ul className="live-feed-list">
            {visible.map((item) => {
              const name = item.member || (item.pinned ? "置顶" : item.sourceLabel);
              const avatar = /老板|安静/.test(name) ? BOSS_AVATAR : avatarForMember(name);
              const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "Y";
              return (
                <li
                  key={item.key + "-" + tick}
                  className="live-feed-item"
                  data-feed-source={item.source}
                >
                  <span
                    className={"live-feed-avatar live-feed-avatar-" + item.source}
                    aria-hidden="true"
                  >
                    {avatar ? <img src={avatar.url} alt="" onError={onAvatarError} style={{objectPosition:avatar.objPos}} /> : initial}
                  </span>
                  <span className="live-feed-body">
                    <span className="live-feed-member">{name}</span>
                    <span className="live-feed-text">{item.title}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ))}
    </aside>
  );
}
