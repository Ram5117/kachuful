import {
  SUIT_ROTATION,
  getEffectiveMaxCardsForPlayerCount,
  type Card,
  type LeaderboardEntry,
  type RoomSettings,
  type RoundHistoryEntry,
  type ScoringModel,
  type Suit,
  type TrickPlay,
} from '@kachuful/shared';

export function getTrumpForRound(roundNumber: number): Suit {
  if (roundNumber < 1) {
    throw new Error('roundNumber must be >= 1');
  }
  return SUIT_ROTATION[(roundNumber - 1) % SUIT_ROTATION.length];
}

export function buildRoundSchedule(playerCount: number, settings: RoomSettings): number[] {
  const maxAllowed = getEffectiveMaxCardsForPlayerCount(playerCount);

  if (settings.cardMode === 'fixed') {
    const cards = Math.max(1, Math.min(settings.fixedCards, maxAllowed));
    const totalRounds = Math.max(1, settings.totalRounds);
    return Array.from({ length: totalRounds }, () => cards);
  }

  const peak = Math.max(1, Math.min(settings.maxCards, maxAllowed));
  return Array.from({ length: peak }, (_, i) => i + 1);
}

/**
 * Computes the forbidden bid for the last bidder when lastBidderRestriction is ON.
 * Returns null if the current bidder is not the last bidder, restriction is OFF,
 * or if the forbidden value falls outside [0, cardsInRound] (e.g., sum already exceeds cardsInRound).
 */
export function getForbiddenBid(
  cardsInRound: number,
  bidsPlacedCount: number,
  sumOfBidsSoFar: number,
  playerCount: number,
  lastBidderRestriction: boolean
): number | null {
  if (!lastBidderRestriction) return null;
  if (bidsPlacedCount !== playerCount - 1) return null;

  const forbidden = cardsInRound - sumOfBidsSoFar;
  if (forbidden < 0 || forbidden > cardsInRound) {
    return null;
  }
  return forbidden;
}

export function getLegalCardIds(hand: readonly Card[], ledSuit: Suit | null): string[] {
  if (!ledSuit) {
    return hand.map((c) => c.id);
  }
  const matchingSuit = hand.filter((c) => c.suit === ledSuit);
  if (matchingSuit.length > 0) {
    return matchingSuit.map((c) => c.id);
  }
  return hand.map((c) => c.id);
}

export function resolveTrickWinner(
  trick: readonly TrickPlay[],
  trumpSuit: Suit | null
): { winnerPlayerId: string; winningCard: Card } {
  if (trick.length === 0) {
    throw new Error('Cannot resolve an empty trick');
  }

  const ledSuit = trick[0].card.suit;
  const trumpPlays = trumpSuit ? trick.filter((play) => play.card.suit === trumpSuit) : [];

  const candidates =
    trumpPlays.length > 0 ? trumpPlays : trick.filter((play) => play.card.suit === ledSuit);

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].card.rank > best.card.rank) {
      best = candidates[i];
    }
  }

  return {
    winnerPlayerId: best.playerId,
    winningCard: best.card,
  };
}

export function calculateRoundPoints(
  bid: number,
  tricksWon: number,
  scoringModel: ScoringModel,
  zeroBidBonusTen = true
): number {
  if (bid !== tricksWon) {
    return 0;
  }
  if (scoringModel === 'tricks_times_ten') {
    if (tricksWon === 0 && zeroBidBonusTen) {
      return 10;
    }
    return tricksWon * 10;
  }
  return 10 + tricksWon;
}

export function computeLeaderboard(
  players: ReadonlyArray<{ id: string; name: string; seatIndex: number; totalScore: number }>,
  roundHistory: readonly RoundHistoryEntry[]
): LeaderboardEntry[] {
  const hitsByPlayer = new Map<string, number>();
  for (const player of players) {
    hitsByPlayer.set(player.id, 0);
  }
  for (const round of roundHistory) {
    for (const entry of round.scores) {
      if (entry.bid === entry.tricksWon) {
        hitsByPlayer.set(entry.playerId, (hitsByPlayer.get(entry.playerId) ?? 0) + 1);
      }
    }
  }

  const sorted = [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const hitsDiff = (hitsByPlayer.get(b.id) ?? 0) - (hitsByPlayer.get(a.id) ?? 0);
    if (hitsDiff !== 0) return hitsDiff;
    return a.seatIndex - b.seatIndex;
  });

  const result: LeaderboardEntry[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const rank = i > 0 && sorted[i - 1].totalScore === p.totalScore ? result[i - 1].rank : i + 1;
    result.push({
      playerId: p.id,
      name: p.name,
      totalScore: p.totalScore,
      rank,
      roundsHit: hitsByPlayer.get(p.id) ?? 0,
    });
  }

  return result;
}
