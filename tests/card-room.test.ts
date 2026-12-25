import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CARD_ROOM_EMPTY_MEMBERS_TEXT,
  CARD_ROOM_MAX_SEATS,
  CARD_ROOM_STARTING_CHIPS,
  cardKey,
  createCardRoomState,
  createDeck,
  leaveSeat,
  playerAction,
  resetHand,
  resolveCardRoomEnabled,
  seatMember,
  seatedPlayers,
  shuffleDeck,
  startHand,
} from "../client/src/plugins/cardRoom";

describe("cardRoom MVP (4D)", () => {
  it("parses ?cardroom=0|1 feature flag accurately", () => {
    assert.equal(resolveCardRoomEnabled(""), true);
    assert.equal(resolveCardRoomEnabled("?cardroom=1"), true);
    assert.equal(resolveCardRoomEnabled("?cardroom=0"), false);
    assert.equal(resolveCardRoomEnabled("?foo=bar&cardroom=false"), false);
    assert.equal(resolveCardRoomEnabled("?cardroom=OFF"), false);
  });

  it("starts with empty seats and zero fabricated match history", () => {
    assert.equal(CARD_ROOM_EMPTY_MEMBERS_TEXT, "暂无可选成员，等待加入");
    const state = createCardRoomState();
    assert.equal(state.phase, "waiting");
    assert.equal(state.handNumber, 0);
    assert.equal(state.pot, 0);
    assert.equal(seatedPlayers(state).length, 0);
    assert.equal(state.seats.length, CARD_ROOM_MAX_SEATS);
    assert.equal(state.communityCards.length, 0);

    // Cannot deal with < 2 players.
    const stillWaiting = startHand(state, 42);
    assert.equal(stillWaiting.phase, "waiting");
    assert.equal(stillWaiting.handNumber, 0);
  });

  it("deduplicates seats, enforces 6-seat cap, and handles leaving cleanly", () => {
    let state = createCardRoomState();
    state = seatMember(state, { id: 1, name: "安静" });
    state = seatMember(state, { id: 1, name: "安静" }); // duplicate ignored
    assert.equal(seatedPlayers(state).length, 1);

    for (let i = 2; i <= 7; i += 1) {
      state = seatMember(state, { id: i, name: `成员${i}` });
    }
    assert.equal(seatedPlayers(state).length, CARD_ROOM_MAX_SEATS);
    assert.equal(
      state.seats.some((s) => s?.memberId === 7),
      false,
    );

    state = leaveSeat(state, 1);
    assert.equal(seatedPlayers(state).length, 5);
  });

  it("builds a unique 52-card deck with reproducible shuffle", () => {
    const deck = createDeck();
    assert.equal(deck.length, 52);
    assert.equal(new Set(deck.map(cardKey)).size, 52);

    const s1 = shuffleDeck(deck, 12345);
    const s2 = shuffleDeck(deck, 12345);
    assert.equal(s1.length, 52);
    assert.equal(new Set(s1.map(cardKey)).size, 52);
    assert.deepEqual(s1.map(cardKey), s2.map(cardKey));
  });

  it("advances full Texas Holdem street flow without duplicate cards", () => {
    let state = createCardRoomState();
    state = seatMember(state, { id: 1, name: "安静" });
    state = seatMember(state, { id: 2, name: "大宝" });
    state = startHand(state, 99);

    assert.equal(state.phase, "preflop");
    assert.equal(state.handNumber, 1);
    assert.equal(state.communityCards.length, 0);

    // Check card conservation: hole + community + deck === 52 unique cards.
    const allKeys = [
      ...seatedPlayers(state).flatMap((s) => s.holeCards),
      ...state.communityCards,
      ...state.deck,
    ].map(cardKey);
    assert.equal(allKeys.length, 52);
    assert.equal(new Set(allKeys).size, 52);

    // preflop -> flop (3 community cards)
    state = playerAction(state, 1, "check");
    state = playerAction(state, 2, "check");
    assert.equal(state.phase, "flop");
    assert.equal(state.communityCards.length, 3);

    // flop -> turn (4 community cards)
    state = playerAction(state, 1, "raise", 200);
    state = playerAction(state, 2, "check"); // calls 200
    assert.equal(state.phase, "turn");
    assert.equal(state.communityCards.length, 4);
    assert.equal(state.pot, 400);

    // turn -> river (5 community cards)
    state = playerAction(state, 1, "check");
    state = playerAction(state, 2, "check");
    assert.equal(state.phase, "river");
    assert.equal(state.communityCards.length, 5);

    // river -> showdown
    state = playerAction(state, 1, "check");
    state = playerAction(state, 2, "check");
    assert.equal(state.phase, "showdown");
    assert.equal(state.activeSeatIndex, null);

    // reset keeps seats and chip stacks
    state = resetHand(state);
    assert.equal(state.phase, "waiting");
    assert.equal(state.pot, 0);
    assert.equal(state.seats[0]?.chips, CARD_ROOM_STARTING_CHIPS - 200);
    assert.equal(state.seats[1]?.chips, CARD_ROOM_STARTING_CHIPS - 200);
  });

  it("prevents negative chips and settles immediately on fold", () => {
    let state = createCardRoomState();
    state = seatMember(state, { id: 1, name: "安静" });
    state = seatMember(state, { id: 2, name: "大宝" });
    state = startHand(state, 7);

    // Over-raise caps at player's chip stack (never negative).
    state = playerAction(state, 1, "raise", 99999);
    assert.equal(state.seats[0]?.chips, 0);
    assert.equal(state.pot, CARD_ROOM_STARTING_CHIPS);

    // Fold ends hand immediately in showdown.
    state = playerAction(state, 2, "fold");
    assert.equal(state.phase, "showdown");
    assert.equal(state.activeSeatIndex, null);
  });
});
