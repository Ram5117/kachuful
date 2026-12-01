import type {
  Card,
  GamePhase,
  LeaderboardEntry,
  RoomSettings,
  RoundHistoryEntry,
  Suit,
  TrickPlay,
} from '@kachuful/shared';
import { createDeck, dealHands, shuffleDeck } from './deck.js';
import {
  buildRoundSchedule,
  calculateRoundPoints,
  computeLeaderboard,
  getForbiddenBid,
  getLegalCardIds,
  getTrumpForRound,
  resolveTrickWinner,
} from './rules.js';

export interface EnginePlayerInput {
  id: string;
  name: string;
  seatIndex: number;
}

export interface EnginePlayerState extends EnginePlayerInput {
  hand: Card[];
  bid: number | null;
  tricksWon: number;
  totalScore: number;
}

export interface EngineState {
  settings: RoomSettings;
  players: EnginePlayerState[];
  roundSchedule: number[];
  roundNumber: number; // 1-based
  totalRounds: number;
  cardsInRound: number;
  phase: GamePhase;
  trumpSuit: Suit | null;
  dealerIndex: number;
  firstBidderIndex: number;
  biddingOrderIds: string[];
  biddingCursor: number;
  trumpChooserPlayerId: string | null;
  trickOrderIds: string[];
  trickCursor: number;
  trickNumber: number;
  currentTrick: TrickPlay[];
  ledSuit: Suit | null;
  lastTrickWinnerId: string | null;
  lastTrickWinningCardId: string | null;
  currentTurnPlayerId: string | null;
  roundHistory: RoundHistoryEntry[];
  leaderboard: LeaderboardEntry[];
}

