import type { Card, Rank, Suit } from '@kachuful/shared';

const SUITS: readonly Suit[] = ['S', 'D', 'C', 'H'];
const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/** Alternating black/red order for readable hand sorting */
const HAND_SUIT_ORDER: Record<Suit, number> = {
  S: 0,
  H: 1,
  C: 2,
  D: 3,
};

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => {
    const suitDiff = HAND_SUIT_ORDER[a.suit] - HAND_SUIT_ORDER[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return a.rank - b.rank;
  });
}

export function dealHands(
  deck: readonly Card[],
  playerCount: number,
  cardsPerPlayer: number
): Card[][] {
  if (playerCount < 1) {
    throw new Error('Player count must be at least 1');
  }
  if (cardsPerPlayer < 1) {
    throw new Error('Cards per player must be at least 1');
  }
  const totalNeeded = playerCount * cardsPerPlayer;
  if (totalNeeded > deck.length) {
    throw new Error(
      `Cannot deal ${cardsPerPlayer} cards to ${playerCount} players from a ${deck.length}-card deck`
    );
  }

  const hands: Card[][] = Array.from({ length: playerCount }, () => []);
  // Deal 1 card at a time in round-robin order like a real card table
  let cursor = 0;
  for (let c = 0; c < cardsPerPlayer; c++) {
    for (let p = 0; p < playerCount; p++) {
      hands[p].push(deck[cursor++]);
    }
  }

  return hands.map(sortHand);
}
