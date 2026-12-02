import type { CSSProperties } from 'react';
import type { Card } from '@kachuful/shared';
import { cardAltText, cardImage } from '../lib/cards';

interface PlayingCardProps {
  card: Card;
  playable?: boolean;
  selected?: boolean;
  disabled?: boolean;
  highlighted?: boolean;
  compact?: boolean;
  dealDelayMs?: number;
  variant?: 'hand' | 'trick';
  style?: CSSProperties;
  onClick?: () => void;
}

export function PlayingCard({
  card,
  playable = false,
  selected = false,
  disabled = false,
  highlighted = false,
  compact = false,
  dealDelayMs = 0,
  variant = 'hand',
  style,
  onClick,
}: PlayingCardProps) {
  const animClass = variant === 'trick' ? 'animate-card-play' : 'animate-card-deal';
  const sizeClass = compact ? 'trick-card-size' : 'hand-card-size';

  const interactiveClass = playable
    ? selected
      ? 'cursor-pointer -translate-y-3.5 z-20'
      : 'cursor-pointer active:scale-[0.98]'
    : disabled
      ? 'cursor-not-allowed'
      : 'cursor-default';

  const filterValue = disabled
    ? 'grayscale(50%) brightness(0.58)'
    : selected
      ? 'drop-shadow(0 0 16px rgba(255, 255, 255, 0.9))'
      : playable || highlighted
        ? 'drop-shadow(0 0 12px var(--card-glow))'
        : 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.35))';

  return (
    <button
      type="button"
      disabled={!playable}
      onClick={(e) => {
        if (!playable) return;
        e.stopPropagation();
        onClick?.();
      }}
      data-card-id={card.id}
      data-selected={selected ? 'true' : 'false'}
      aria-pressed={playable ? selected : undefined}
      style={{
        aspectRatio: '179 / 249',
        animationDelay: variant === 'hand' && dealDelayMs > 0 ? `${dealDelayMs}ms` : undefined,
        ...style,
      }}
      className={`relative block ${
        compact ? '' : 'min-w-[44px] min-h-[44px]'
      } p-0 border-0 bg-transparent shrink-0 select-none transition-transform duration-150 focus:outline-none ${sizeClass} ${interactiveClass} ${animClass}`}
    >
      {selected && (
        <span
          style={{ backgroundColor: 'var(--green)' }}
          className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-full text-[10px] font-bold text-white uppercase tracking-wide shadow whitespace-nowrap pointer-events-none"
        >
          Tap to play
        </span>
      )}
      <img
        src={cardImage(card.suit, card.rank)}
        alt={cardAltText(card.suit, card.rank)}
        draggable={false}
        style={{
          filter: filterValue,
          opacity: disabled ? 0.65 : 1,
        }}
        className="w-full h-full object-contain block pointer-events-none select-none rounded-lg"
      />
    </button>
  );
}
