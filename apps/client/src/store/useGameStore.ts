import { create } from 'zustand';
import {
  normalizeRoomCode,
  type ClientRoomState,
  type RoomSettings,
  type SessionCredentials,
  type Suit,
} from '@kachuful/shared';
import { emitWithTimeout, getHealthUrl, getSocket } from '../lib/socket';
import {
  exitLandscapeFullscreen,
  loadAutoLandscapeSetting,
  saveAutoLandscapeSetting,
} from '../lib/landscape';
import { preloadAllCardImages } from '../lib/cards';
import { useChatStore } from './useChatStore';

const SESSION_STORAGE_KEY = 'kachuful_session_v1';
const NAME_STORAGE_KEY = 'kachuful_player_name_v1';
const BOOT_ID_STORAGE_KEY = 'kachuful_server_boot_id_v1';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type ServerWakeStatus = 'idle' | 'waking' | 'ready' | 'error';

interface GameStoreState {
  connectionStatus: ConnectionStatus;
  serverWakeStatus: ServerWakeStatus;
  versionMismatch: boolean;
  serverRestartedNotice: boolean;
  roomState: ClientRoomState | null;
  savedSession: SessionCredentials | null;
  savedName: string;
  isLoading: boolean;
  errorMessage: string | null;
  toastMessage: string | null;
  isScorecardOpen: boolean;
  dealNonce: number;
  initialized: boolean;
  autoLandscapeEnabled: boolean;