export class EngineError extends Error {
  constructor(
    message: string,
    public readonly code: 'INVALID_TURN' | 'ILLEGAL_MOVE' | 'INVALID_INPUT'
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

function buildClockwiseOrder(players: readonly EnginePlayerState[], startIndex: number): string[] {
  const n = players.length;
  const order: string[] = [];
  for (let offset = 0; offset < n; offset++) {
    order.push(players[(startIndex + offset) % n].id);
  }
  return order;
}

function setupRound(
  state: EngineState,
  roundNumber: number,
  rng: () => number = Math.random
): EngineState {
  const n = state.players.length;
  const cardsInRound = state.roundSchedule[roundNumber - 1];

  const dealerIndex = state.settings.rotateDealer ? (roundNumber - 1) % n : 0;
  const firstBidderIndex = state.settings.rotateDealer ? (dealerIndex + 1) % n : 0;

  const deck = shuffleDeck(createDeck(), rng);
  const hands = dealHands(deck, n, cardsInRound);

  const players: EnginePlayerState[] = state.players.map((p, idx) => ({
    ...p,
    hand: hands[idx],
    bid: null,
    tricksWon: 0,
  }));

  const biddingOrderIds = buildClockwiseOrder(players, firstBidderIndex);
  const trumpSuit = state.settings.highestBidderChoosesTrump
    ? null
    : getTrumpForRound(roundNumber);

  return {
    ...state,
    players,
    roundNumber,
    cardsInRound,
    phase: 'bidding',
    trumpSuit,
    dealerIndex,
    firstBidderIndex,
    biddingOrderIds,
    biddingCursor: 0,
    trumpChooserPlayerId: null,
    trickOrderIds: [...biddingOrderIds],
    trickCursor: 0,
    trickNumber: 1,
    currentTrick: [],
    ledSuit: null,
    lastTrickWinnerId: null,
    lastTrickWinningCardId: null,
    currentTurnPlayerId: biddingOrderIds[0],
  };
}

export function createMatchState(
  playerInputs: readonly EnginePlayerInput[],
  settings: RoomSettings,
  rng: () => number = Math.random
): EngineState {
  if (playerInputs.length < 2) {
    throw new EngineError('At least 2 players are required to start a game', 'INVALID_INPUT');
  }

  const ordered = [...playerInputs].sort((a, b) => a.seatIndex - b.seatIndex);
  const roundSchedule = buildRoundSchedule(ordered.length, settings);

  const players: EnginePlayerState[] = ordered.map((p, idx) => ({
    ...p,
    seatIndex: idx,
    hand: [],
    bid: null,
    tricksWon: 0,
    totalScore: 0,
  }));

  const baseState: EngineState = {
    settings,
    players,
    roundSchedule,
    roundNumber: 1,
    totalRounds: roundSchedule.length,
    cardsInRound: roundSchedule[0],
    phase: 'bidding',
    trumpSuit: null,
    dealerIndex: 0,
    firstBidderIndex: 0,
    biddingOrderIds: [],
    biddingCursor: 0,
    trumpChooserPlayerId: null,
    trickOrderIds: [],
    trickCursor: 0,
    trickNumber: 1,
    currentTrick: [],
    ledSuit: null,
    lastTrickWinnerId: null,
    lastTrickWinningCardId: null,
    currentTurnPlayerId: null,
    roundHistory: [],
    leaderboard: computeLeaderboard(players, []),
  };

  return setupRound(baseState, 1, rng);
}

export function getForbiddenBidForState(state: EngineState): number | null {
  if (state.phase !== 'bidding') return null;
  const bidsPlaced = state.players.filter((p) => p.bid !== null);
  const sum = bidsPlaced.reduce((acc, p) => acc + (p.bid ?? 0), 0);
  return getForbiddenBid(
    state.cardsInRound,
    bidsPlaced.length,
    sum,
    state.players.length,
    state.settings.lastBidderRestriction
  );
}

export function submitBid(state: EngineState, playerId: string, bid: number): EngineState {
  if (state.phase !== 'bidding') {
    throw new EngineError('Not currently in bidding phase', 'INVALID_TURN');
  }
  if (state.currentTurnPlayerId !== playerId) {
    throw new EngineError('It is not your turn to bid', 'INVALID_TURN');
  }
  if (!Number.isInteger(bid) || bid < 0 || bid > state.cardsInRound) {
    throw new EngineError(
      `Bid must be an integer between 0 and ${state.cardsInRound}`,
      'ILLEGAL_MOVE'
    );
  }

  const forbidden = getForbiddenBidForState(state);
  if (forbidden !== null && bid === forbidden) {
    throw new EngineError(
      `Last bidder cannot bid ${forbidden} (total bids cannot equal ${state.cardsInRound})`,
      'ILLEGAL_MOVE'
    );
  }

  const players = state.players.map((p) => (p.id === playerId ? { ...p, bid } : p));
  const nextCursor = state.biddingCursor + 1;

  if (nextCursor < state.biddingOrderIds.length) {
    return {
      ...state,
      players,
      biddingCursor: nextCursor,
      currentTurnPlayerId: state.biddingOrderIds[nextCursor],
    };
  }

  // All bids placed
  if (state.settings.highestBidderChoosesTrump) {
    let highestId = state.biddingOrderIds[0];
    let highestBid = -1;
    for (const id of state.biddingOrderIds) {
      const player = players.find((p) => p.id === id)!;
      if ((player.bid ?? 0) > highestBid) {
        highestBid = player.bid ?? 0;
        highestId = id;
      }
    }

    return {
      ...state,
      players,
      biddingCursor: nextCursor,
      phase: 'choosing_trump',
      trumpChooserPlayerId: highestId,
      currentTurnPlayerId: highestId,
    };
  }

  const trickOrderIds = [...state.biddingOrderIds];
  return {
    ...state,
    players,
    biddingCursor: nextCursor,
    phase: 'playing',
    trickOrderIds,
    trickCursor: 0,
    trickNumber: 1,
    currentTurnPlayerId: trickOrderIds[0],
  };
}

export function selectTrump(state: EngineState, playerId: string, suit: Suit): EngineState {
  if (state.phase !== 'choosing_trump') {
    throw new EngineError('Not currently choosing trump', 'INVALID_TURN');
  }
  if (state.currentTurnPlayerId !== playerId || state.trumpChooserPlayerId !== playerId) {
    throw new EngineError('Only the highest bidder can choose the trump suit', 'INVALID_TURN');
  }

  const trickOrderIds = [...state.biddingOrderIds];
  return {
    ...state,
    trumpSuit: suit,
    phase: 'playing',
    trumpChooserPlayerId: null,
    trickOrderIds,
    trickCursor: 0,
    trickNumber: 1,
    currentTurnPlayerId: trickOrderIds[0],
  };
}

export function playCard(state: EngineState, playerId: string, cardId: string): EngineState {
  if (state.phase !== 'playing') {
    throw new EngineError('Not currently in card play phase', 'INVALID_TURN');
  }
  if (state.currentTurnPlayerId !== playerId) {
    throw new EngineError('It is not your turn to play', 'INVALID_TURN');
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new EngineError('Player not found', 'INVALID_INPUT');
  }

  const card = player.hand.find((c) => c.id === cardId);
  if (!card) {
    throw new EngineError('Card not in player hand', 'ILLEGAL_MOVE');
  }

  const legalIds = getLegalCardIds(player.hand, state.ledSuit);
  if (!legalIds.includes(cardId)) {
    throw new EngineError(`Must follow led suit (${state.ledSuit})`, 'ILLEGAL_MOVE');
  }

  const playersAfterPlay = state.players.map((p) =>
    p.id === playerId ? { ...p, hand: p.hand.filter((c) => c.id !== cardId) } : p
  );

  const currentTrick: TrickPlay[] = [...state.currentTrick, { playerId, card }];
  const ledSuit = state.ledSuit ?? card.suit;
  const nextTrickCursor = state.trickCursor + 1;

  if (nextTrickCursor < state.trickOrderIds.length) {
    return {
      ...state,
      players: playersAfterPlay,
      currentTrick,
      ledSuit,
      trickCursor: nextTrickCursor,
      currentTurnPlayerId: state.trickOrderIds[nextTrickCursor],
    };
  }

  // Trick complete: resolve winner and pause in 'trick_end' so UI can show all played cards
  const { winnerPlayerId, winningCard } = resolveTrickWinner(currentTrick, state.trumpSuit);
  const playersWithWin = playersAfterPlay.map((p) =>
    p.id === winnerPlayerId ? { ...p, tricksWon: p.tricksWon + 1 } : p
  );

  return {
    ...state,
    players: playersWithWin,
    currentTrick,
    ledSuit,
    trickCursor: nextTrickCursor,
    phase: 'trick_end',
    lastTrickWinnerId: winnerPlayerId,
    lastTrickWinningCardId: winningCard.id,
    currentTurnPlayerId: null,
  };
}

export function advanceAfterTrick(
  state: EngineState,
  rng: () => number = Math.random
): EngineState {
  if (state.phase !== 'trick_end') {
    throw new EngineError('Not at trick_end phase', 'INVALID_TURN');
  }

  const winnerId = state.lastTrickWinnerId;
  if (!winnerId) {
    throw new EngineError('Missing trick winner', 'INVALID_INPUT');
  }

  // More tricks remain in this round
  if (state.trickNumber < state.cardsInRound) {
    const winnerIdx = state.players.findIndex((p) => p.id === winnerId);
    const nextOrder = buildClockwiseOrder(state.players, winnerIdx);
    return {
      ...state,
      phase: 'playing',
      trickOrderIds: nextOrder,
      trickCursor: 0,
      trickNumber: state.trickNumber + 1,
      currentTrick: [],
      ledSuit: null,
      lastTrickWinnerId: null,
      lastTrickWinningCardId: null,
      currentTurnPlayerId: nextOrder[0],
    };
  }

  // Round is complete: compute scores
  const scoredPlayers: EnginePlayerState[] = state.players.map((p) => {
    const bid = p.bid ?? 0;
    const pts = calculateRoundPoints(
      bid,
      p.tricksWon,
      state.settings.scoringModel,
      state.settings.zeroBidBonusTen
    );
    return {
      ...p,
      totalScore: p.totalScore + pts,
    };
  });

  const roundEntry: RoundHistoryEntry = {
    roundNumber: state.roundNumber,
    cardsPerPlayer: state.cardsInRound,
    trumpSuit: state.trumpSuit,
    scores: scoredPlayers.map((p) => {
      const bid = p.bid ?? 0;
      const pts = calculateRoundPoints(
        bid,
        p.tricksWon,
        state.settings.scoringModel,
        state.settings.zeroBidBonusTen
      );
      return {
        playerId: p.id,
        bid,
        tricksWon: p.tricksWon,
        pointsEarned: pts,
        cumulativeScore: p.totalScore,
      };
    }),
  };

  const roundHistory = [...state.roundHistory, roundEntry];
  const leaderboard = computeLeaderboard(scoredPlayers, roundHistory);

  if (state.roundNumber >= state.totalRounds) {
    return {
      ...state,
      players: scoredPlayers,
      phase: 'game_end',
      currentTrick: [],
      ledSuit: null,
      lastTrickWinnerId: null,
      lastTrickWinningCardId: null,
      currentTurnPlayerId: null,
      roundHistory,
      leaderboard,
    };
  }

  // Pause at round_end so all clients show the 5-second synchronized round scoreboard
  return {
    ...state,
    players: scoredPlayers,
    phase: 'round_end',
    currentTrick: [],
    ledSuit: null,
    lastTrickWinnerId: null,
    lastTrickWinningCardId: null,
    currentTurnPlayerId: null,
    roundHistory,
    leaderboard,
  };
}

export function startNextRound(
  state: EngineState,
  rng: () => number = Math.random
): EngineState {
  if (state.phase !== 'round_end') {
    throw new EngineError('Not at round_end phase', 'INVALID_TURN');
  }
  return setupRound(state, state.roundNumber + 1, rng);
}

/**
 * Picks a legal fallback bid when skipping a disconnected/timed-out player.
 */
export function pickFallbackBid(state: EngineState): number {
  const forbidden = getForbiddenBidForState(state);
  if (forbidden !== 0) return 0;
  return state.cardsInRound >= 1 ? 1 : 0;
}

/**
 * Picks a legal fallback trump suit when skipping a disconnected/timed-out player.
 */
export function pickFallbackTrump(state: EngineState, playerId: string): Suit {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.hand.length === 0) {
    return getTrumpForRound(state.roundNumber);
  }
  const counts: Record<Suit, number> = { S: 0, D: 0, C: 0, H: 0 };
  for (const card of player.hand) {
    counts[card.suit]++;
  }
  let bestSuit: Suit = 'S';
  let bestCount = -1;
  for (const suit of ['S', 'D', 'C', 'H'] as const) {
    if (counts[suit] > bestCount) {
      bestCount = counts[suit];
      bestSuit = suit;
    }
  }
  return bestSuit;
}

/**
 * Picks the lowest-ranked legal card when skipping a disconnected/timed-out player.
 */
export function pickFallbackCardId(state: EngineState, playerId: string): string {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.hand.length === 0) {
    throw new EngineError('Player has no cards to play', 'INVALID_INPUT');
  }
  const legalIds = new Set(getLegalCardIds(player.hand, state.ledSuit));
  const legalCards = player.hand.filter((c) => legalIds.has(c.id));
  legalCards.sort((a, b) => a.rank - b.rank);
  return legalCards[0].id;
}

