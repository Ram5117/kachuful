import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from './types.js';

/** Unambiguous characters only: no 0/O, 1/I/L */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;
export const PLAYER_NAME_MIN_LENGTH = 1;
export const PLAYER_NAME_MAX_LENGTH = 15;
export const CHAT_MAX_LENGTH = 200;

export function sanitizeName(raw: string): string {
  if (typeof raw !== 'string') return '';
  // Strip control characters, collapse whitespace, trim, and limit to 15 chars
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, PLAYER_NAME_MAX_LENGTH);
}

export function validatePlayerName(raw: string): {
  valid: boolean;
  sanitized: string;
  error: string | null;
} {
  if (typeof raw !== 'string') {
    return { valid: false, sanitized: '', error: 'Please enter a name (1–15 characters).' };
  }
  const withoutControls = raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
  if (withoutControls.length < PLAYER_NAME_MIN_LENGTH) {
    return {
      valid: false,
      sanitized: '',
      error: 'Name cannot be empty or spaces only (1–15 characters).',
    };
  }
  if (withoutControls.length > PLAYER_NAME_MAX_LENGTH) {
    return {
      valid: false,
      sanitized: withoutControls.slice(0, PLAYER_NAME_MAX_LENGTH),
      error: `Name must be at most ${PLAYER_NAME_MAX_LENGTH} characters.`,
    };
  }
  return { valid: true, sanitized: withoutControls, error: null };
}

/**
 * Generates a unique display name within a room by appending " 2", " 3", etc.
 * while respecting the 15-character limit.
 */
export function disambiguatePlayerName(
  desiredName: string,
  existingNames: readonly string[]
): string {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!taken.has(desiredName.toLowerCase())) {
    return desiredName;
  }

  for (let suffixNum = 2; suffixNum < 1000; suffixNum++) {
    const suffix = ` ${suffixNum}`;
    const maxBase = Math.max(1, PLAYER_NAME_MAX_LENGTH - suffix.length);
    const base = desiredName.slice(0, maxBase).trimEnd();
    const candidate = `${base}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return desiredName.slice(0, PLAYER_NAME_MAX_LENGTH);
}

export function sanitizeChatText(raw: string): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, CHAT_MAX_LENGTH);
}

export function normalizeRoomCode(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return Math.max(min, Math.min(max, rounded));
}

export function normalizeRoomSettings(
  current: RoomSettings,
  patch: Partial<RoomSettings>
): RoomSettings {
  return {
    maxPlayers: clampInt(patch.maxPlayers, 3, 8, current.maxPlayers),
    cardMode:
      patch.cardMode === 'increasing' || patch.cardMode === 'fixed'
        ? patch.cardMode
        : current.cardMode,
    maxCards: clampInt(patch.maxCards, 1, 13, current.maxCards),
    fixedCards: clampInt(patch.fixedCards, 1, 13, current.fixedCards),
    totalRounds: clampInt(patch.totalRounds, 1, 20, current.totalRounds),
    lastBidderRestriction:
      typeof patch.lastBidderRestriction === 'boolean'
        ? patch.lastBidderRestriction
        : current.lastBidderRestriction,
    scoringModel:
      patch.scoringModel === 'ten_plus_tricks' || patch.scoringModel === 'tricks_times_ten'
        ? patch.scoringModel
        : current.scoringModel,
    zeroBidBonusTen:
      typeof patch.zeroBidBonusTen === 'boolean'
        ? patch.zeroBidBonusTen
        : current.zeroBidBonusTen,
    highestBidderChoosesTrump:
      typeof patch.highestBidderChoosesTrump === 'boolean'
        ? patch.highestBidderChoosesTrump
        : current.highestBidderChoosesTrump,
    rotateDealer:
      typeof patch.rotateDealer === 'boolean' ? patch.rotateDealer : current.rotateDealer,
    turnTimerSeconds:
      typeof patch.turnTimerSeconds === 'number' &&
      [0, 15, 30, 45, 60].includes(patch.turnTimerSeconds)
        ? patch.turnTimerSeconds
        : current.turnTimerSeconds,
  };
}

export function getEffectiveMaxCardsForPlayerCount(playerCount: number): number {
  if (playerCount <= 0) return 13;
  return Math.max(1, Math.floor(52 / playerCount));
}

export { DEFAULT_ROOM_SETTINGS };
