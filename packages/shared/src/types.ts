export type Suit = 'S' | 'D' | 'C' | 'H';

/** 2..14 where 11=J, 12=Q, 13=K, 14=A */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  id: string; // e.g., "S-14" for Ace of Spades
  suit: Suit;
  rank: Rank;
}

export type ScoringModel = 'ten_plus_tricks' | 'tricks_times_ten';
export type CardMode = 'increasing' | 'fixed';

export interface RoomSettings {
  maxPlayers: number; // default 6, range 3..8
  cardMode: CardMode; // 'increasing' (1..maxCards) | 'fixed'
  maxCards: number; // used when cardMode === 'increasing' (default 8)
  fixedCards: number; // used when cardMode === 'fixed' (default 5)
  totalRounds: number; // used when cardMode === 'fixed' (default 8)
  lastBidderRestriction: boolean; // default true
  scoringModel: ScoringModel; // default 'tricks_times_ten'
  zeroBidBonusTen: boolean; // sub-option for 'tricks_times_ten', default true
  highestBidderChoosesTrump: boolean; // default false
  rotateDealer: boolean; // default true
  turnTimerSeconds: number; // 0 = disabled, or 15 | 30 | 45 | 60
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  maxPlayers: 6,
  cardMode: 'increasing',
  maxCards: 8,
  fixedCards: 5,
  totalRounds: 8,
  lastBidderRestriction: true,
  scoringModel: 'tricks_times_ten',
  zeroBidBonusTen: true,
  highestBidderChoosesTrump: false,
  rotateDealer: true,
  turnTimerSeconds: 0,
};

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export type GamePhase =
  | 'bidding'
  | 'choosing_trump'
  | 'playing'
  | 'trick_end'
  | 'round_end'
  | 'game_end';

export interface TrickPlay {
  playerId: string;
  card: Card;
}

export interface PlayerRoundScore {
  playerId: string;
  bid: number;
  tricksWon: number;
  pointsEarned: number;
  cumulativeScore: number;
}

export interface RoundHistoryEntry {
  roundNumber: number; // 1-based
  cardsPerPlayer: number;
  trumpSuit: Suit | null;
  scores: PlayerRoundScore[];
}

export interface LeaderboardEntry {
  playerId: string;
  name: string;
  totalScore: number;
  rank: number; // 1-based with tie handling (1, 1, 3)
  roundsHit: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  seatIndex: number;
  isAdmin: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  handCount: number;
  bid: number | null;
  tricksWon: number;
  totalScore: number;
}

export interface PublicGameState {
  phase: GamePhase;
  roundNumber: number;
  totalRounds: number;
  cardsInRound: number;
  trumpSuit: Suit | null;
  dealerIndex: number;
  firstBidderIndex: number;
  currentTurnPlayerId: string | null;
  trumpChooserPlayerId: string | null;
  turnDeadline: number | null; // epoch ms if turn timer active
  roundEndDeadline: number | null; // epoch ms during 5s round_end scoreboard modal
  currentTrick: TrickPlay[];
  ledSuit: Suit | null;
  trickNumber: number; // 1-based within round
  lastTrickWinnerId: string | null;
  lastTrickWinningCardId: string | null;
  forbiddenBid: number | null; // only populated when currentTurnPlayerId is last bidder and restriction is ON
  roundHistory: RoundHistoryEntry[];
  leaderboard: LeaderboardEntry[];
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

/**
 * Authoritative, per-player sanitized room state broadcast by the server.
 * Never exposes other players' cards.
 */
export interface ClientRoomState {
  roomCode: string;
  status: RoomStatus;
  settings: RoomSettings;
  selfPlayerId: string;
  players: PublicPlayer[];
  myHand: Card[];
  legalCardIds: string[];
  game: PublicGameState | null;
  waitingForDisconnectedPlayerId: string | null;
  stateVersion: number;
}

export const SUIT_ROTATION: readonly Suit[] = ['S', 'D', 'C', 'H'];
