import { useLayoutEffect, useRef, useState } from 'react';
import type { PublicPlayer } from '@kachuful/shared';

interface PlayerAvatarProps {
  player: PublicPlayer;
  isMe?: boolean;
  isTurn?: boolean;
  isDealer?: boolean;
  bubbleText?: string | null;
  bubblePlacement?: 'below' | 'side';
}

function truncateName(name: string, maxChars = 8): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars)}…`;
}

export function PlayerAvatar({
  player,
  isMe = false,
  isTurn = false,
  isDealer = false,
  bubbleText = null,
  bubblePlacement = 'below',
}: PlayerAvatarProps) {
  const fill = isMe ? 'var(--avatar-me)' : 'var(--avatar-opponent)';
  const ink = isMe ? 'var(--avatar-me-ink)' : 'var(--avatar-opponent-ring)';

  const circleRef = useRef<HTMLDivElement | null>(null);
  const [isSmallAvatar, setIsSmallAvatar] = useState(true);

  useLayoutEffect(() => {
    const el = circleRef.current;
    if (!el) return;

    const measure = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) {
        setIsSmallAvatar(width < 56);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bidWonLabel = player.bid === null ? '–' : `${player.tricksWon}/${player.bid}`;
  const initial = (player.name.trim().charAt(0) || '?').toUpperCase();

  return (
    <div
      data-testid="player-avatar"
      className={`relative flex flex-col items-center select-none ${
        !player.connected ? 'opacity-50 grayscale-[30%]' : ''
      }`}
    >
      <div className="relative">
        <div
          ref={circleRef}
          style={{
            backgroundColor: fill,
            borderColor: ink,
            width: 'var(--avatar, 44px)',
            height: 'var(--avatar, 44px)',
          }}
          className={`relative rounded-full border-[2.5px] flex items-center justify-center overflow-hidden transition-shadow ${
            isTurn
              ? 'ring-[3px] ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.7)]'
              : 'shadow-md'
          }`}
        >
          {isSmallAvatar ? (
            <span
              style={{ color: ink }}
              className="text-sm sm:text-base font-bold leading-none pb-1"
            >
              {initial}
            </span>
          ) : (
            <svg
              viewBox="0 0 64 46"
              className="w-[70%] h-[64%] pb-1"
              fill="none"
              stroke={ink}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="32" cy="14" r="9.5" />
              <path d="M13 43c2.5-10.5 10-16 19-16s16.5 5.5 19 16" />
            </svg>
          )}
        </div>

        {/* Tiny Dealer "D" badge */}
        {isDealer && (
          <span
            title="Dealer"
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white text-black border border-black text-[9px] font-bold flex items-center justify-center shadow"
          >
            D
          </span>
        )}

        {/* Compact total score pill on bottom edge */}
        <span
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-white text-black border border-black/25 text-[9.5px] font-bold leading-none shadow whitespace-nowrap"
          title={`Total score: ${player.totalScore}`}
        >
          {player.totalScore}
        </span>
      </div>

      {/* Compact won/bid + truncated 1-line name */}
      <div className="mt-1.5 flex flex-col items-center leading-none gap-[1px]">
        <span
          data-testid="avatar-won-bid"
          className="text-[10px] font-bold text-amber-200 tracking-tight drop-shadow"
        >
          {bidWonLabel}
        </span>
        <span
          title={player.name}
          className="text-[10px] sm:text-[11px] font-semibold text-white text-center max-w-[64px] truncate drop-shadow"
        >
          {truncateName(player.name, 8)}
        </span>
      </div>

      {/* Chat speech bubble attached to avatar */}
      {bubbleText && bubblePlacement === 'below' && (
        <div
          className="absolute top-full mt-1 left-1/2 -translate-x-1/2 z-30 max-w-[160px] rounded-[16px] bg-white text-black font-bold text-xs px-2.5 py-1 shadow-xl border border-black/15 break-words text-center"
          role="status"
        >
          <span
            aria-hidden="true"
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-white rotate-45 border-l border-t border-black/15"
          />
          <span className="relative">{bubbleText}</span>
        </div>
      )}

      {bubbleText && bubblePlacement === 'side' && (
        <div
          className="absolute left-full ml-2 bottom-4 z-30 max-w-[160px] rounded-[16px] bg-white text-black font-bold text-xs px-2.5 py-1 shadow-xl border border-black/15 break-words"
          role="status"
        >
          <span
            aria-hidden="true"
            className="absolute top-1/2 -left-1 -translate-y-1/2 w-2.5 h-2.5 bg-white rotate-45 border-l border-b border-black/15"
          />
          <span className="relative">{bubbleText}</span>
        </div>
      )}
    </div>
  );
}
