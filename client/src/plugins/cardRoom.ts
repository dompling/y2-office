/**
 * Pure state engine for the Y2 Office Card Room plugin (MVP 4D).
 *
 * - Feature flag: `?cardroom=0|1` (default enabled; `0`/`false`/`off` disables).
 * - Uses real studio members as seat candidates; never fabricates players or
 *   past match records when none are present.
 * - Uses local session chips only (explicitly non-monetary).
 * - Deterministic shuffle when `seed` is provided for reproducible testing.
 */

export const CARD_ROOM_MAX_SEATS = 6;
export const CARD_ROOM_STARTING_CHIPS = 1000;
export const CARD_ROOM_DEFAULT_RAISE = 100;
export const CARD_ROOM_EMPTY_MEMBERS_TEXT = "暂无可选成员，等待加入";

export const CARD_ROOM_PLUGIN_META = {
  id: "y2-cardroom",
  label: "棋牌室",
  version: 1,
  maxSeats: CARD_ROOM_MAX_SEATS,
  nonMonetaryNotice: "本地会话筹码（非真实货币）",
} as const;

export type CardSuit = "S" | "H" | "D" | "C";
export type CardRank =
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K"
  | "A";

export interface PlayingCard {
  readonly suit: CardSuit;
  readonly rank: CardRank;
}

export type CardRoomPhase =
  | "waiting"
  | "preflop"
  | "flop"
  | "turn"
  | "river"
  | "showdown";

export type CardRoomAction = "check" | "fold" | "raise";

export interface CardRoomMemberInput {
  readonly id: number;
  readonly name: string;
  readonly role?: string;
}

export interface CardRoomSeat {
  readonly seatIndex: number;
  readonly memberId: number;
  readonly memberName: string;
  readonly role?: string;
  readonly chips: number;
  readonly currentBet: number;
  readonly folded: boolean;
  readonly acted: boolean;
  readonly holeCards: readonly PlayingCard[];
}

export interface CardRoomState {
  readonly phase: CardRoomPhase;
  readonly seats: readonly (CardRoomSeat | null)[];
  readonly deck: readonly PlayingCard[];
  readonly communityCards: readonly PlayingCard[];
  readonly pot: number;
  readonly currentBet: number;
  readonly activeSeatIndex: number | null;
  readonly handNumber: number;
  readonly note: string;
}

export const CARD_ROOM_PHASE_LABEL: Record<CardRoomPhase, string> = {
  waiting: "等待入座",
  preflop: "翻牌前",
  flop: "翻牌",
  turn: "转牌",
  river: "河牌",
  showdown: "摊牌",
};

const SUITS: readonly CardSuit[] = ["S", "H", "D", "C"];
const RANKS: readonly CardRank[] = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
];

const SUIT_SYMBOL: Record<CardSuit, string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};

export function resolveCardRoomEnabled(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  if (!raw) return true;
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  const flag = params.get("cardroom");
  if (flag === null) return true;
  const normalized = flag.trim().toLowerCase();
  if (normalized === "0" || normalized === "false" || normalized === "off") return false;
  return true;
}

export function cardKey(card: PlayingCard): string {
  return `${card.rank}${card.suit}`;
}

export function formatCard(card: PlayingCard): string {
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

export function isRedCard(card: PlayingCard): boolean {
  return card.suit === "H" || card.suit === "D";
}

export function createDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

function createRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function shuffleDeck(deck: readonly PlayingCard[], seed?: number): PlayingCard[] {
  const out = [...deck];
  const rand = createRng(seed);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a && b) {
      out[i] = b;
      out[j] = a;
    }
  }
  return out;
}

export function createCardRoomState(): CardRoomState {
  return {
    phase: "waiting",
    seats: Array.from({ length: CARD_ROOM_MAX_SEATS }, () => null),
    deck: [],
    communityCards: [],
    pot: 0,
    currentBet: 0,
    activeSeatIndex: null,
    handNumber: 0,
    note: "等待至少 2 位成员入座后开始本局",
  };
}

export function seatedPlayers(state: CardRoomState): CardRoomSeat[] {
  const result: CardRoomSeat[] = [];
  for (const s of state.seats) {
    if (s) result.push(s);
  }
  return result;
}

