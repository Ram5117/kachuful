import type { Rank, Suit } from '@kachuful/shared';

export const SUIT_META: Record<
  Suit,
  { symbol: string; name: string; isRed: boolean; inkColor: string }
> = {
  S: {
    symbol: '♠',
    name: 'Spades',
    isRed: false,
    inkColor: 'var(--ink)',
  },
  D: {
    symbol: '♦',
    name: 'Diamonds',
    isRed: true,
    inkColor: 'var(--card-red)',
  },
  C: {
    symbol: '♣',
    name: 'Clubs',
    isRed: false,
    inkColor: 'var(--ink)',
  },
  H: {
    symbol: '♥',
    name: 'Hearts',
    isRed: true,
    inkColor: 'var(--card-red)',
  },
};

export function formatRank(rank: Rank): string {
  switch (rank) {
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    case 14:
      return 'A';
    default:
      return String(rank);
  }
}
