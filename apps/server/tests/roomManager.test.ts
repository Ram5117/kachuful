import { afterEach, describe, expect, it } from 'vitest';
import {
  CHAT_MAX_LENGTH,
  ROOM_CODE_LENGTH,
  disambiguatePlayerName,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizeChatText,
  validatePlayerName,
} from '@kachuful/shared';
import { InMemoryRoomStore } from '../src/store/RoomStore.js';
import { RoomActionError, RoomManager } from '../src/roomManager.js';

describe('Code and name normalisation', () => {
  it('normalises room codes case-insensitively and rejects 0/O/1/I/L', () => {
    expect(normalizeRoomCode('ab3xk')).toBe('AB3XK');
    expect(normalizeRoomCode(' Ab3xK ')).toBe('AB3XK');
    expect(isValidRoomCode('AB3XK')).toBe(true);
    expect(isValidRoomCode('AB0XK')).toBe(false);
    expect(isValidRoomCode('ABOXK')).toBe(false);
    expect(isValidRoomCode('AB1XK')).toBe(false);
    expect(isValidRoomCode('ABIXK')).toBe(false);
    expect(isValidRoomCode('ABLXK')).toBe(false);
  });

  it('validates names (1-15 chars, strips control chars) and disambiguates duplicates', () => {
    expect(validatePlayerName('   ').valid).toBe(false);
    expect(validatePlayerName('\u0000\u0007  ').valid).toBe(false);
    expect(validatePlayerName('abcdefghijklmnop').valid).toBe(false); // 16 chars
    expect(validatePlayerName('  meet\u0007  ')).toEqual({
      valid: true,
      sanitized: 'meet',
      error: null,
    });

    expect(disambiguatePlayerName('meet', ['Aarav'])).toBe('meet');
    expect(disambiguatePlayerName('meet', ['meet'])).toBe('meet 2');
    expect(disambiguatePlayerName('Meet', ['meet', 'meet 2'])).toBe('Meet 3');
    expect(disambiguatePlayerName('abcdefghijklmno', ['abcdefghijklmno'])).toBe(
      'abcdefghijklm 2'
    );
  });

  it('sanitizes chat text and enforces 200-char max length', () => {
    const long = 'a'.repeat(250);
    expect(sanitizeChatText(long)).toHaveLength(CHAT_MAX_LENGTH);
    expect(sanitizeChatText('  hello\u0001world  ')).toBe('helloworld');
  });
});

