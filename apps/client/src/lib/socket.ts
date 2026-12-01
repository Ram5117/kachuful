import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@kachuful/shared';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

export const SERVER_URL: string =
  (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

export function getHealthUrl(): string {
  return SERVER_URL ? `${SERVER_URL}/healthz` : '/healthz';
}

let socketInstance: TypedClientSocket | null = null;

export function getSocket(): TypedClientSocket {
  if (!socketInstance) {
    socketInstance = io(SERVER_URL || undefined, {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      auth: {
        version: APP_VERSION,
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 700,
      reconnectionDelayMax: 4000,
      timeout: 15000,
    });
  }
  return socketInstance;
}

export function emitWithTimeout<T = void>(
  emitter: (ack: (res: AckResponse<T>) => void) => void,
  timeoutMs = 8000
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({
          ok: false,
          error: 'Server did not respond in time. Please check your connection.',
        });
      }
    }, timeoutMs);

    emitter((res) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(res);
      }
    });
  });
}
