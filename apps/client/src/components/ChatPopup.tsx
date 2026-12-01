import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, X } from 'lucide-react';
import { CHAT_MAX_LENGTH } from '@kachuful/shared';
import { useGameStore } from '../store/useGameStore';
import { useChatStore } from '../store/useChatStore';

export function ChatPopup() {
  const roomState = useGameStore((s) => s.roomState);
  const { messages, chatMode, chatError, clearChatError, closeChat, openCompose, sendChat } =
    useChatStore();

  const [text, setText] = useState('');
  const [vvLayout, setVvLayout] = useState<{
    top: number;
    maxHeight: number;
    keyboardOpen: boolean;
  }>({
    top: 56,
    maxHeight: 280,
    keyboardOpen: false,
  });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isBiddingForSelf = Boolean(
    roomState?.game?.phase === 'bidding' &&
      roomState.game.currentTurnPlayerId === roomState.selfPlayerId
  );

  const isVisible = Boolean(roomState && chatMode !== 'closed' && !isBiddingForSelf);

  // Track visualViewport so compose input stays visible above soft keyboard without resizing table
  useEffect(() => {
    if (!isVisible) return;

    const updateViewportMetrics = () => {
      const vv = window.visualViewport;
      const vvHeight = vv ? vv.height : window.innerHeight;
      const vvOffsetTop = vv ? vv.offsetTop : 0;
      const vvWidth = vv ? vv.width : window.innerWidth;
      const isLandscape = vvWidth > vvHeight;
      const keyboardOpen = chatMode === 'compose' && vvHeight < window.innerHeight * 0.78;

      const topGap = keyboardOpen && isLandscape ? 8 : 56;
      const top = Math.max(8, Math.round(vvOffsetTop + topGap));
      const ratioLimit = isLandscape
        ? vvHeight <= 480
          ? Math.round(vvHeight * 0.45)
          : Math.round(vvHeight * 0.5)
        : Math.round(vvHeight * 0.36);
      const available = Math.max(140, Math.round(vvHeight - topGap - 10));
      const maxHeight = keyboardOpen ? available : Math.max(140, Math.min(ratioLimit, available));

      setVvLayout({ top, maxHeight, keyboardOpen });
    };

    updateViewportMetrics();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewportMetrics);
    vv?.addEventListener('scroll', updateViewportMetrics);
    window.addEventListener('resize', updateViewportMetrics);
    return () => {
      vv?.removeEventListener('resize', updateViewportMetrics);
      vv?.removeEventListener('scroll', updateViewportMetrics);
      window.removeEventListener('resize', updateViewportMetrics);
    };
  }, [isVisible, chatMode]);

  // Focus input ONLY when user explicitly opens 'compose' mode
  useEffect(() => {
    if (chatMode !== 'compose' || isBiddingForSelf) return;
    const t = setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    }, 30);
    return () => clearTimeout(t);
  }, [chatMode, isBiddingForSelf]);

  useEffect(() => {
    if (isVisible) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isVisible, messages.length, chatMode]);

  // Escape key closes popup optionally, without capturing focus
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, closeChat]);

  if (!isVisible || !roomState) return null;

  const isCompose = chatMode === 'compose';
  const displayedMessages = isCompose
    ? messages
    : messages.filter((m) => !m.system).slice(-3);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      inputRef.current?.blur();
      closeChat();
      return;
    }
    // Blur immediately so soft keyboard closes and game is usable immediately
    inputRef.current?.blur();
    const ok = await sendChat(trimmed);
    if (ok) {
      setText('');
    }
  };

  return (
    <div
      data-testid="chat-layer"
      className="fixed inset-0 z-40 pointer-events-none"
    >
      <section
        aria-label="Table Chat"
        data-testid="chat-popup"
        data-chat-mode={chatMode}
        style={{
          top: `calc(${vvLayout.top}px + env(safe-area-inset-top, 0px))`,
          right: 'calc(10px + env(safe-area-inset-right, 0px))',
          maxHeight: `${vvLayout.maxHeight}px`,
        }}
        className="fixed pointer-events-auto w-[min(300px,70vw)] flex flex-col rounded-2xl bg-[#000A3D]/95 border border-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.55)] overflow-hidden"
      >
        {/* Slim header */}
        <div className="flex items-center justify-between px-3 py-1 border-b border-white/15 bg-[#0B164D] shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!isCompose) openCompose();
            }}
            className={`text-xs font-bold text-white text-left ${
              !isCompose ? 'cursor-pointer hover:underline' : 'cursor-default'
            }`}
          >
            {isCompose ? 'Table Chat' : 'Recent Chat · Tap to reply'}
          </button>
          <button
            type="button"
            onClick={() => {
              inputRef.current?.blur();
              closeChat();
            }}
            aria-label="Close chat"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-white/85 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {chatError && (
          <div className="mx-2.5 mt-1.5 rounded-xl bg-white text-black px-2.5 py-1 text-xs font-bold flex items-center justify-between border border-[#E4002B] shrink-0">
            <span>{chatError}</span>
            <button
              type="button"
              onClick={clearChatError}
              className="min-h-[36px] text-[#E4002B] ml-2 font-bold cursor-pointer"
            >
              OK
            </button>
          </div>
        )}

        {/* Scrollable message list */}
        <div
          data-testid="chat-messages"
          onClick={() => {
            if (!isCompose) openCompose();
          }}
          className={`flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-1.5 ${
            !isCompose ? 'cursor-pointer' : ''
          }`}
        >
          {displayedMessages.length === 0 ? (
            <div className="text-center text-xs text-white/60 py-2">No messages yet.</div>
          ) : (
            displayedMessages.map((msg) =>
              msg.system ? (
                <div key={msg.id} className="flex justify-center">
                  <span className="text-center text-[11px] font-medium text-white/75 bg-[#0B164D] border border-white/10 rounded-full py-0.5 px-2.5">
                    {msg.text}
                  </span>
                </div>
              ) : (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.playerId === roomState.selfPlayerId ? 'items-end' : 'items-start'
                  }`}
                >
                  <span className="text-[11px] font-medium text-white/80 px-1 mb-0.5">
                    {msg.playerName}
                  </span>
                  <div
                    style={
                      msg.playerId === roomState.selfPlayerId
                        ? { backgroundColor: 'var(--green)' }
                        : { backgroundColor: 'var(--white)' }
                    }
                    className={`max-w-[88%] rounded-[16px] px-3 py-1.5 text-sm font-bold break-words shadow ${
                      msg.playerId === roomState.selfPlayerId ? 'text-white' : 'text-black'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              )
            )
          )}
          <div ref={bottomRef} />
        </div>

        {/* Compose input shown only in compose mode */}
        {isCompose && (
          <form
            onSubmit={handleSubmit}
            className="p-2 border-t border-white/15 flex items-center gap-1.5 bg-[#0B164D] shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={CHAT_MAX_LENGTH}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Message…"
              className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-white px-2.5 py-1.5 text-[16px] font-medium text-black placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send message"
              style={{ backgroundColor: 'var(--green)' }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white cursor-pointer shrink-0 active:scale-95"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
