import type { ChatMessage, RoomSettings, RoomStatus } from '@kachuful/shared';
import type { EngineState } from '@kachuful/engine';

export interface RoomPlayerRecord {
  id: string;
  name: string;
  sessionToken: string;
  socketId: string | null;
  seatIndex: number;
  isAdmin: boolean;
  connected: boolean;
  disconnectedAt: number | null;
}

export interface RoomRecord {
  roomCode: string;
  status: RoomStatus;
  settings: RoomSettings;
  players: RoomPlayerRecord[];
  game: EngineState | null;
  chat: ChatMessage[];
  stateVersion: number;
  turnDeadline: number | null;
  roundEndDeadline: number | null;
  createdAt: number;
  lastActivityAt: number;
}

/**
 * Abstract storage interface so InMemoryRoomStore can be replaced with RedisRoomStore later.
 */
export interface RoomStore {
  get(roomCode: string): Promise<RoomRecord | undefined>;
  set(room: RoomRecord): Promise<void>;
  delete(roomCode: string): Promise<void>;
  has(roomCode: string): Promise<boolean>;
  listAll(): Promise<RoomRecord[]>;
}

export class InMemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, RoomRecord>();

  async get(roomCode: string): Promise<RoomRecord | undefined> {
    return this.rooms.get(roomCode);
  }

  async set(room: RoomRecord): Promise<void> {
    this.rooms.set(room.roomCode, room);
  }

  async delete(roomCode: string): Promise<void> {
    this.rooms.delete(roomCode);
  }

  async has(roomCode: string): Promise<boolean> {
    return this.rooms.has(roomCode);
  }

  async listAll(): Promise<RoomRecord[]> {
    return Array.from(this.rooms.values());
  }
}
