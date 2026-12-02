import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_SETTINGS, type Card, type RoomSettings } from '@kachuful/shared';
import {
  EngineError,
  advanceAfterTrick,
  buildRoundSchedule,
  calculateRoundPoints,
  computeLeaderboard,
  createDeck,
  createMatchState,
  dealHands,
  getForbiddenBid,
  getForbiddenBidForState,
  getLegalCardIds,
  getTrumpForRound,
  pickFallbackBid,
  pickFallbackCardId,
  playCard,
  removePlayerFromMatch,
  resolveTrickWinner,
  selectTrump,
  shuffleDeck,
  startNextRound,
  submitBid,
} from '../src/index.js';

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const makePlayers = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    seatIndex: i,
  }));

describe('deck and dealing', () => {
  it('creates 52 unique cards with Ace high (14)', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(52);
    expect(deck.some((c) => c.suit === 'S' && c.rank === 14)).toBe(true);
    expect(deck.some((c) => c.suit === 'H' && c.rank === 2)).toBe(true);
  });

  it('shuffles deterministically with seeded rng and deals disjoint hands', () => {
    const deck1 = shuffleDeck(createDeck(), makeRng(123));
    const deck2 = shuffleDeck(createDeck(), makeRng(123));
    expect(deck1).toEqual(deck2);

    const hands = dealHands(deck1, 4, 8);
    expect(hands).toHaveLength(4);
    const dealtIds = new Set(hands.flat().map((c) => c.id));
    expect(dealtIds.size).toBe(32);
  });

  it('throws if dealing more than 52 cards', () => {
    expect(() => dealHands(createDeck(), 6, 9)).toThrow();
  });
});

