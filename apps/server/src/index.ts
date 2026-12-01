import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@kachuful/shared';
import { InMemoryRoomStore } from './store/RoomStore.js';
import { RoomManager } from './roomManager.js';
import { SlidingWindowRateLimiter } from './rateLimiter.js';
import { registerSocketHandlers } from './socketHandlers.js';
import { isOriginAllowed, loadServerConfig } from './config.js';

let config;
try {
  config = loadServerConfig();
} catch (err) {
  console.error(`[kachuful-server] Startup configuration error: ${(err as Error).message}`);
  process.exit(1);
}

const corsOriginCheck = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  if (isOriginAllowed(origin, config)) {
    callback(null, true);
    return;
  }
  callback(new Error(`Origin not allowed by CORS: ${origin ?? 'unknown'}`));
};

const app = express();
app.set('trust proxy', 1);
app.use(
  cors({
    origin: corsOriginCheck,
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);
app.use(express.json());

const store = new InMemoryRoomStore();
const rateLimiter = new SlidingWindowRateLimiter();

const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
  pingInterval: 10_000,
  pingTimeout: 20_000,
});

const roomManager = new RoomManager(store, {
  onBroadcastState: (room) => {
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const sock = io.sockets.sockets.get(player.socketId);
      if (sock) {
        sock.emit('room:state', roomManager.toClientRoomState(room, player.id));
      }
    }
  },
  onCardsDealt: (room, roundNumber) => {
    if (!room.game) return;
    for (const player of room.players) {
      if (!player.connected || !player.socketId) continue;
      const enginePlayer = room.game.players.find((ep) => ep.id === player.id);
      const sock = io.sockets.sockets.get(player.socketId);
      if (sock && enginePlayer) {
        sock.emit('game:cardsDealt', {
          roundNumber,
          cards: enginePlayer.hand,
        });
      }
    }
  },
  onChatMessage: (roomCode, message) => {
    io.to(roomCode).emit('chat:message', message);
  },
  onPlayerKicked: (socketId, reason) => {
    const sock = io.sockets.sockets.get(socketId);
    if (sock) {
      sock.emit('room:kicked', { reason });
      sock.data.roomCode = undefined;
      sock.data.playerId = undefined;
    }
  },
});

registerSocketHandlers(io, roomManager, rateLimiter, {
  appVersion: config.appVersion,
  bootId: config.bootId,
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({
    ok: true,
    version: config.appVersion,
  });
});

app.get('/health', async (_req, res) => {
  const rooms = await store.listAll();
  res.status(200).json({
    ok: true,
    version: config.appVersion,
    rooms: rooms.length,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Serve built client static files in production when present
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

server.listen(config.port, '0.0.0.0', () => {
  console.log(
    `[kachuful-server] listening on http://0.0.0.0:${config.port} (env=${config.nodeEnv}, version=${config.appVersion})`
  );
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;

  io.emit('serverRestarting', {
    message: 'Server is restarting. Reconnecting…',
  });

  const forceExit = setTimeout(() => {
    process.exit(0);
  }, 2500);
  forceExit.unref();

  setTimeout(() => {
    roomManager.dispose();
    io.close(() => {
      server.close(() => process.exit(0));
    });
  }, 150);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
