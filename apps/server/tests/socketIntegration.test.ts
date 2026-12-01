import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ClientRoomState,
  ClientToServerEvents,
  ServerToClientEvents,
  SessionCredentials,
} from '@kachuful/shared';
import { InMemoryRoomStore } from '../src/store/RoomStore.js';
import { RoomManager } from '../src/roomManager.js';
import { SlidingWindowRateLimiter } from '../src/rateLimiter.js';
import { registerSocketHandlers } from '../src/socketHandlers.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function emitAsync<T = void>(
  fn: (ack: (res: AckResponse<T>) => void) => void
): Promise<AckResponse<T>> {
  return new Promise((resolve) => fn(resolve));
}

function waitForState(
  socket: ClientSocket,
  predicate: (state: ClientRoomState) => boolean,
  timeoutMs = 3000
): Promise<ClientRoomState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', handler);
      reject(new Error('Timed out waiting for room:state'));
    }, timeoutMs);

    const handler = (state: ClientRoomState) => {
      if (predicate(state)) {
        clearTimeout(timer);
        socket.off('room:state', handler);
        resolve(state);
      }
    };
    socket.on('room:state', handler);
  });
}

describe('Socket.IO integration', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('plays a match over Socket.IO with chat, hand privacy, and reconnection', async () => {
    const server = http.createServer();
    const io = new Server<ClientToServerEvents, ServerToClientEvents>(server);
    const store = new InMemoryRoomStore();
    const mgr = new RoomManager(store, {
      trickPauseMs: 30,
      onBroadcastState: (room) => {
        for (const p of room.players) {
          if (!p.connected || !p.socketId) continue;
          io.sockets.sockets.get(p.socketId)?.emit('room:state', mgr.toClientRoomState(room, p.id));
        }
      },
      onChatMessage: (roomCode, msg) => io.to(roomCode).emit('chat:message', msg),
    });

    registerSocketHandlers(io, mgr, new SlidingWindowRateLimiter());

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
    const url = `http://127.0.0.1:${addr.port}`;

    const c1: ClientSocket = ioClient(url, { transports: ['websocket'] });
    const c2: ClientSocket = ioClient(url, { transports: ['websocket'] });

    cleanups.push(async () => {
      c1.disconnect();
      c2.disconnect();
      mgr.dispose();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    });

    await Promise.all([
      new Promise<void>((r) => c1.once('connect', r)),
      new Promise<void>((r) => c2.once('connect', r)),
    ]);

    const createRes = await emitAsync<SessionCredentials>((ack) =>
      c1.emit('room:create', { playerName: 'Aarav' }, ack)
    );
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const roomCode = createRes.data.roomCode;

    const joinRes = await emitAsync<SessionCredentials>((ack) =>
      c2.emit('room:join', { roomCode, playerName: 'Diya' }, ack)
    );
    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;
    const c2Creds = joinRes.data;

    // Configure 1-round 1-card match
    await emitAsync((ack) =>
      c1.emit('room:updateSettings', { settings: { cardMode: 'increasing', maxCards: 1 } }, ack)
    );

    const p1StartPromise = waitForState(c1, (s) => s.status === 'playing');
    const p2StartPromise = waitForState(c2, (s) => s.status === 'playing');
    const startRes = await emitAsync((ack) => c1.emit('room:startGame', ack));
    expect(startRes.ok).toBe(true);

    const [s1, s2] = await Promise.all([p1StartPromise, p2StartPromise]);
    expect(s1.myHand).toHaveLength(1);
    expect(s2.myHand).toHaveLength(1);
    expect(s1.myHand[0].id).not.toBe(s2.myHand[0].id);

    // Chat delivery
    const chatPromise = new Promise<string>((resolve) => {
      c2.once('chat:message', (msg) => resolve(msg.text));
    });
    const chatRes = await emitAsync((ack) => c1.emit('chat:send', { text: 'Good luck!' }, ack));
    expect(chatRes.ok).toBe(true);
    expect(await chatPromise).toBe('Good luck!');

    // Rate limit: immediate second chat within 1s is rejected cleanly without crashing game
    const rateLimitedRes = await emitAsync((ack) =>
      c1.emit('chat:send', { text: 'Spam!' }, ack)
    );
    expect(rateLimitedRes.ok).toBe(false);
    if (!rateLimitedRes.ok) {
      expect(rateLimitedRes.code).toBe('RATE_LIMITED');
    }

    // Disconnect c2 and rejoin on a brand new socket using sessionToken
    c2.disconnect();
    const c2Reconnected: ClientSocket = ioClient(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      c2Reconnected.disconnect();
    });
    await new Promise<void>((r) => c2Reconnected.once('connect', r));

    const rejoinStatePromise = waitForState(c2Reconnected, (s) => s.status === 'playing');
    const rejoinRes = await emitAsync<SessionCredentials>((ack) =>
      c2Reconnected.emit('room:rejoin', c2Creds, ack)
    );
    expect(rejoinRes.ok).toBe(true);
    const rejoinedState = await rejoinStatePromise;
    expect(rejoinedState.myHand).toEqual(s2.myHand);
  });
});