describe('rules', () => {
  it('rotates trump suit S -> D -> C -> H -> repeat', () => {
    expect(getTrumpForRound(1)).toBe('S');
    expect(getTrumpForRound(2)).toBe('D');
    expect(getTrumpForRound(3)).toBe('C');
    expect(getTrumpForRound(4)).toBe('H');
    expect(getTrumpForRound(5)).toBe('S');
    expect(getTrumpForRound(6)).toBe('D');
  });

  it('builds increasing and fixed round schedules clamped to deck capacity', () => {
    const inc = buildRoundSchedule(4, { ...DEFAULT_ROOM_SETTINGS, cardMode: 'increasing', maxCards: 8 });
    expect(inc).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    // 7 players -> floor(52 / 7) = 7 max cards
    const clamped = buildRoundSchedule(7, { ...DEFAULT_ROOM_SETTINGS, cardMode: 'increasing', maxCards: 10 });
    expect(clamped).toEqual([1, 2, 3, 4, 5, 6, 7]);

    const fixed = buildRoundSchedule(5, {
      ...DEFAULT_ROOM_SETTINGS,
      cardMode: 'fixed',
      fixedCards: 5,
      totalRounds: 4,
    });
    expect(fixed).toEqual([5, 5, 5, 5]);
  });

  it('computes forbidden bid for last bidder only when restriction is ON and valid', () => {
    expect(getForbiddenBid(3, 2, 2, 4, true)).toBeNull(); // not last bidder
    expect(getForbiddenBid(3, 3, 2, 4, false)).toBeNull(); // restriction OFF
    expect(getForbiddenBid(3, 3, 2, 4, true)).toBe(1); // 2 + 1 = 3
    expect(getForbiddenBid(3, 3, 3, 4, true)).toBe(0); // 3 + 0 = 3
    expect(getForbiddenBid(3, 3, 5, 4, true)).toBeNull(); // sum already > 3, -2 invalid
  });

  it('enforces following led suit when able and allows any card when void', () => {
    const hand: Card[] = [
      { id: 'S-14', suit: 'S', rank: 14 },
      { id: 'H-10', suit: 'H', rank: 10 },
      { id: 'D-2', suit: 'D', rank: 2 },
    ];
    expect(getLegalCardIds(hand, null)).toEqual(['S-14', 'H-10', 'D-2']);
    expect(getLegalCardIds(hand, 'H')).toEqual(['H-10']);
    expect(getLegalCardIds(hand, 'C')).toEqual(['S-14', 'H-10', 'D-2']);
  });

  it('resolves trick winner with Ace high and trump beating led suit', () => {
    const trickNoTrump = [
      { playerId: 'p1', card: { id: 'H-10', suit: 'H', rank: 10 } as Card },
      { playerId: 'p2', card: { id: 'H-14', suit: 'H', rank: 14 } as Card },
      { playerId: 'p3', card: { id: 'D-13', suit: 'D', rank: 13 } as Card },
    ];
    expect(resolveTrickWinner(trickNoTrump, 'S').winnerPlayerId).toBe('p2');

    const trickWithTrump = [
      { playerId: 'p1', card: { id: 'H-14', suit: 'H', rank: 14 } as Card },
      { playerId: 'p2', card: { id: 'S-2', suit: 'S', rank: 2 } as Card },
      { playerId: 'p3', card: { id: 'S-9', suit: 'S', rank: 9 } as Card },
    ];
    expect(resolveTrickWinner(trickWithTrump, 'S').winnerPlayerId).toBe('p3');
  });

  it('scores both scoring models accurately including zeroBidBonusTen and returns 0 on miss', () => {
    expect(DEFAULT_ROOM_SETTINGS.scoringModel).toBe('tricks_times_ten');
    expect(DEFAULT_ROOM_SETTINGS.zeroBidBonusTen).toBe(true);
    expect(calculateRoundPoints(3, 3, 'ten_plus_tricks')).toBe(13);
    expect(calculateRoundPoints(0, 0, 'ten_plus_tricks')).toBe(10);
    expect(calculateRoundPoints(2, 3, 'ten_plus_tricks')).toBe(0);

    expect(calculateRoundPoints(3, 3, 'tricks_times_ten', true)).toBe(30);
    expect(calculateRoundPoints(0, 0, 'tricks_times_ten', true)).toBe(10);
    expect(calculateRoundPoints(0, 0, 'tricks_times_ten', false)).toBe(0);
    expect(calculateRoundPoints(1, 0, 'tricks_times_ten', true)).toBe(0);
  });

  it('ranks leaderboard with tie handling (1, 1, 3)', () => {
    const lb = computeLeaderboard(
      [
        { id: 'p1', name: 'A', seatIndex: 0, totalScore: 25 },
        { id: 'p2', name: 'B', seatIndex: 1, totalScore: 25 },
        { id: 'p3', name: 'C', seatIndex: 2, totalScore: 12 },
      ],
      []
    );
    expect(lb.map((e) => e.rank)).toEqual([1, 1, 3]);
  });
});