export function seatMember(
  state: CardRoomState,
  member: CardRoomMemberInput,
  requestedSeat?: number,
): CardRoomState {
  const name = member.name.trim();
  if (!name) return state;
  // Deduplicate: same member cannot occupy two seats.
  if (state.seats.some((s) => s !== null && s.memberId === member.id)) {
    return state;
  }

  let target = -1;
  if (
    requestedSeat !== undefined &&
    requestedSeat >= 0 &&
    requestedSeat < CARD_ROOM_MAX_SEATS &&
    state.seats[requestedSeat] === null
  ) {
    target = requestedSeat;
  } else {
    target = state.seats.findIndex((s) => s === null);
  }
  if (target < 0) return state;

  const nextSeats = [...state.seats];
  nextSeats[target] = {
    seatIndex: target,
    memberId: member.id,
    memberName: name,
    role: member.role,
    chips: CARD_ROOM_STARTING_CHIPS,
    currentBet: 0,
    folded: false,
    acted: false,
    holeCards: [],
  };
  return {
    ...state,
    seats: nextSeats,
    note: `${name} 已入座（${target + 1} 号位）`,
  };
}

export function leaveSeat(state: CardRoomState, memberId: number): CardRoomState {
  const idx = state.seats.findIndex((s) => s !== null && s.memberId === memberId);
  if (idx < 0) return state;
  const leaving = state.seats[idx];
  const nextSeats = [...state.seats];
  nextSeats[idx] = null;
  const remaining = nextSeats.filter((s): s is CardRoomSeat => s !== null);
  const mustReset = state.phase !== "waiting" && remaining.length < 2;
  return {
    ...state,
    seats: nextSeats,
    phase: mustReset ? "waiting" : state.phase,
    deck: mustReset ? [] : state.deck,
    communityCards: mustReset ? [] : state.communityCards,
    pot: mustReset ? 0 : state.pot,
    currentBet: mustReset ? 0 : state.currentBet,
    activeSeatIndex: mustReset
      ? null
      : state.activeSeatIndex === idx
        ? findNextActiveSeat(nextSeats, idx)
        : state.activeSeatIndex,
    note: leaving ? `${leaving.memberName} 已离座` : state.note,
  };
}

function findNextActiveSeat(
  seats: readonly (CardRoomSeat | null)[],
  fromIndex: number,
): number | null {
  for (let offset = 1; offset <= CARD_ROOM_MAX_SEATS; offset += 1) {
    const idx = (fromIndex + offset) % CARD_ROOM_MAX_SEATS;
    const seat = seats[idx];
    if (seat && !seat.folded) return idx;
  }
  return null;
}

export function startHand(state: CardRoomState, seed?: number): CardRoomState {
  const players = seatedPlayers(state);
  if (players.length < 2) {
    return {
      ...state,
      note: "至少需要 2 位成员入座才能发牌",
    };
  }

  const deck = shuffleDeck(createDeck(), seed);
  let cursor = 0;
  const nextSeats = state.seats.map((seat) => {
    if (!seat) return null;
    const c1 = deck[cursor++];
    const c2 = deck[cursor++];
    const holeCards: PlayingCard[] = [];
    if (c1) holeCards.push(c1);
    if (c2) holeCards.push(c2);
    return {
      ...seat,
      chips: Math.max(0, seat.chips),
      currentBet: 0,
      folded: false,
      acted: false,
      holeCards,
    };
  });

  const firstSeat = findNextActiveSeat(nextSeats, -1);
  return {
    phase: "preflop",
    seats: nextSeats,
    deck: deck.slice(cursor),
    communityCards: [],
    pot: 0,
    currentBet: 0,
    activeSeatIndex: firstSeat,
    handNumber: state.handNumber + 1,
    note: `第 ${state.handNumber + 1} 局已发牌（翻牌前）`,
  };
}

export function resetHand(state: CardRoomState): CardRoomState {
  const nextSeats = state.seats.map((seat) =>
    seat
      ? {
          ...seat,
          currentBet: 0,
          folded: false,
          acted: false,
          holeCards: [],
        }
      : null,
  );
  return {
    ...state,
    phase: "waiting",
    seats: nextSeats,
    deck: [],
    communityCards: [],
    pot: 0,
    currentBet: 0,
    activeSeatIndex: null,
    note: "等待开始下一局",
  };
}

