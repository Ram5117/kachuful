import { create } from 'zustand';
import type { ChatMessage } from '@kachuful/shared';
import { emitWithTimeout, getSocket } from '../lib/socket';

export interface SpeechBubble {
  id: string;
  text: string;
  timestamp: number;
}

export type ChatMode = 'closed' | 'compose' | 'recent';

interface ChatStoreState {
  messages: ChatMessage[];
  chatMode: ChatMode;
  unreadCount: number;
  bubblesByPlayerId: Record<string, SpeechBubble>;
  chatError: string | null;
  initialized: boolean;

  initChatListeners: () => void;
  openCompose: () => void;
  closeChat: () => void;
  clearChatError: () => void;
  sendChat: (text: string) => Promise<boolean>;
  resetChat: () => void;
}

const bubbleTimers = new Map<string, ReturnType<typeof setTimeout>>();
let autoFadeTimer: ReturnType<typeof setTimeout> | null = null;

function clearAutoFadeTimer(): void {
  if (autoFadeTimer) {
    clearTimeout(autoFadeTimer);
    autoFadeTimer = null;
  }
}

function truncateBubbleText(text: string, maxLen = 60): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

export const useChatStore = create<ChatStoreState>((set, get) => {
  const scheduleRecentAutoFade = () => {
    clearAutoFadeTimer();
    autoFadeTimer = setTimeout(() => {
      autoFadeTimer = null;
      set((state) => (state.chatMode === 'recent' ? { chatMode: 'closed' } : state));
    }, 5000);
  };

  return {
    messages: [],
    chatMode: 'closed',
    unreadCount: 0,
    bubblesByPlayerId: {},
    chatError: null,
    initialized: false,

    initChatListeners: () => {
      if (get().initialized) return;
      const socket = getSocket();

      socket.on('chat:history', ({ messages }) => {
        set({ messages: messages.slice(-100) });
      });

      socket.on('chat:message', (message) => {
        set((state) => {
          const exists = state.messages.some((m) => m.id === message.id);
          if (exists) return state;

          const nextMessages = [...state.messages, message].slice(-100);
          const isCompose = state.chatMode === 'compose';
          const nextUnread =
            isCompose || message.system ? state.unreadCount : state.unreadCount + 1;

          if (message.system) {
            return { messages: nextMessages, unreadCount: nextUnread };
          }

          const prevTimer = bubbleTimers.get(message.playerId);
          if (prevTimer) clearTimeout(prevTimer);

          const bubble: SpeechBubble = {
            id: message.id,
            text: truncateBubbleText(message.text, 60),
            timestamp: message.timestamp,
          };

          const timer = setTimeout(() => {
            bubbleTimers.delete(message.playerId);
            set((curr) => {
              const currentBubble = curr.bubblesByPlayerId[message.playerId];
              if (!currentBubble || currentBubble.id !== bubble.id) return curr;
              const copy = { ...curr.bubblesByPlayerId };
              delete copy[message.playerId];
              return { bubblesByPlayerId: copy };
            });
          }, 4000);
          bubbleTimers.set(message.playerId, timer);

          // If not composing, briefly show transient 'recent' popup and auto-fade after 5s
          const nextMode: ChatMode = isCompose ? 'compose' : 'recent';
          if (nextMode === 'recent') {
            scheduleRecentAutoFade();
          }

          return {
            messages: nextMessages,
            unreadCount: nextUnread,
            chatMode: nextMode,
            bubblesByPlayerId: {
              ...state.bubblesByPlayerId,
              [message.playerId]: bubble,
            },
          };
        });
      });

      set({ initialized: true });
    },

    openCompose: () => {
      clearAutoFadeTimer();
      set({
        chatMode: 'compose',
        unreadCount: 0,
        chatError: null,
      });
    },

    closeChat: () => {
      clearAutoFadeTimer();
      set({
        chatMode: 'closed',
        chatError: null,
      });
    },

    clearChatError: () => set({ chatError: null }),

    sendChat: async (text) => {
      try {
        const socket = getSocket();
        const res = await emitWithTimeout((ack) => socket.emit('chat:send', { text }, ack));
        if (!res.ok) {
          set({ chatError: res.error });
          return false;
        }
        // Switch from compose to transient recent-messages mode and auto-fade after 5s
        scheduleRecentAutoFade();
        set({
          chatError: null,
          chatMode: 'recent',
          unreadCount: 0,
        });
        return true;
      } catch {
        set({ chatError: 'Unable to send message right now.' });
        return false;
      }
    },

    resetChat: () => {
      clearAutoFadeTimer();
      for (const timer of bubbleTimers.values()) clearTimeout(timer);
      bubbleTimers.clear();
      set({
        messages: [],
        chatMode: 'closed',
        unreadCount: 0,
        bubblesByPlayerId: {},
        chatError: null,
      });
    },
  };
});
