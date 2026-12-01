import type { Card, ChatMessage, ClientRoomState, RoomSettings, Suit } from './types.js';

export interface AckSuccess<T = void> {
  ok: true;
  data: T;
}

export interface AckError {
  ok: false;
  error: string;
  code?:
    | 'INVALID_INPUT'
    | 'ROOM_NOT_FOUND'
    | 'ROOM_FULL'
    | 'GAME_ALREADY_STARTED'
    | 'DUPLICATE_NAME'
    | 'UNAUTHORIZED'
    | 'INVALID_TURN'
    | 'ILLEGAL_MOVE'
    | 'RATE_LIMITED'
    | 'SESSION_INVALID';
}

export type AckResponse<T = void> = AckSuccess<T> | AckError;

export interface SessionCredentials {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface CreateRoomPayload {
  playerName: string;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
}

export interface RejoinRoomPayload {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface UpdateSettingsPayload {
  settings: Partial<RoomSettings>;
}

export interface KickPlayerPayload {
  targetPlayerId: string;
}

export interface SkipPlayerPayload {
  targetPlayerId: string;
}

export interface PlaceBidPayload {
  bid: number;
}

export interface ChooseTrumpPayload {
  suit: Suit;
}

export interface PlayCardPayload {
  cardId: string;
}

export interface SendChatPayload {
  text: string;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: CreateRoomPayload,
    ack: (res: AckResponse<SessionCredentials>) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    ack: (res: AckResponse<SessionCredentials>) => void
  ) => void;
  'room:rejoin': (
    payload: RejoinRoomPayload,
    ack: (res: AckResponse<SessionCredentials>) => void
  ) => void;
  'room:leave': (ack?: (res: AckResponse) => void) => void;
  'room:updateSettings': (
    payload: UpdateSettingsPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'room:startGame': (ack: (res: AckResponse) => void) => void;
  'room:playAgain': (ack: (res: AckResponse) => void) => void;
  'room:kick': (
    payload: KickPlayerPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'room:skipDisconnected': (
    payload: SkipPlayerPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'game:bid': (
    payload: PlaceBidPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'game:chooseTrump': (
    payload: ChooseTrumpPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'game:playCard': (
    payload: PlayCardPayload,
    ack: (res: AckResponse) => void
  ) => void;
  'chat:send': (
    payload: SendChatPayload,
    ack: (res: AckResponse) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: ClientRoomState) => void;
  'room:kicked': (payload: { reason: string }) => void;
  'chat:history': (payload: { roomCode: string; messages: ChatMessage[] }) => void;
  'chat:message': (message: ChatMessage) => void;
  'game:cardsDealt': (payload: { roundNumber: number; cards: Card[] }) => void;
  'server:info': (payload: { version: string; bootId: string }) => void;
  serverRestarting: (payload: { message: string }) => void;
  versionMismatch: (payload: { clientVersion: string; serverVersion: string }) => void;
}
