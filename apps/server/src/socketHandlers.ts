import type { Server, Socket } from 'socket.io';
import {
  type AckError,
  type AckResponse,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@kachuful/shared';
import type { RoomRecord } from './store/RoomStore.js';
import { RoomActionError, type RoomManager } from './roomManager.js';
import { SlidingWindowRateLimiter } from './rateLimiter.js';

interface SocketSessionData {
  roomCode?: string;
  playerId?: string;
}

type TypedServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketSessionData
>;
type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketSessionData
>;

function toAckError(err: unknown): AckError {
  if (err instanceof RoomActionError) {
    return { ok: false, error: err.message, code: err.code };
  }
  console.error('[socket error]', err);
  return { ok: false, error: 'An unexpected server error occurred.' };
}

export function registerSocketHandlers(
  io: TypedServer,
  roomManager: RoomManager,
  rateLimiter: SlidingWindowRateLimiter,
  serverMeta: { appVersion: string; bootId: string } = { appVersion: '1.0.0', bootId: 'default' }
): void {
  const broadcastRoomState = (room: RoomRecord) => {
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const sock = io.sockets.sockets.get(player.socketId);
      if (sock) {
        sock.emit('room:state', roomManager.toClientRoomState(room, player.id));
      }
    }
  };

  io.on('connection', (socket: TypedSocket) => {
    socket.emit('server:info', {
      version: serverMeta.appVersion,
      bootId: serverMeta.bootId,
    });

    const clientVersionRaw = socket.handshake.auth?.version;
    const clientVersion = typeof clientVersionRaw === 'string' ? clientVersionRaw.trim() : '';
    if (clientVersion && clientVersion !== serverMeta.appVersion) {
      socket.emit('versionMismatch', {
        clientVersion,
        serverVersion: serverMeta.appVersion,
      });
    }

    const requireSession = (): { roomCode: string; playerId: string } => {
      const { roomCode, playerId } = socket.data;
      if (!roomCode || !playerId) {
        throw new RoomActionError('You are not connected to a room.', 'UNAUTHORIZED');
      }
      return { roomCode, playerId };
    };

    const enforceRate = (bucket: string, maxEvents: number, windowMs: number) => {
      if (!rateLimiter.allow(`${socket.id}:${bucket}`, maxEvents, windowMs)) {
        throw new RoomActionError('You are sending actions too quickly. Slow down.', 'RATE_LIMITED');
      }
    };

    const safeAck = <T>(
      ack: ((res: AckResponse<T>) => void) | undefined,
      res: AckResponse<T>
    ) => {
      if (typeof ack === 'function') ack(res);
    };

    socket.on('room:create', async (payload, ack) => {
      try {
        enforceRate('room', 10, 10_000);
        const { room, player } = await roomManager.createRoom(payload?.playerName ?? '', socket.id);
        socket.data.roomCode = room.roomCode;
        socket.data.playerId = player.id;
        await socket.join(room.roomCode);

        safeAck(ack, {
          ok: true,
          data: {
            roomCode: room.roomCode,
            playerId: player.id,
            sessionToken: player.sessionToken,
          },
        });
        socket.emit('room:state', roomManager.toClientRoomState(room, player.id));
        socket.emit('chat:history', { roomCode: room.roomCode, messages: room.chat });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:join', async (payload, ack) => {
      try {
        enforceRate('room', 15, 10_000);
        const { room, player } = await roomManager.joinRoom(
          payload?.roomCode ?? '',
          payload?.playerName ?? '',
          socket.id
        );
        socket.data.roomCode = room.roomCode;
        socket.data.playerId = player.id;
        await socket.join(room.roomCode);

        safeAck(ack, {
          ok: true,
          data: {
            roomCode: room.roomCode,
            playerId: player.id,
            sessionToken: player.sessionToken,
          },
        });
        broadcastRoomState(room);
        socket.emit('chat:history', { roomCode: room.roomCode, messages: room.chat });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:rejoin', async (payload, ack) => {
      try {
        enforceRate('room', 20, 10_000);
        const { room, player } = await roomManager.rejoinRoom(
          payload?.roomCode ?? '',
          payload?.playerId ?? '',
          payload?.sessionToken ?? '',
          socket.id
        );
        socket.data.roomCode = room.roomCode;
        socket.data.playerId = player.id;
        await socket.join(room.roomCode);

        safeAck(ack, {
          ok: true,
          data: {
            roomCode: room.roomCode,
            playerId: player.id,
            sessionToken: player.sessionToken,
          },
        });
        broadcastRoomState(room);
        socket.emit('chat:history', { roomCode: room.roomCode, messages: room.chat });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:leave', async (ack) => {
      try {
        const { roomCode, playerId } = requireSession();
        socket.data.roomCode = undefined;
        socket.data.playerId = undefined;
        await socket.leave(roomCode);
        await roomManager.leaveRoom(roomCode, playerId);
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:updateSettings', async (payload, ack) => {
      try {
        enforceRate('action', 30, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.updateSettings(roomCode, playerId, payload?.settings ?? {});
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:startGame', async (ack) => {
      try {
        enforceRate('action', 10, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.startGame(roomCode, playerId);
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:playAgain', async (ack) => {
      try {
        enforceRate('action', 10, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.playAgain(roomCode, playerId);
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:kick', async (payload, ack) => {
      try {
        enforceRate('action', 15, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.kickPlayer(roomCode, playerId, payload?.targetPlayerId ?? '');
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('room:skipDisconnected', async (payload, ack) => {
      try {
        enforceRate('action', 15, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.skipDisconnectedPlayer(
          roomCode,
          playerId,
          payload?.targetPlayerId ?? ''
        );
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('game:bid', async (payload, ack) => {
      try {
        enforceRate('game', 25, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.placeBid(roomCode, playerId, Number(payload?.bid));
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('game:chooseTrump', async (payload, ack) => {
      try {
        enforceRate('game', 20, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.chooseTrump(roomCode, playerId, payload?.suit);
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('game:playCard', async (payload, ack) => {
      try {
        enforceRate('game', 25, 5_000);
        const { roomCode, playerId } = requireSession();
        await roomManager.playCardAction(roomCode, playerId, payload?.cardId ?? '');
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('chat:send', async (payload, ack) => {
      try {
        const { roomCode, playerId } = requireSession();
        if (!rateLimiter.allow(`${playerId}:chat`, 1, 1_000)) {
          throw new RoomActionError(
            'Slow down — max 1 message per second.',
            'RATE_LIMITED'
          );
        }
        const message = await roomManager.addChatMessage(
          roomCode,
          playerId,
          typeof payload?.text === 'string' ? payload.text : ''
        );
        io.to(roomCode).emit('chat:message', message);
        safeAck(ack, { ok: true, data: undefined });
      } catch (err) {
        safeAck(ack, toAckError(err));
      }
    });

    socket.on('disconnect', async () => {
      rateLimiter.clearKey(`${socket.id}:`);
      const { roomCode, playerId } = socket.data;
      if (roomCode && playerId) {
        await roomManager.handleDisconnect(roomCode, playerId, socket.id);
      }
    });
  });
}