/**
 * Removes a kicked/abandoned player from an active match without freezing the round.
 * Returns null if fewer than 2 players remain.
 */
export function removePlayerFromMatch(
  state: EngineState,
  playerId: string,
  rng: () => number = Math.random
): EngineState | null {
  const remaining = state.players
    .filter((p) => p.id !== playerId)
    .map((p, idx) => ({ ...p, seatIndex: idx }));

  if (remaining.length < 2) {
    return null;
  }

  if (state.phase === 'game_end' || state.phase === 'round_end') {
    return {
      ...state,
      players: remaining,
      leaderboard: computeLeaderboard(remaining, state.roundHistory),
    };
  }

  const remainingIds = new Set(remaining.map((p) => p.id));
  const newDealerIdx = state.dealerIndex % remaining.length;
  const newFirstBidderIdx = state.settings.rotateDealer ? (newDealerIdx + 1) % remaining.length : 0;

  if (state.phase === 'bidding') {
    const newBiddingOrder = state.biddingOrderIds.filter((id) => id !== playerId);
    const placedCount = newBiddingOrder.filter((id) => {
      const pl = remaining.find((p) => p.id === id);
      return pl && pl.bid !== null;
    }).length;

    if (placedCount >= newBiddingOrder.length) {
      if (state.settings.highestBidderChoosesTrump) {
        let highestId = newBiddingOrder[0];
        let highestBid = -1;
        for (const id of newBiddingOrder) {
          const pl = remaining.find((p) => p.id === id)!;
          if ((pl.bid ?? 0) > highestBid) {
            highestBid = pl.bid ?? 0;
            highestId = id;
          }
        }
        return {
          ...state,
          players: remaining,
          dealerIndex: newDealerIdx,
          firstBidderIndex: newFirstBidderIdx,
          biddingOrderIds: newBiddingOrder,
          biddingCursor: placedCount,
          phase: 'choosing_trump',
          trumpChooserPlayerId: highestId,
          currentTurnPlayerId: highestId,
        };
      }

      return {
        ...state,
        players: remaining,
        dealerIndex: newDealerIdx,
        firstBidderIndex: newFirstBidderIdx,
        biddingOrderIds: newBiddingOrder,
        biddingCursor: placedCount,
        phase: 'playing',
        trickOrderIds: [...newBiddingOrder],
        trickCursor: 0,
        currentTurnPlayerId: newBiddingOrder[0],
      };
    }

    return {
      ...state,
      players: remaining,
      dealerIndex: newDealerIdx,
      firstBidderIndex: newFirstBidderIdx,
      biddingOrderIds: newBiddingOrder,
      biddingCursor: placedCount,
      currentTurnPlayerId: newBiddingOrder[placedCount],
    };
  }

  if (state.phase === 'choosing_trump') {
    const newBiddingOrder = state.biddingOrderIds.filter((id) => id !== playerId);
    if (state.trumpChooserPlayerId === playerId) {
      let highestId = newBiddingOrder[0];
      let highestBid = -1;
      for (const id of newBiddingOrder) {
        const pl = remaining.find((p) => p.id === id)!;
        if ((pl.bid ?? 0) > highestBid) {
          highestBid = pl.bid ?? 0;
          highestId = id;
        }
      }
      return {
        ...state,
        players: remaining,
        dealerIndex: newDealerIdx,
        firstBidderIndex: newFirstBidderIdx,
        biddingOrderIds: newBiddingOrder,
        trumpChooserPlayerId: highestId,
        currentTurnPlayerId: highestId,
      };
    }
    return {
      ...state,
      players: remaining,
      dealerIndex: newDealerIdx,
      firstBidderIndex: newFirstBidderIdx,
      biddingOrderIds: newBiddingOrder,
    };
  }

  if (state.phase === 'trick_end') {
    const newWinnerId = remainingIds.has(state.lastTrickWinnerId ?? '')
      ? state.lastTrickWinnerId
      : remaining[0].id;
    return {
      ...state,
      players: remaining,
      dealerIndex: newDealerIdx,
      firstBidderIndex: newFirstBidderIdx,
      biddingOrderIds: state.biddingOrderIds.filter((id) => id !== playerId),
      trickOrderIds: state.trickOrderIds.filter((id) => id !== playerId),
      lastTrickWinnerId: newWinnerId,
    };
  }

  // phase === 'playing'
  const newTrickOrder = state.trickOrderIds.filter((id) => id !== playerId);
  const newCurrentTrick = state.currentTrick.filter((play) => play.playerId !== playerId);
  const playedIds = new Set(newCurrentTrick.map((play) => play.playerId));
  const nextTurnId = newTrickOrder.find((id) => !playedIds.has(id)) ?? null;
  const newLedSuit = newCurrentTrick.length > 0 ? newCurrentTrick[0].card.suit : null;

  if (!nextTurnId && newCurrentTrick.length > 0) {
    const { winnerPlayerId, winningCard } = resolveTrickWinner(newCurrentTrick, state.trumpSuit);
    const playersWithWin = remaining.map((p) =>
      p.id === winnerPlayerId ? { ...p, tricksWon: p.tricksWon + 1 } : p
    );
    return {
      ...state,
      players: playersWithWin,
      dealerIndex: newDealerIdx,
      firstBidderIndex: newFirstBidderIdx,
      biddingOrderIds: state.biddingOrderIds.filter((id) => id !== playerId),
      trickOrderIds: newTrickOrder,
      trickCursor: newCurrentTrick.length,
      currentTrick: newCurrentTrick,
      ledSuit: newLedSuit,
      phase: 'trick_end',
      lastTrickWinnerId: winnerPlayerId,
      lastTrickWinningCardId: winningCard.id,
      currentTurnPlayerId: null,
    };
  }

  // If the kicked player was the only one left in the trick and nobody else played yet (shouldn't happen),
  // or if it's now someone else's turn:
  if (!nextTurnId && newCurrentTrick.length === 0) {
    return advanceAfterTrick(
      {
        ...state,
        players: remaining,
        phase: 'trick_end',
        lastTrickWinnerId: remaining[0].id,
      },
      rng
    );
  }

  return {
    ...state,
    players: remaining,
    dealerIndex: newDealerIdx,
    firstBidderIndex: newFirstBidderIdx,
    biddingOrderIds: state.biddingOrderIds.filter((id) => id !== playerId),
    trickOrderIds: newTrickOrder,
    trickCursor: newCurrentTrick.length,
    currentTrick: newCurrentTrick,
    ledSuit: newLedSuit,
    currentTurnPlayerId: nextTurnId,
  };
}