function advanceStreet(
  state: CardRoomState,
  seats: readonly (CardRoomSeat | null)[],
  pot: number,
  notePrefix: string,
): CardRoomState {
  const resetSeats = seats.map((s) =>
    s ? { ...s, currentBet: 0, acted: false } : null,
  );
  const deck = [...state.deck];
  const community = [...state.communityCards];
  let nextPhase: CardRoomPhase = state.phase;

  if (state.phase === "preflop") {
    nextPhase = "flop";
    for (let i = 0; i < 3; i += 1) {
      const card = deck.shift();
      if (card) community.push(card);
    }
  } else if (state.phase === "flop") {
    nextPhase = "turn";
    const card = deck.shift();
    if (card) community.push(card);
  } else if (state.phase === "turn") {
    nextPhase = "river";
    const card = deck.shift();
    if (card) community.push(card);
  } else if (state.phase === "river") {
    nextPhase = "showdown";
  }

  const activeSeatIndex =
    nextPhase === "showdown" ? null : findNextActiveSeat(resetSeats, -1);

  return {
    ...state,
    phase: nextPhase,
    seats: resetSeats,
    deck,
    communityCards: community,
    pot,
    currentBet: 0,
    activeSeatIndex,
    note: `${notePrefix} · 进入${CARD_ROOM_PHASE_LABEL[nextPhase]}`,
  };
}

export function playerAction(
  state: CardRoomState,
  memberId: number,
  action: CardRoomAction,
  raiseAmount: number = CARD_ROOM_DEFAULT_RAISE,
): CardRoomState {
  if (state.phase === "waiting" || state.phase === "showdown") return state;
  const idx = state.seats.findIndex((s) => s !== null && s.memberId === memberId);
  if (idx < 0 || idx !== state.activeSeatIndex) return state;
  const seat = state.seats[idx];
  if (!seat || seat.folded) return state;

  const nextSeats = [...state.seats];
  let pot = state.pot;
  let currentBet = state.currentBet;
  let updated: CardRoomSeat;
  let note: string;

  if (action === "fold") {
    updated = { ...seat, folded: true, acted: true };
    note = `${seat.memberName} 弃牌`;
  } else if (action === "raise") {
    const safeRaise = Math.max(0, Math.floor(raiseAmount));
    const targetBet = currentBet + safeRaise;
    const needed = Math.max(0, targetBet - seat.currentBet);
    const paid = Math.min(seat.chips, needed);
    pot += paid;
    const nextSeatBet = seat.currentBet + paid;
    currentBet = Math.max(currentBet, nextSeatBet);
    updated = {
      ...seat,
      chips: Math.max(0, seat.chips - paid),
      currentBet: nextSeatBet,
      acted: true,
    };
    note = paid > 0 ? `${seat.memberName} 加注 ${paid}` : `${seat.memberName} 过牌`;
  } else {
    const needed = Math.max(0, currentBet - seat.currentBet);
    const paid = Math.min(seat.chips, needed);
    pot += paid;
    updated = {
      ...seat,
      chips: Math.max(0, seat.chips - paid),
      currentBet: seat.currentBet + paid,
      acted: true,
    };
    note = paid > 0 ? `${seat.memberName} 跟注 ${paid}` : `${seat.memberName} 过牌`;
  }

  nextSeats[idx] = updated;

  const activePlayers = nextSeats.filter(
    (s): s is CardRoomSeat => s !== null && !s.folded,
  );
  if (activePlayers.length <= 1) {
    return {
      ...state,
      phase: "showdown",
      seats: nextSeats,
      pot,
      currentBet,
      activeSeatIndex: null,
      note:
        activePlayers.length === 1 && activePlayers[0]
          ? `${note} · ${activePlayers[0].memberName} 胜出（摊牌）`
          : `${note} · 本局结束`,
    };
  }

  const allSettled = activePlayers.every(
    (s) => s.acted && (s.currentBet === currentBet || s.chips === 0),
  );
  if (allSettled) {
    return advanceStreet(
      { ...state, currentBet },
      nextSeats,
      pot,
      note,
    );
  }

  const nextActive = findNextActiveSeat(nextSeats, idx);
  return {
    ...state,
    seats: nextSeats,
    pot,
    currentBet,
    activeSeatIndex: nextActive,
    note,
  };
}