describe('engine state machine', () => {
  it('rotates dealer/first bidder and enforces last bidder restriction', () => {
    const settings: RoomSettings = {
      ...DEFAULT_ROOM_SETTINGS,
      maxCards: 2,
      lastBidderRestriction: true,
      rotateDealer: true,
    };
    let state = createMatchState(makePlayers(3), settings, makeRng(1));
    // Round 1: dealerIndex = 0 (p1), firstBidderIndex = 1 (p2)
    expect(state.dealerIndex).toBe(0);
    expect(state.currentTurnPlayerId).toBe('p2');
    expect(state.trumpSuit).toBe('S');

    state = submitBid(state, 'p2', 0);
    state = submitBid(state, 'p3', 0);
    // Last bidder is p1; cardsInRound = 1, sum = 0 => forbidden bid = 1
    expect(state.currentTurnPlayerId).toBe('p1');
    expect(getForbiddenBidForState(state)).toBe(1);
    expect(() => submitBid(state, 'p1', 1)).toThrow(EngineError);

    state = submitBid(state, 'p1', 0);
    expect(state.phase).toBe('playing');
    expect(state.currentTurnPlayerId).toBe('p2'); // first bidder leads first trick
  });

  it('supports highestBidderChoosesTrump and full match completion', () => {
    const settings: RoomSettings = {
      ...DEFAULT_ROOM_SETTINGS,
      cardMode: 'fixed',
      fixedCards: 2,
      totalRounds: 2,
      lastBidderRestriction: true,
      highestBidderChoosesTrump: true,
      scoringModel: 'tricks_times_ten',
    };
    const rng = makeRng(7);
    let state = createMatchState(makePlayers(3), settings, rng);

    for (let r = 0; r < 2; r++) {
      expect(state.phase).toBe('bidding');
      expect(state.trumpSuit).toBeNull();

      // Place valid bids; force p3 to bid highest (2) in round 1
      for (let b = 0; b < 3; b++) {
        const pid = state.currentTurnPlayerId!;
        const forbidden = getForbiddenBidForState(state);
        const bid = pid === 'p3' && forbidden !== 2 ? 2 : pickFallbackBid(state);
        state = submitBid(state, pid, bid);
      }

      expect(state.phase).toBe('choosing_trump');
      const chooser = state.trumpChooserPlayerId!;
      state = selectTrump(state, chooser, 'H');
      expect(state.trumpSuit).toBe('H');
      expect(state.phase).toBe('playing');

      // Play 2 tricks
      for (let t = 0; t < 2; t++) {
        for (let p = 0; p < 3; p++) {
          const pid = state.currentTurnPlayerId!;
          const cardId = pickFallbackCardId(state, pid);
          state = playCard(state, pid, cardId);
        }
        expect(state.phase).toBe('trick_end');
        state = advanceAfterTrick(state, rng);
      }

      if (r === 0) {
        expect(state.phase).toBe('round_end');
        state = startNextRound(state, rng);
      }
    }

    expect(state.phase).toBe('game_end');
    expect(state.roundHistory).toHaveLength(2);
    expect(state.leaderboard).toHaveLength(3);
  });

  it('rejects illegal out-of-suit plays when holding the led suit', () => {
    const settings: RoomSettings = {
      ...DEFAULT_ROOM_SETTINGS,
      cardMode: 'fixed',
      fixedCards: 3,
      totalRounds: 1,
      lastBidderRestriction: false,
    };
    let state = createMatchState(makePlayers(3), settings, makeRng(99));
    // Place 0 bids
    state = submitBid(state, state.currentTurnPlayerId!, 0);
    state = submitBid(state, state.currentTurnPlayerId!, 0);
    state = submitBid(state, state.currentTurnPlayerId!, 0);

    const leader = state.players.find((p) => p.id === state.currentTurnPlayerId!)!;
    state = playCard(state, leader.id, leader.hand[0].id);

    const nextPlayer = state.players.find((p) => p.id === state.currentTurnPlayerId!)!;
    const ledSuit = state.ledSuit!;
    const hasLed = nextPlayer.hand.some((c) => c.suit === ledSuit);
    const offSuit = nextPlayer.hand.find((c) => c.suit !== ledSuit);
    if (hasLed && offSuit) {
      expect(() => playCard(state, nextPlayer.id, offSuit.id)).toThrow(EngineError);
    }
  });

  it('removes a kicked player mid-trick cleanly without freezing', () => {
    const settings: RoomSettings = {
      ...DEFAULT_ROOM_SETTINGS,
      cardMode: 'fixed',
      fixedCards: 2,
      totalRounds: 1,
      lastBidderRestriction: false,
    };
    let state = createMatchState(makePlayers(3), settings, makeRng(5));
    // Bid 0 for all 3
    for (let i = 0; i < 3; i++) {
      state = submitBid(state, state.currentTurnPlayerId!, 0);
    }
    expect(state.phase).toBe('playing');
    const first = state.currentTurnPlayerId!;
    state = playCard(state, first, pickFallbackCardId(state, first));
    const second = state.currentTurnPlayerId!;
    state = playCard(state, second, pickFallbackCardId(state, second));
    const last = state.currentTurnPlayerId!;
    // Kick the last player right when it is their turn to complete the trick
    const updated = removePlayerFromMatch(state, last, makeRng(5))!;
    expect(updated).not.toBeNull();
    expect(updated.players).toHaveLength(2);
    expect(updated.phase).toBe('trick_end');
    const afterTrick = advanceAfterTrick(updated, makeRng(5));
    expect(afterTrick.phase).toBe('playing');
    expect(afterTrick.trickNumber).toBe(2);
  });
});