describe('RoomManager', () => {
  const managers: RoomManager[] = [];

  afterEach(() => {
    while (managers.length > 0) {
      managers.pop()!.dispose();
    }
  });

  function createManager() {
    const mgr = new RoomManager(new InMemoryRoomStore(), {
      trickPauseMs: 50,
      roundEndPauseMs: 50,
      adminDisconnectGraceMs: 100,
    });
    managers.push(mgr);
    return mgr;
  }

  it('creates unambiguous codes, normalises join code, auto-numbers duplicate names, and enforces full/started checks', async () => {
    const mgr = createManager();
    await expect(mgr.createRoom('   ', 'sock-0')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });

    const { room, player: admin } = await mgr.createRoom('  meet\u0001  ', 'sock-1');
    expect(room.settings.scoringModel).toBe('tricks_times_ten');
    expect(room.settings.zeroBidBonusTen).toBe(true);
    expect(room.roomCode).toHaveLength(ROOM_CODE_LENGTH);
    expect(room.roomCode).not.toMatch(/[0O1IL]/);
    expect(admin.name).toBe('meet');
    expect(admin.isAdmin).toBe(true);

    // Case-insensitive + whitespace-padded room code join + duplicate name disambiguation
    const messyCode = ` ${room.roomCode.toLowerCase()} `;
    await mgr.updateSettings(room.roomCode, admin.id, { maxPlayers: 3 });
    const { player: p2 } = await mgr.joinRoom(messyCode, 'Meet', 'sock-2');
    expect(p2.name).toBe('Meet 2');

    const { player: p3 } = await mgr.joinRoom(room.roomCode, 'Kabir', 'sock-3');
    expect(p3.name).toBe('Kabir');

    // Room full
    await expect(mgr.joinRoom(room.roomCode, 'Rohan', 'sock-4')).rejects.toMatchObject({
      code: 'ROOM_FULL',
    });

    // Start game directly once minimum connected players (2+) are present, with no ready check
    await expect(mgr.startGame(room.roomCode, p2.id)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    await mgr.startGame(room.roomCode, admin.id);
    const updatedRoom = (await mgr.getRoom(room.roomCode))!;

    // Verify per-player view never exposes other players' hands
    const adminView = mgr.toClientRoomState(updatedRoom, admin.id);
    const p2View = mgr.toClientRoomState(updatedRoom, p2.id);
    expect(adminView.myHand).toHaveLength(1);
    expect(p2View.myHand).toHaveLength(1);
    expect(adminView.myHand[0].id).not.toBe(p2View.myHand[0].id);

    // Joining an already started room fails
    await mgr.kickPlayer(room.roomCode, admin.id, p2.id);
    await expect(mgr.joinRoom(room.roomCode, 'Newcomer', 'sock-5')).rejects.toBeInstanceOf(
      RoomActionError
    );
  });

  it('supports session-token reconnection and admin transfer on leave', async () => {
    const mgr = createManager();
    const { room, player: admin } = await mgr.createRoom('Aarav', 'sock-1');
    const { player: p2 } = await mgr.joinRoom(room.roomCode, 'Diya', 'sock-2');
    await mgr.startGame(room.roomCode, admin.id);

    await mgr.handleDisconnect(room.roomCode, p2.id, 'sock-2');
    let stateRoom = (await mgr.getRoom(room.roomCode))!;
    expect(stateRoom.players.find((p) => p.id === p2.id)?.connected).toBe(false);

    await expect(
      mgr.rejoinRoom(room.roomCode, p2.id, 'wrong-token', 'sock-2b')
    ).rejects.toMatchObject({ code: 'SESSION_INVALID' });

    await mgr.rejoinRoom(room.roomCode, p2.id, p2.sessionToken, 'sock-2b');
    stateRoom = (await mgr.getRoom(room.roomCode))!;
    expect(stateRoom.players.find((p) => p.id === p2.id)?.connected).toBe(true);
    expect(stateRoom.players.find((p) => p.id === p2.id)?.socketId).toBe('sock-2b');

    await mgr.leaveRoom(room.roomCode, admin.id);
    stateRoom = (await mgr.getRoom(room.roomCode))!;
    expect(stateRoom.players).toHaveLength(1);
    expect(stateRoom.players[0].id).toBe(p2.id);
    expect(stateRoom.players[0].isAdmin).toBe(true);
  });

  it('allows admin to skip a disconnected player on their turn', async () => {
    const mgr = createManager();
    const { room, player: admin } = await mgr.createRoom('Aarav', 'sock-1');
    const { player: p2 } = await mgr.joinRoom(room.roomCode, 'Diya', 'sock-2');
    await mgr.startGame(room.roomCode, admin.id);

    let r = (await mgr.getRoom(room.roomCode))!;
    const firstTurnId = r.game!.currentTurnPlayerId!;
    if (firstTurnId === admin.id) {
      await mgr.placeBid(room.roomCode, admin.id, 0);
      r = (await mgr.getRoom(room.roomCode))!;
    }

    expect(r.game!.currentTurnPlayerId).toBe(p2.id);
    await mgr.handleDisconnect(room.roomCode, p2.id, 'sock-2');
    await mgr.skipDisconnectedPlayer(room.roomCode, admin.id, p2.id);

    r = (await mgr.getRoom(room.roomCode))!;
    const p2Engine = r.game!.players.find((p) => p.id === p2.id)!;
    expect(p2Engine.bid).not.toBeNull();
  });
});
