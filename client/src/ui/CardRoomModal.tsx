import { useState } from "react";
import {
  CARD_ROOM_DEFAULT_RAISE,
  CARD_ROOM_EMPTY_MEMBERS_TEXT,
  CARD_ROOM_PHASE_LABEL,
  CARD_ROOM_PLUGIN_META,
  cardKey,
  createCardRoomState,
  formatCard,
  isRedCard,
  leaveSeat,
  playerAction,
  resetHand,
  seatMember,
  seatedPlayers,
  startHand,
  type CardRoomMemberInput,
  type CardRoomState,
} from "../plugins/cardRoom";

export interface CardRoomModalProps {
  readonly members: readonly CardRoomMemberInput[];
  readonly hidden?: boolean;
}

export function CardRoomModal({ members, hidden = false }: CardRoomModalProps) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<CardRoomState>(createCardRoomState);

  if (hidden) return null;

  const seated = seatedPlayers(state);
  const seatedIds = new Set(seated.map((s) => s.memberId));
  const activeSeat =
    state.activeSeatIndex !== null ? state.seats[state.activeSeatIndex] ?? null : null;
  const canStart = state.phase === "waiting" && seated.length >= 2;

  return (
    <>
      <button
        type="button"
        className="card-room-entry"
        data-cardroom-entry=""
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="card-room-entry-dot" aria-hidden="true" />
        <span>{CARD_ROOM_PLUGIN_META.label}</span>
        {seated.length > 0 && <span className="card-room-entry-count">{seated.length}/6</span>}
      </button>

      {open && (
        <div
          className="card-room-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Y2 棋牌室"
          data-cardroom-modal=""
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <section className="card-room-panel">
            <header className="card-room-head">
              <div>
                <div className="card-room-title">{CARD_ROOM_PLUGIN_META.label} · 德州牌桌 MVP</div>
                <div className="card-room-subtitle">{CARD_ROOM_PLUGIN_META.nonMonetaryNotice}</div>
              </div>
              <button
                type="button"
                className="card-room-close"
                aria-label="返回办公室"
                onClick={() => setOpen(false)}
              >
                返回空间
              </button>
            </header>

            <div className="card-room-felt">
              <div className="card-room-status-bar">
                <span className="card-room-phase">{CARD_ROOM_PHASE_LABEL[state.phase]}</span>
                <span className="card-room-pot">底池 {state.pot}</span>
                {state.handNumber > 0 && (
                  <span className="card-room-hand">第 {state.handNumber} 局</span>
                )}
              </div>

              <div className="card-room-board" aria-label="公共牌">
                {state.communityCards.length === 0 ? (
                  <span className="card-room-board-empty">公共牌区</span>
                ) : (
                  state.communityCards.map((c) => (
                    <span
                      key={cardKey(c)}
                      className={"card-room-card" + (isRedCard(c) ? " is-red" : "")}
                    >
                      {formatCard(c)}
                    </span>
                  ))
                )}
              </div>

              <div className="card-room-seats">
                {state.seats.map((seat, idx) => {
                  const isActive = state.activeSeatIndex === idx;
                  if (!seat) {
                    return (
                      <div key={idx} className="card-room-seat is-empty">
                        <span className="card-room-seat-idx">{idx + 1} 号空座</span>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={seat.memberId}
                      className={
                        "card-room-seat" +
                        (isActive ? " is-active" : "") +
                        (seat.folded ? " is-folded" : "")
                      }
                    >
                      <div className="card-room-seat-top">
                        <strong>{seat.memberName}</strong>
                        <span className="card-room-chips">{seat.chips}</span>
                      </div>
                      <div className="card-room-seat-cards">
                        {seat.holeCards.length === 0 ? (
                          <span className="card-room-seat-wait">等待发牌</span>
                        ) : (
                          seat.holeCards.map((c) => (
                            <span
                              key={cardKey(c)}
                              className={"card-room-card is-sm" + (isRedCard(c) ? " is-red" : "")}
                            >
                              {formatCard(c)}
                            </span>
                          ))
                        )}
                      </div>
                      <button
                        type="button"
                        className="card-room-leave"
                        onClick={() => setState((prev) => leaveSeat(prev, seat.memberId))}
                      >
                        离座
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="card-room-note" role="status">
                {state.note}
              </div>
            </div>

            <div className="card-room-controls">
              {state.phase === "waiting" && (
                <button
                  type="button"
                  className="card-room-btn is-primary"
                  disabled={!canStart}
                  onClick={() => setState((prev) => startHand(prev))}
                >
                  开始本局
                </button>
              )}
              {state.phase === "showdown" && (
                <button
                  type="button"
                  className="card-room-btn is-primary"
                  onClick={() => setState((prev) => resetHand(prev))}
                >
                  下一局
                </button>
              )}
              {activeSeat && state.phase !== "waiting" && state.phase !== "showdown" && (
                <>
                  <span className="card-room-turn">轮到：{activeSeat.memberName}</span>
                  <button
                    type="button"
                    className="card-room-btn"
                    onClick={() => setState((prev) => playerAction(prev, activeSeat.memberId, "check"))}
                  >
                    {state.currentBet > activeSeat.currentBet ? "跟注" : "过牌"}
                  </button>
                  <button
                    type="button"
                    className="card-room-btn is-brass"
                    disabled={activeSeat.chips <= 0}
                    onClick={() =>
                      setState((prev) =>
                        playerAction(prev, activeSeat.memberId, "raise", CARD_ROOM_DEFAULT_RAISE),
                      )
                    }
                  >
                    加注 +{CARD_ROOM_DEFAULT_RAISE}
                  </button>
                  <button
                    type="button"
                    className="card-room-btn is-danger"
                    onClick={() => setState((prev) => playerAction(prev, activeSeat.memberId, "fold"))}
                  >
                    弃牌
                  </button>
                </>
              )}
            </div>

            <div className="card-room-roster">
              <div className="card-room-roster-title">办公室成员入座</div>
              {members.length === 0 ? (
                <div className="card-room-empty" data-cardroom-empty="">
                  {CARD_ROOM_EMPTY_MEMBERS_TEXT}
                </div>
              ) : (
                <div className="card-room-member-chips">
                  {members.map((m) => {
                    const isSeated = seatedIds.has(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={"card-room-member-btn" + (isSeated ? " is-seated" : "")}
                        disabled={!isSeated && seated.length >= CARD_ROOM_PLUGIN_META.maxSeats}
                        onClick={() =>
                          setState((prev) =>
                            isSeated ? leaveSeat(prev, m.id) : seatMember(prev, m),
                          )
                        }
                      >
                        {m.name} {isSeated ? "（离座）" : "（入座）"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
