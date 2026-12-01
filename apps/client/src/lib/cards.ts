import type { Rank, Suit } from '@kachuful/shared';

const SUIT_FILENAME: Record<Suit, string> = {
  H: 'hearts',
  D: 'diamonds',
  C: 'clubs',
  S: 'spades',
};

const RANK_FILENAME: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const RANK_WORD: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'Jack',
  12: 'Queen',
  13: 'King',
  14: 'Ace',
};

export function cardImage(suit: Suit, rank: Rank): string {
  return `/cards/${SUIT_FILENAME[suit]}_${RANK_FILENAME[rank]}.png`;
}

export function cardAltText(suit: Suit, rank: Rank): string {
  return `${RANK_WORD[rank]} of ${SUIT_FILENAME[suit]}`;
}

let preloaded = false;

export function preloadAllCardImages(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;

  const suits: readonly Suit[] = ['S', 'D', 'C', 'H'];
  const ranks: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

  for (const suit of suits) {
    for (const rank of ranks) {
      const img = new Image();
      img.src = cardImage(suit, rank);
    }
  }
}