  initSocket: () => void;
  wakeServer: () => Promise<void>;
  setAutoLandscapeEnabled: (enabled: boolean) => void;
  clearError: () => void;
  setToast: (msg: string | null) => void;
  setSavedName: (name: string) => void;
  createRoom: (playerName: string) => Promise<boolean>;
  joinRoom: (roomCode: string, playerName: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  updateSettings: (settings: Partial<RoomSettings>) => Promise<void>;
  startGame: () => Promise<void>;
  playAgain: () => Promise<void>;
  kickPlayer: (targetPlayerId: string) => Promise<void>;
  skipDisconnected: (targetPlayerId: string) => Promise<void>;
  placeBid: (bid: number) => Promise<void>;
  chooseTrump: (suit: Suit) => Promise<void>;
  playCard: (cardId: string) => Promise<void>;
  setScorecardOpen: (open: boolean) => void;
}

function loadSession(): SessionCredentials | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionCredentials;
    if (parsed.roomCode && parsed.playerId && parsed.sessionToken) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function persistSession(session: SessionCredentials | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadSavedName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function persistSavedName(name: string): void {
  try {
    localStorage.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // ignore
  }
}

function loadStoredBootId(): string | null {
  try {
    return sessionStorage.getItem(BOOT_ID_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistStoredBootId(bootId: string): void {
  try {
    sessionStorage.setItem(BOOT_ID_STORAGE_KEY, bootId);
  } catch {
    // ignore storage errors
  }
}

let inFlightWake: Promise<void> | null = null;

export const useGameStore = create<GameStoreState>((set, get) => ({
  connectionStatus: 'connecting',
  serverWakeStatus: 'idle',
  versionMismatch: false,
  serverRestartedNotice: false,
  roomState: null,
  savedSession: loadSession(),
  savedName: loadSavedName(),
  isLoading: false,
  errorMessage: null,
  toastMessage: null,
  isScorecardOpen: false,
  dealNonce: 0,
  initialized: false,
  autoLandscapeEnabled: loadAutoLandscapeSetting(),

  setAutoLandscapeEnabled: (enabled) => {
    saveAutoLandscapeSetting(enabled);
    set({ autoLandscapeEnabled: enabled });
    if (!enabled) {
      void exitLandscapeFullscreen();
    }
  },

  wakeServer: async () => {
    if (inFlightWake) return inFlightWake;

    const alreadyConnected = get().connectionStatus === 'connected';
    if (!alreadyConnected) {
      set({ serverWakeStatus: 'waking' });
    }

    inFlightWake = (async () => {
      const deadline = Date.now() + 58_000;
      const healthUrl = getHealthUrl();

      while (Date.now() < deadline) {
        if (get().connectionStatus === 'connected') {
          set({ serverWakeStatus: 'ready' });
          return;
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
        try {
          const res = await fetch(healthUrl, {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal,
          });
          if (res.ok) {
            set({ serverWakeStatus: 'ready' });
            const socket = getSocket();
            if (get().initialized && !socket.connected) {
              socket.connect();
            }
            return;
          }
        } catch {
          // Server is likely still waking up on free tier; retry briefly
        } finally {
          window.clearTimeout(timeoutId);
        }

        await new Promise((resolve) => setTimeout(resolve, 2500));
      }

      if (get().connectionStatus !== 'connected') {
        set({ serverWakeStatus: 'error' });
      }
    })().finally(() => {
      inFlightWake = null;
    });

    return inFlightWake;
  },

  initSocket: () => {
    if (get().initialized) return;
    useChatStore.getState().initChatListeners();
    const socket = getSocket();

    socket.on('server:info', ({ bootId }) => {
      const prevBootId = loadStoredBootId();
      if (prevBootId && prevBootId !== bootId && get().savedSession) {
        set({ serverRestartedNotice: true });
      }
      persistStoredBootId(bootId);
    });

    socket.on('serverRestarting', ({ message }) => {
      set({
        serverRestartedNotice: true,
        toastMessage: message || 'Server is restarting…',
      });
    });

    socket.on('versionMismatch', () => {
      set({ versionMismatch: true });
    });

    socket.on('connect', () => {
      set({ connectionStatus: 'connected', serverWakeStatus: 'ready' });
      const session = get().savedSession;
      if (session) {
        socket.emit('room:rejoin', session, (res) => {
          if (res.ok) {
            persistSession(res.data);
            set({ savedSession: res.data, errorMessage: null, serverRestartedNotice: false });
          } else {
            const wasRestart = get().serverRestartedNotice;
            persistSession(null);
            useChatStore.getState().resetChat();
            void exitLandscapeFullscreen();
            set({
              savedSession: null,
              roomState: null,
              serverRestartedNotice: false,
              errorMessage:
                res.code === 'ROOM_NOT_FOUND'
                  ? wasRestart
                    ? 'The server restarted and the game was lost.'
                    : 'Your previous room has ended.'
                  : res.error,
            });
          }
        });
      }
    });

    socket.on('disconnect', () => {
      set({ connectionStatus: 'reconnecting' });
    });

    socket.io.on('reconnect_attempt', () => {
      set({ connectionStatus: 'reconnecting' });
    });

    socket.io.on('reconnect_failed', () => {
      set({ connectionStatus: 'disconnected' });
    });

    socket.on('connect_error', () => {
      set({ connectionStatus: 'reconnecting' });
    });

    socket.on('room:state', (nextState) => {
      const prev = get().roomState;
      const newRoundDealt =
        nextState.game &&
        prev?.game &&
        nextState.game.roundNumber > prev.game.roundNumber;

      if (nextState.status === 'playing') {
        preloadAllCardImages();
      }

      // Collapse chat popup automatically if bidding modal appears on self's turn
      if (
        nextState.game?.phase === 'bidding' &&
        nextState.game.currentTurnPlayerId === nextState.selfPlayerId
      ) {
        useChatStore.getState().closeChat();
      }

      set((state) => ({
        roomState: nextState,
        dealNonce: newRoundDealt ? state.dealNonce + 1 : state.dealNonce,
      }));
    });

    socket.on('game:cardsDealt', () => {
      preloadAllCardImages();
      set((state) => ({ dealNonce: state.dealNonce + 1 }));
    });

    socket.on('room:kicked', ({ reason }) => {
      persistSession(null);
      useChatStore.getState().resetChat();
      void exitLandscapeFullscreen();
      set({
        roomState: null,
        savedSession: null,
        errorMessage: reason || 'You were removed from the room.',
      });
    });

    set({ initialized: true });
    socket.connect();
  },

  clearError: () => set({ errorMessage: null }),
  setToast: (msg) => set({ toastMessage: msg }),
  setSavedName: (name) => {
    persistSavedName(name);
    set({ savedName: name });
  },

  createRoom: async (playerName) => {
    const trimmedName = playerName.trim();
    persistSavedName(trimmedName);
    set({ isLoading: true, errorMessage: null, savedName: trimmedName });
    const socket = getSocket();
    const res = await emitWithTimeout<SessionCredentials>((ack) =>
      socket.emit('room:create', { playerName: trimmedName }, ack)
    );
    if (!res.ok) {
      set({ isLoading: false, errorMessage: res.error });
      return false;
    }
    persistSession(res.data);
    set({ isLoading: false, savedSession: res.data });
    return true;
  },

  joinRoom: async (roomCode, playerName) => {
    const trimmedName = playerName.trim();
    const normalizedCode = normalizeRoomCode(roomCode);
    persistSavedName(trimmedName);
    set({ isLoading: true, errorMessage: null, savedName: trimmedName });
    const socket = getSocket();
    const res = await emitWithTimeout<SessionCredentials>((ack) =>
      socket.emit('room:join', { roomCode: normalizedCode, playerName: trimmedName }, ack)
    );
    if (!res.ok) {
      set({ isLoading: false, errorMessage: res.error });
      return false;
    }
    persistSession(res.data);
    set({ isLoading: false, savedSession: res.data });
    return true;
  },

  leaveRoom: async () => {
    void exitLandscapeFullscreen();
    const socket = getSocket();
    await emitWithTimeout((ack) => socket.emit('room:leave', ack));
    persistSession(null);
    useChatStore.getState().resetChat();
    set({
      roomState: null,
      savedSession: null,
      isScorecardOpen: false,
    });
  },

  updateSettings: async (settings) => {
    const socket = getSocket();
    const res = await emitWithTimeout((ack) =>
      socket.emit('room:updateSettings', { settings }, ack)
    );
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  startGame: async () => {
    preloadAllCardImages();
    set({ isLoading: true, errorMessage: null });
    const socket = getSocket();
    const res = await emitWithTimeout((ack) => socket.emit('room:startGame', ack));
    set({ isLoading: false });
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  playAgain: async () => {
    const socket = getSocket();
    const res = await emitWithTimeout((ack) => socket.emit('room:playAgain', ack));
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  kickPlayer: async (targetPlayerId) => {
    const socket = getSocket();
    const res = await emitWithTimeout((ack) =>
      socket.emit('room:kick', { targetPlayerId }, ack)
    );
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  skipDisconnected: async (targetPlayerId) => {
    const socket = getSocket();
    const res = await emitWithTimeout((ack) =>
      socket.emit('room:skipDisconnected', { targetPlayerId }, ack)
    );
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  placeBid: async (bid) => {
    useChatStore.getState().closeChat();
    const socket = getSocket();
    const res = await emitWithTimeout((ack) => socket.emit('game:bid', { bid }, ack));
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  chooseTrump: async (suit) => {
    useChatStore.getState().closeChat();
    const socket = getSocket();
    const res = await emitWithTimeout((ack) => socket.emit('game:chooseTrump', { suit }, ack));
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  playCard: async (cardId) => {
    useChatStore.getState().closeChat();
    const socket = getSocket();
    const res = await emitWithTimeout((ack) => socket.emit('game:playCard', { cardId }, ack));
    if (!res.ok) {
      set({ toastMessage: res.error });
    }
  },

  setScorecardOpen: (open) => {
    if (open) {
      useChatStore.getState().closeChat();
    }
    set({ isScorecardOpen: open });
  },
}));
