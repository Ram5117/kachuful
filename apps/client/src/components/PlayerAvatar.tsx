import { WifiOff } from 'lucide-react';
import type { PublicPlayer } from '@kachuful/shared';

interface PlayerAvatarProps {
  player: PublicPlayer;
  isMe?: boolean;
  isTurn?: boolean;
  isDealer?: boolean;
  bubbleText?: string | null;
  bubblePlacement?: 'below' | 'side';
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

  const bidWonLabel = player.bid === null ? '-' : `${player.tricksWon}/${player.bid}`;

  return (
    <div className="relative flex flex-col items-center select-none">
      <div className="relative">
        {/* Circle Avatar (~18-20% viewport height on landscape, cleanly bounded on portrait/desktop) */}
        <div
          style={{
            backgroundColor: fill,
            borderColor: ink,
            width: 'clamp(48px, 15.5dvh, 92px)',
            height: 'clamp(48px, 15.5dvh, 92px)',
          }}
          className={`relative rounded-full border-[3px] sm:border-[4px] flex flex-col items-center justify-between overflow-hidden transition-shadow ${
            isTurn ? 'ring-4 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.65)]' : 'shadow-lg'
          } ${!player.connected ? 'opacity-60' : ''}`}
        >
          {/* Generic person silhouette outlined in ink */}
          <svg
            viewBox="0 0 64 46"
            className="w-[74%] h-[58%] mt-1"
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

          {/* Won/Bid inside lower half of circle */}
          <span
            style={{ color: ink }}
            className="pb-1.5 sm:pb-2 text-xs sm:text-sm lg:text-base font-bold leading-none tracking-tight"
          >
            {bidWonLabel}
          </span>
        </div>

        {/* Dealer "D" badge */}
        {isDealer && (
          <span
            title="Dealer"
            className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white text-black border-2 border-black text-[10px] sm:text-xs font-bold flex items-center justify-center shadow"
          >
            D
          </span>
        )}

        {/* Offline dot */}
        {!player.connected && (
          <span
            title="Disconnected"
            className="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-amber-400 text-black flex items-center justify-center shadow"
          >
            <WifiOff className="w-3 h-3" />
          </span>
        )}

        {/* Total score pill badge on bottom edge */}
        <span
          className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-white text-black border border-black/25 text-[10px] sm:text-[11px] font-bold leading-none shadow whitespace-nowrap"
          title={`Total score: ${player.totalScore}`}
        >
          {player.totalScore} pts
        </span>
      </div>

      {/* Player name directly below avatar */}
      <span className="mt-2.5 text-xs sm:text-sm font-medium text-white text-center max-w-[110px] truncate drop-shadow">
        {player.name}
        {isMe ? ' (You)' : ''}
      </span>

      {/* Chat speech bubble attached to avatar */}
      {bubbleText && bubblePlacement === 'below' && (
        <div
          className="absolute top-full mt-1 left-1/2 -translate-x-1/2 z-30 max-w-[170px] sm:max-w-[200px] rounded-[20px] bg-white text-black font-bold text-xs px-3 py-1.5 shadow-xl border border-black/15 break-words text-center"
          role="status"
        >
          <span
            aria-hidden="true"
            className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white rotate-45 border-l border-t border-black/15"
          />
          <span className="relative">{bubbleText}</span>
        </div>
      )}

      {bubbleText && bubblePlacement === 'side' && (
        <div
          className="absolute left-full ml-2.5 bottom-6 z-30 max-w-[160px] sm:max-w-[200px] rounded-[20px] bg-white text-black font-bold text-xs px-3 py-1.5 shadow-xl border border-black/15 break-words"
          role="status"
        >
          <span
            aria-hidden="true"
            className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-3 bg-white rotate-45 border-l border-b border-black/15"
          />
          <span className="relative">{bubbleText}</span>
        </div>
      )}
    </div>
  );
}
