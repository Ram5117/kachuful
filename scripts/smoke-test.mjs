import { io } from 'socket.io-client';

const rawUrl = process.env.SERVER_URL?.trim() || 'http://127.0.0.1:3001';
const serverUrl = rawUrl.replace(/\/+$/, '');
const TIMEOUT_MS = 20_000;

function withTimeout(promise, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`Timed out waiting for: ${label}`)), TIMEOUT_MS);
    }),
  ]);
}

function connectClient(name, version) {
  return withTimeout(
    new Promise((resolve, reject) => {
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        auth: version ? { version } : undefined,
        reconnection: false,
        timeout: 10_000,
      });

      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (err) => {
        socket.close();
        reject(new Error(`${name} connect_error: ${err.message}`));
      });
    }),
    `${name} socket connect`
  );
}

function emitAck(socket, event, payload) {
  return withTimeout(
    new Promise((resolve, reject) => {
      const args = payload === undefined ? [] : [payload];
      socket.emit(event, ...args, (res) => {
        if (res && res.ok) {
          resolve(res.data);
        } else {
          reject(new Error(`${event} failed: ${res?.error || 'unknown error'}`));
        }
      });
    }),
    event
  );
}

function waitForRoomStateWithTwoPlayers(socket, roomCode, label) {
  return withTimeout(
    new Promise((resolve) => {
      const onState = (state) => {
        if (
          state &&
          state.roomCode === roomCode &&
          Array.isArray(state.players) &&
          state.players.length === 2
        ) {
          socket.off('room:state', onState);
          resolve(state);
        }
      };
      socket.on('room:state', onState);
    }),
    `${label} room:state (2 players)`
  );
}

async function main() {
  console.log(`[smoke-test] Target server: ${serverUrl}`);

  const healthRes = await withTimeout(fetch(`${serverUrl}/healthz`), 'GET /healthz');
  if (!healthRes.ok) {
    throw new Error(`GET /healthz returned HTTP ${healthRes.status}`);
  }
  const health = await healthRes.json();
  if (!health?.ok) {
    throw new Error(`GET /healthz payload unexpected: ${JSON.stringify(health)}`);
  }
  console.log(`[smoke-test] /healthz OK (version=${health.version})`);

  const host = await connectClient('host', health.version);
  const guest = await connectClient('guest', health.version);

  try {
    const created = await emitAck(host, 'room:create', { playerName: 'SmokeHost' });
    const { roomCode } = created;
    if (!roomCode) {
      throw new Error('room:create did not return roomCode');
    }
    console.log(`[smoke-test] Created room ${roomCode}`);

    const hostStatePromise = waitForRoomStateWithTwoPlayers(host, roomCode, 'host');
    const guestStatePromise = waitForRoomStateWithTwoPlayers(guest, roomCode, 'guest');

    await emitAck(guest, 'room:join', { roomCode, playerName: 'SmokeGuest' });

    const [hostState, guestState] = await Promise.all([hostStatePromise, guestStatePromise]);
    const names = hostState.players.map((p) => p.name).sort().join(', ');
    if (guestState.players.length !== 2) {
      throw new Error('Guest did not receive 2 players in room:state');
    }

    console.log(`[smoke-test] Both clients received room:state (${names})`);
    await emitAck(guest, 'room:leave');
    await emitAck(host, 'room:leave');
    console.log('[smoke-test] PASS');
  } finally {
    host.close();
    guest.close();
  }
}

main().catch((err) => {
  console.error(`[smoke-test] FAIL: ${err.message}`);
  process.exit(1);
});
