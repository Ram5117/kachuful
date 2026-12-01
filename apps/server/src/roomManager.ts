import crypto from 'node:crypto';
import {
  DEFAULT_ROOM_SETTINGS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  disambiguatePlayerName,
  isValidRoomCode,
  normalizeRoomCode,
  normalizeRoomSettings,
  sanitizeChatText,
  validatePlayerName,
  type AckError,
  type Card,
  type ChatMessage,
  type ClientRoomState,
  type PublicGameState,
  type PublicPlayer,
  type RoomSettings,
  type Suit,
} from '@kachuful/shared';
import {
  EngineError,
  advanceAfterTrick,
  createMatchState,
  getForbiddenBidForState,
  getLegalCardIds,
  pickFallbackBid,
  pickFallbackCardId,
  pickFallbackTrump,
  playCard,
  removePlayerFromMatch,
  selectTrump,
  startNextRound,
  submitBid,
  type EngineState,
} from '@kachuful/engine';
import type { RoomPlayerRecord, RoomRecord, RoomStore } from './store/RoomStore.js';

export interface RoomManagerOptions {
  trickPauseMs?: number;
  roundEndPauseMs?: number;
  adminDisconnectGraceMs?: number;
  emptyRoomTtlMs?: number;
  idleRoomTtlMs?: number;
  onBroadcastState?: (room: RoomRecord) => void;
  onCardsDealt?: (room: RoomRecord, roundNumber: number) => void;
  onChatMessage?: (roomCode: string, message: ChatMessage) => void;
  onPlayerKicked?: (socketId: string, reason: string) => void;
}

export class RoomActionError extends Error {
  constructor(
    message: string,
    public readonly code: NonNullable<AckError['code']>
  ) {
    super(message);
    this.name = 'RoomActionError';
  }
}

const MAX_CHAT_HISTORY = 100;

export class RoomManager {
  private readonly roomLocks = new Map<string, Promise<void>>();
  private readonly trickTimers = new Map<string, NodeJS.Timeout>();
  private readonly roundEndTimers = new Map<string, NodeJS.Timeout>();
  private readonly turnTimers = new Map<string, NodeJS.Timeout>();
  private readonly adminTransferTimers = new Map<string, NodeJS.Timeout>();
  private readonly cleanupInterval: NodeJS.Timeout;

  private readonly trickPauseMs: number;
  private readonly roundEndPauseMs: number;
  private readonly adminDisconnectGraceMs: number;
  private readonly emptyRoomTtlMs: number;
  private readonly idleRoomTtlMs: number;

  constructor(
    private readonly store: RoomStore,
    private readonly options: RoomManagerOptions = {}
  ) {
    this.trickPauseMs = options.trickPauseMs ?? 1600;
    this.roundEndPauseMs = options.roundEndPauseMs ?? 5000;
    this.adminDisconnectGraceMs = options.adminDisconnectGraceMs ?? 30_000;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? 5 * 60_000;
    this.idleRoomTtlMs = options.idleRoomTtlMs ?? 2 * 60 * 60_000;

    this.cleanupInterval = setInterval(() => {
      void this.cleanupStaleRooms();
    }, 60_000);
    this.cleanupInterval.unref?.();
  }

  dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const timer of this.trickTimers.values()) clearTimeout(timer);
    for (const timer of this.roundEndTimers.values()) clearTimeout(timer);
    for (const timer of this.turnTimers.values()) clearTimeout(timer);
    for (const timer of this.adminTransferTimers.values()) clearTimeout(timer);
    this.trickTimers.clear();
    this.roundEndTimers.clear();
    this.turnTimers.clear();
    this.adminTransferTimers.clear();
  }

  private async withRoomLock<T>(roomCode: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.roomLocks.get(roomCode) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.roomLocks.set(roomCode, prev.then(() => next));

    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.roomLocks.get(roomCode) === next) {
        this.roomLocks.delete(roomCode);
      }
    }
  }

  private async generateUniqueRoomCode(): Promise<string> {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!(await this.store.has(code))) {
        return code;
      }
    }
    throw new Error('Failed to generate unique room code');
  }

  private createSystemMessage(text: string): ChatMessage {
    return {
      id: crypto.randomUUID(),
      playerId: 'system',
      playerName: 'Table',
      text,
      timestamp: Date.now(),
      system: true,
    };
  }

  private appendChat(room: RoomRecord, msg: ChatMessage): void {
    room.chat = [...room.chat, msg].slice(-MAX_CHAT_HISTORY);
  }

  private reindexSeats(players: RoomPlayerRecord[]): RoomPlayerRecord[] {
    return players
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .map((p, idx) => ({ ...p, seatIndex: idx }));
  }

  private clearRoomTimers(roomCode: string): void {
    const trickT = this.trickTimers.get(roomCode);
    if (trickT) {
      clearTimeout(trickT);
      this.trickTimers.delete(roomCode);
    }
    const roundT = this.roundEndTimers.get(roomCode);
    if (roundT) {
      clearTimeout(roundT);
      this.roundEndTimers.delete(roomCode);
    }
    const turnT = this.turnTimers.get(roomCode);
    if (turnT) {
      clearTimeout(turnT);
      this.turnTimers.delete(roomCode);
    }
  }

  private clearAdminTransferTimer(roomCode: string): void {
    const t = this.adminTransferTimers.get(roomCode);
    if (t) {
      clearTimeout(t);
      this.adminTransferTimers.delete(roomCode);
    }
  }

  private scheduleGameTimers(room: RoomRecord): void {
    this.clearRoomTimers(room.roomCode);
    const game = room.game;
    if (!game || room.status !== 'playing') {
      room.turnDeadline = null;
      room.roundEndDeadline = null;
      return;
    }

    if (game.phase === 'trick_end') {
      room.turnDeadline = null;
      room.roundEndDeadline = null;
      const expectedVersion = room.stateVersion;
      const timer = setTimeout(() => {
        void this.handleTrickAdvanceTimer(room.roomCode, expectedVersion);
      }, this.trickPauseMs);
      timer.unref?.();
      this.trickTimers.set(room.roomCode, timer);
      return;
    }

    if (game.phase === 'round_end') {
      room.turnDeadline = null;
      room.roundEndDeadline = Date.now() + this.roundEndPauseMs;
      const expectedVersion = room.stateVersion;
      const timer = setTimeout(() => {
        void this.handleRoundEndTimer(room.roomCode, expectedVersion);
      }, this.roundEndPauseMs);
      timer.unref?.();
      this.roundEndTimers.set(room.roomCode, timer);
      return;
    }

    room.roundEndDeadline = null;
    const timerSeconds = room.settings.turnTimerSeconds;
    if (
      timerSeconds > 0 &&
      game.currentTurnPlayerId &&
      (game.phase === 'bidding' || game.phase === 'choosing_trump' || game.phase === 'playing')
    ) {
      room.turnDeadline = Date.now() + timerSeconds * 1000;
      const expectedVersion = room.stateVersion;
      const expectedPlayerId = game.currentTurnPlayerId;
      const timer = setTimeout(() => {
        void this.handleTurnTimeout(room.roomCode, expectedVersion, expectedPlayerId);
      }, timerSeconds * 1000);
      timer.unref?.();
      this.turnTimers.set(room.roomCode, timer);
    } else {
      room.turnDeadline = null;
    }
  }

  private async handleTrickAdvanceTimer(roomCode: string, expectedVersion: number): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || room.stateVersion !== expectedVersion || !room.game) return;
      if (room.game.phase !== 'trick_end') return;

      const nextGame = advanceAfterTrick(room.game);
      room.game = nextGame;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      if (nextGame.phase === 'game_end') {
        room.status = 'finished';
        room.turnDeadline = null;
        room.roundEndDeadline = null;
        this.clearRoomTimers(roomCode);
      } else {
        this.scheduleGameTimers(room);
      }

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  private async handleRoundEndTimer(roomCode: string, expectedVersion: number): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || room.stateVersion !== expectedVersion || !room.game) return;
      if (room.game.phase !== 'round_end') return;

      const nextGame = startNextRound(room.game);
      room.game = nextGame;
      room.roundEndDeadline = null;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onCardsDealt?.(room, nextGame.roundNumber);
      this.options.onBroadcastState?.(room);
    });
  }

  private async handleTurnTimeout(
    roomCode: string,
    expectedVersion: number,
    expectedPlayerId: string
  ): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || room.stateVersion !== expectedVersion || !room.game) return;
      if (room.game.currentTurnPlayerId !== expectedPlayerId) return;

      const player = room.players.find((p) => p.id === expectedPlayerId);
      room.game = this.executeAutoMove(room.game, expectedPlayerId);
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      if (player) {
        const msg = this.createSystemMessage(`Auto-played for ${player.name} (timer expired).`);
        this.appendChat(room, msg);
        this.options.onChatMessage?.(room.roomCode, msg);
      }

      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  private executeAutoMove(game: EngineState, playerId: string): EngineState {
    if (game.phase === 'bidding') {
      const bid = pickFallbackBid(game);
      return submitBid(game, playerId, bid);
    }
    if (game.phase === 'choosing_trump') {
      const suit = pickFallbackTrump(game, playerId);
      return selectTrump(game, playerId, suit);
    }
    if (game.phase === 'playing') {
      const cardId = pickFallbackCardId(game, playerId);
      return playCard(game, playerId, cardId);
    }
    return game;
  }

  async createRoom(
    rawName: string,
    socketId: string
  ): Promise<{ room: RoomRecord; player: RoomPlayerRecord }> {
    const nameCheck = validatePlayerName(rawName);
    if (!nameCheck.valid) {
      throw new RoomActionError(
        nameCheck.error ?? 'Please enter a valid name (1–15 characters).',
        'INVALID_INPUT'
      );
    }
    const name = nameCheck.sanitized;

    const roomCode = await this.generateUniqueRoomCode();
    return this.withRoomLock(roomCode, async () => {
      const now = Date.now();
      const player: RoomPlayerRecord = {
        id: crypto.randomUUID(),
        name,
        sessionToken: crypto.randomUUID(),
        socketId,
        seatIndex: 0,
        isAdmin: true,
        connected: true,
        disconnectedAt: null,
      };

      const room: RoomRecord = {
        roomCode,
        status: 'lobby',
        settings: { ...DEFAULT_ROOM_SETTINGS },
        players: [player],
        game: null,
        chat: [this.createSystemMessage(`${name} created room ${roomCode}.`)],
        stateVersion: 1,
        turnDeadline: null,
        roundEndDeadline: null,
        createdAt: now,
        lastActivityAt: now,
      };

      await this.store.set(room);
      return { room, player };
    });
  }

  async joinRoom(
    rawRoomCode: string,
    rawName: string,
    socketId: string
  ): Promise<{ room: RoomRecord; player: RoomPlayerRecord }> {
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (!isValidRoomCode(roomCode)) {
      throw new RoomActionError(
        'Room not found. Check the 5-character code and try again.',
        'ROOM_NOT_FOUND'
      );
    }

    const nameCheck = validatePlayerName(rawName);
    if (!nameCheck.valid) {
      throw new RoomActionError(
        nameCheck.error ?? 'Please enter a valid name (1–15 characters).',
        'INVALID_INPUT'
      );
    }

    return this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) {
        throw new RoomActionError(`Room ${roomCode} does not exist.`, 'ROOM_NOT_FOUND');
      }
      if (room.status !== 'lobby') {
        throw new RoomActionError(
          'This game has already started. Use your previous session to rejoin if you were seated.',
          'GAME_ALREADY_STARTED'
        );
      }
      if (room.players.length >= room.settings.maxPlayers) {
        throw new RoomActionError('This room is full.', 'ROOM_FULL');
      }

      const finalName = disambiguatePlayerName(
        nameCheck.sanitized,
        room.players.map((p) => p.name)
      );

      const player: RoomPlayerRecord = {
        id: crypto.randomUUID(),
        name: finalName,
        sessionToken: crypto.randomUUID(),
        socketId,
        seatIndex: room.players.length,
        isAdmin: false,
        connected: true,
        disconnectedAt: null,
      };

      room.players.push(player);
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();
      const msg = this.createSystemMessage(`${finalName} joined the room.`);
      this.appendChat(room, msg);
      this.options.onChatMessage?.(roomCode, msg);

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
      return { room, player };
    });
  }

  async rejoinRoom(
    rawRoomCode: string,
    playerId: string,
    sessionToken: string,
    socketId: string
  ): Promise<{ room: RoomRecord; player: RoomPlayerRecord }> {
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (!isValidRoomCode(roomCode) || !playerId || !sessionToken) {
      throw new RoomActionError('Invalid session credentials.', 'SESSION_INVALID');
    }

    return this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) {
        throw new RoomActionError('Room no longer exists.', 'ROOM_NOT_FOUND');
      }

      const player = room.players.find((p) => p.id === playerId);
      if (!player || player.sessionToken !== sessionToken) {
        throw new RoomActionError('Session expired or invalid.', 'SESSION_INVALID');
      }

      const wasDisconnected = !player.connected;
      player.socketId = socketId;
      player.connected = true;
      player.disconnectedAt = null;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      if (player.isAdmin) {
        this.clearAdminTransferTimer(roomCode);
      }

      if (wasDisconnected) {
        const msg = this.createSystemMessage(`${player.name} reconnected.`);
        this.appendChat(room, msg);
        this.options.onChatMessage?.(roomCode, msg);
      }

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
      return { room, player };
    });
  }

  async handleDisconnect(roomCode: string, playerId: string, socketId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) return;
      const player = room.players.find((p) => p.id === playerId);
      if (!player || player.socketId !== socketId) return;

      player.connected = false;
      player.socketId = null;
      player.disconnectedAt = Date.now();
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      if (player.isAdmin) {
        this.clearAdminTransferTimer(roomCode);
        const timer = setTimeout(() => {
          void this.transferAdminIfStillDisconnected(roomCode, player.id);
        }, this.adminDisconnectGraceMs);
        timer.unref?.();
        this.adminTransferTimers.set(roomCode, timer);
      }

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  private async transferAdminIfStillDisconnected(
    roomCode: string,
    formerAdminId: string
  ): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) return;
      const formerAdmin = room.players.find((p) => p.id === formerAdminId);
      if (!formerAdmin || formerAdmin.connected || !formerAdmin.isAdmin) return;

      const replacement = room.players.find((p) => p.id !== formerAdminId && p.connected);
      if (!replacement) return;

      formerAdmin.isAdmin = false;
      replacement.isAdmin = true;
      room.stateVersion += 1;

      const msg = this.createSystemMessage(
        `${replacement.name} is now the room admin (${formerAdmin.name} disconnected).`
      );
      this.appendChat(room, msg);
      this.options.onChatMessage?.(room.roomCode, msg);

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async leaveRoom(roomCode: string, playerId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) return;
      const leaving = room.players.find((p) => p.id === playerId);
      if (!leaving) return;

      this.clearAdminTransferTimer(roomCode);
      await this.removePlayerInternal(room, leaving, 'left the room');
    });
  }

  async kickPlayer(roomCode: string, adminId: string, targetPlayerId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) throw new RoomActionError('Room not found.', 'ROOM_NOT_FOUND');

      const admin = room.players.find((p) => p.id === adminId);
      if (!admin || !admin.isAdmin) {
        throw new RoomActionError('Only the admin can kick players.', 'UNAUTHORIZED');
      }
      if (adminId === targetPlayerId) {
        throw new RoomActionError('You cannot kick yourself.', 'INVALID_INPUT');
      }

      const target = room.players.find((p) => p.id === targetPlayerId);
      if (!target) {
        throw new RoomActionError('Player not found in room.', 'INVALID_INPUT');
      }

      const targetSocketId = target.socketId;
      await this.removePlayerInternal(room, target, 'was removed by the admin');
      if (targetSocketId) {
        this.options.onPlayerKicked?.(targetSocketId, 'You were removed by the room admin.');
      }
    });
  }

  private async removePlayerInternal(
    room: RoomRecord,
    target: RoomPlayerRecord,
    actionDescription: string
  ): Promise<void> {
    const remaining = room.players.filter((p) => p.id !== target.id);
    if (remaining.length === 0) {
      this.clearRoomTimers(room.roomCode);
      await this.store.delete(room.roomCode);
      return;
    }

    if (target.isAdmin) {
      const nextAdmin = remaining.find((p) => p.connected) ?? remaining[0];
      nextAdmin.isAdmin = true;
      const adminMsg = this.createSystemMessage(`${nextAdmin.name} is now the room admin.`);
      this.appendChat(room, adminMsg);
      this.options.onChatMessage?.(room.roomCode, adminMsg);
    }

    room.players = this.reindexSeats(remaining);
    const leaveMsg = this.createSystemMessage(`${target.name} ${actionDescription}.`);
    this.appendChat(room, leaveMsg);
    this.options.onChatMessage?.(room.roomCode, leaveMsg);

    if (room.status === 'playing' && room.game) {
      const prevRound = room.game.roundNumber;
      const updatedGame = removePlayerFromMatch(room.game, target.id);
      if (!updatedGame) {
        this.clearRoomTimers(room.roomCode);
        room.game = null;
        room.status = 'lobby';
        room.turnDeadline = null;
        room.roundEndDeadline = null;
        const resetMsg = this.createSystemMessage(
          'Fewer than 2 players remain. Returned to lobby.'
        );
        this.appendChat(room, resetMsg);
        this.options.onChatMessage?.(room.roomCode, resetMsg);
      } else {
        room.game = updatedGame;
        if (updatedGame.phase === 'game_end') {
          room.status = 'finished';
          room.turnDeadline = null;
          room.roundEndDeadline = null;
          this.clearRoomTimers(room.roomCode);
        } else {
          this.scheduleGameTimers(room);
          if (updatedGame.roundNumber > prevRound && updatedGame.phase === 'bidding') {
            this.options.onCardsDealt?.(room, updatedGame.roundNumber);
          }
        }
      }
    }

    room.stateVersion += 1;
    room.lastActivityAt = Date.now();
    await this.store.set(room);
    this.options.onBroadcastState?.(room);
  }

  async updateSettings(
    roomCode: string,
    adminId: string,
    patch: Partial<RoomSettings>
  ): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) throw new RoomActionError('Room not found.', 'ROOM_NOT_FOUND');
      const admin = room.players.find((p) => p.id === adminId);
      if (!admin || !admin.isAdmin) {
        throw new RoomActionError('Only the admin can update settings.', 'UNAUTHORIZED');
      }
      if (room.status !== 'lobby') {
        throw new RoomActionError(
          'Settings can only be changed in the lobby.',
          'GAME_ALREADY_STARTED'
        );
      }

      const nextSettings = normalizeRoomSettings(room.settings, patch);
      if (nextSettings.maxPlayers < room.players.length) {
        throw new RoomActionError(
          `Cannot set max players below current player count (${room.players.length}).`,
          'INVALID_INPUT'
        );
      }

      room.settings = nextSettings;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async startGame(roomCode: string, adminId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) throw new RoomActionError('Room not found.', 'ROOM_NOT_FOUND');

      const admin = room.players.find((p) => p.id === adminId);
      if (!admin || !admin.isAdmin) {
        throw new RoomActionError('Only the admin can start the game.', 'UNAUTHORIZED');
      }
      if (room.status !== 'lobby') {
        throw new RoomActionError('Game has already started.', 'GAME_ALREADY_STARTED');
      }
      if (room.players.length < 2) {
        throw new RoomActionError('Need at least 2 players to start.', 'INVALID_INPUT');
      }
      if (room.players.some((p) => !p.connected)) {
        throw new RoomActionError(
          'Wait for disconnected players to reconnect or kick them before starting.',
          'INVALID_INPUT'
        );
      }

      const game = createMatchState(
        room.players.map((p) => ({ id: p.id, name: p.name, seatIndex: p.seatIndex })),
        room.settings
      );

      room.status = 'playing';
      room.game = game;
      room.roundEndDeadline = null;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      const msg = this.createSystemMessage(
        `Game started! Round 1 of ${game.totalRounds} (${game.cardsInRound} card${game.cardsInRound === 1 ? '' : 's'}).`
      );
      this.appendChat(room, msg);
      this.options.onChatMessage?.(roomCode, msg);

      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onCardsDealt?.(room, 1);
      this.options.onBroadcastState?.(room);
    });
  }

  async playAgain(roomCode: string, adminId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) throw new RoomActionError('Room not found.', 'ROOM_NOT_FOUND');
      const admin = room.players.find((p) => p.id === adminId);
      if (!admin || !admin.isAdmin) {
        throw new RoomActionError('Only the admin can restart the game.', 'UNAUTHORIZED');
      }
      if (room.status !== 'finished') {
        throw new RoomActionError('Game is not finished yet.', 'INVALID_TURN');
      }

      this.clearRoomTimers(roomCode);
      room.status = 'lobby';
      room.game = null;
      room.turnDeadline = null;
      room.roundEndDeadline = null;
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      const msg = this.createSystemMessage('Returned to lobby for a new match.');
      this.appendChat(room, msg);
      this.options.onChatMessage?.(roomCode, msg);

      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async placeBid(roomCode: string, playerId: string, bid: number): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || !room.game || room.status !== 'playing') {
        throw new RoomActionError('No active game.', 'INVALID_TURN');
      }

      try {
        room.game = submitBid(room.game, playerId, bid);
      } catch (err) {
        if (err instanceof EngineError) {
          throw new RoomActionError(err.message, err.code);
        }
        throw err;
      }

      room.stateVersion += 1;
      room.lastActivityAt = Date.now();
      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async chooseTrump(roomCode: string, playerId: string, suit: Suit): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || !room.game || room.status !== 'playing') {
        throw new RoomActionError('No active game.', 'INVALID_TURN');
      }
      if (!['S', 'D', 'C', 'H'].includes(suit)) {
        throw new RoomActionError('Invalid trump suit.', 'INVALID_INPUT');
      }

      try {
        room.game = selectTrump(room.game, playerId, suit);
      } catch (err) {
        if (err instanceof EngineError) {
          throw new RoomActionError(err.message, err.code);
        }
        throw err;
      }

      room.stateVersion += 1;
      room.lastActivityAt = Date.now();
      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async playCardAction(roomCode: string, playerId: string, cardId: string): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || !room.game || room.status !== 'playing') {
        throw new RoomActionError('No active game.', 'INVALID_TURN');
      }

      try {
        room.game = playCard(room.game, playerId, cardId);
      } catch (err) {
        if (err instanceof EngineError) {
          throw new RoomActionError(err.message, err.code);
        }
        throw err;
      }

      room.stateVersion += 1;
      room.lastActivityAt = Date.now();
      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async skipDisconnectedPlayer(
    roomCode: string,
    adminId: string,
    targetPlayerId: string
  ): Promise<void> {
    await this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room || !room.game || room.status !== 'playing') {
        throw new RoomActionError('No active game.', 'INVALID_TURN');
      }
      const admin = room.players.find((p) => p.id === adminId);
      if (!admin || !admin.isAdmin) {
        throw new RoomActionError('Only the admin can skip a disconnected player.', 'UNAUTHORIZED');
      }
      const target = room.players.find((p) => p.id === targetPlayerId);
      if (!target || target.connected) {
        throw new RoomActionError('Player is currently connected.', 'INVALID_INPUT');
      }
      if (room.game.currentTurnPlayerId !== targetPlayerId) {
        throw new RoomActionError('It is not that player’s turn right now.', 'INVALID_TURN');
      }

      room.game = this.executeAutoMove(room.game, targetPlayerId);
      room.stateVersion += 1;
      room.lastActivityAt = Date.now();

      const msg = this.createSystemMessage(
        `Admin skipped disconnected player ${target.name} with a fallback move.`
      );
      this.appendChat(room, msg);
      this.options.onChatMessage?.(roomCode, msg);

      this.scheduleGameTimers(room);
      await this.store.set(room);
      this.options.onBroadcastState?.(room);
    });
  }

  async addChatMessage(
    roomCode: string,
    playerId: string,
    rawText: string
  ): Promise<ChatMessage> {
    const text = sanitizeChatText(rawText);
    if (!text) {
      throw new RoomActionError('Message cannot be empty.', 'INVALID_INPUT');
    }

    return this.withRoomLock(roomCode, async () => {
      const room = await this.store.get(roomCode);
      if (!room) throw new RoomActionError('Room not found.', 'ROOM_NOT_FOUND');
      const player = room.players.find((p) => p.id === playerId);
      if (!player) throw new RoomActionError('Player not found.', 'UNAUTHORIZED');

      const message: ChatMessage = {
        id: crypto.randomUUID(),
        playerId: player.id,
        playerName: player.name,
        text,
        timestamp: Date.now(),
      };
      this.appendChat(room, message);
      room.lastActivityAt = Date.now();
      await this.store.set(room);
      return message;
    });
  }

  async getRoom(roomCode: string): Promise<RoomRecord | undefined> {
    return this.store.get(normalizeRoomCode(roomCode));
  }

  /**
   * Builds the per-player authoritative view, ensuring other players' hands
   * and chat messages are never exposed in game state.
   */
  toClientRoomState(room: RoomRecord, viewerPlayerId: string): ClientRoomState {
    const game = room.game;
    const enginePlayerById = new Map(game?.players.map((ep) => [ep.id, ep]) ?? []);

    const players: PublicPlayer[] = room.players.map((p) => {
      const ep = enginePlayerById.get(p.id);
      return {
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        isAdmin: p.isAdmin,
        connected: p.connected,
        disconnectedAt: p.disconnectedAt,
        handCount: ep ? ep.hand.length : 0,
        bid: ep ? ep.bid : null,
        tricksWon: ep ? ep.tricksWon : 0,
        totalScore: ep ? ep.totalScore : 0,
      };
    });

    const viewerEngine = enginePlayerById.get(viewerPlayerId);
    const myHand: Card[] = viewerEngine ? viewerEngine.hand : [];
    const legalCardIds =
      game && game.phase === 'playing' && game.currentTurnPlayerId === viewerPlayerId
        ? getLegalCardIds(myHand, game.ledSuit)
        : [];

    const forbiddenBid =
      game && game.phase === 'bidding' && game.currentTurnPlayerId === viewerPlayerId
        ? getForbiddenBidForState(game)
        : null;

    let waitingForDisconnectedPlayerId: string | null = null;
    if (room.status === 'playing' && game) {
      if (game.currentTurnPlayerId) {
        const turnPlayer = room.players.find((p) => p.id === game.currentTurnPlayerId);
        if (turnPlayer && !turnPlayer.connected) {
          waitingForDisconnectedPlayerId = turnPlayer.id;
        }
      }
      if (!waitingForDisconnectedPlayerId) {
        const stalled = room.players.find(
          (p) => !p.connected && p.disconnectedAt && Date.now() - p.disconnectedAt > 5000
        );
        if (stalled) {
          waitingForDisconnectedPlayerId = stalled.id;
        }
      }
    }

    const publicGame: PublicGameState | null = game
      ? {
          phase: game.phase,
          roundNumber: game.roundNumber,
          totalRounds: game.totalRounds,
          cardsInRound: game.cardsInRound,
          trumpSuit: game.trumpSuit,
          dealerIndex: game.dealerIndex,
          firstBidderIndex: game.firstBidderIndex,
          currentTurnPlayerId: game.currentTurnPlayerId,
          trumpChooserPlayerId: game.trumpChooserPlayerId,
          turnDeadline: room.turnDeadline,
          roundEndDeadline: room.roundEndDeadline,
          currentTrick: game.currentTrick,
          ledSuit: game.ledSuit,
          trickNumber: game.trickNumber,
          lastTrickWinnerId: game.lastTrickWinnerId,
          lastTrickWinningCardId: game.lastTrickWinningCardId,
          forbiddenBid,
          roundHistory: game.roundHistory,
          leaderboard: game.leaderboard,
        }
      : null;

    return {
      roomCode: room.roomCode,
      status: room.status,
      settings: room.settings,
      selfPlayerId: viewerPlayerId,
      players,
      myHand,
      legalCardIds,
      game: publicGame,
      waitingForDisconnectedPlayerId,
      stateVersion: room.stateVersion,
    };
  }

  async cleanupStaleRooms(now = Date.now()): Promise<number> {
    const rooms = await this.store.listAll();
    let deleted = 0;

    for (const room of rooms) {
      const anyConnected = room.players.some((p) => p.connected);
      const idleMs = now - room.lastActivityAt;
      if ((!anyConnected && idleMs > this.emptyRoomTtlMs) || idleMs > this.idleRoomTtlMs) {
        this.clearRoomTimers(room.roomCode);
        this.clearAdminTransferTimer(room.roomCode);
        await this.store.delete(room.roomCode);
        deleted++;
      }
    }
    return deleted;
  }
}
