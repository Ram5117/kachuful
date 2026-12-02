import { useRef, type CSSProperties, type PointerEvent } from 'react';
import type { Card } from '@kachuful/shared';
import { cardAltText, cardImage } from '../lib/cards';

export const PLAY_ON_SINGLE_TAP = false;

interface PlayingCardProps {
  card: Card;
  playable?: boolean;
  selected?: boolean;
  disabled?: boolean;
  winningHighlighted?: boolean;
  dimmedInTrick?: boolean;
  shaking?: boolean;
  compact?: boolean;
  variant?: 'hand' | 'trick';
  style?: CSSProperties;
  elementRef?: (el: HTMLButtonElement | null) => void;
  onClick?: () => void;
  onSwipePlay?: () => void;
}

export function PlayingCard({
  card,
  playable = false,
  selected = false,
  disabled = false,
  winningHighlighted = false,
  dimmedInTrick = false,
  shaking = false,
  compact = false,
  variant = 'hand',
  style,
  elementRef,
  onClick,
  onSwipePlay,
}: PlayingCardProps) {
  const sizeClass = compact ? 'trick-card-size' : 'hand-card-size';

  const swipeStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swipeTriggeredRef = useRef(false);

  const interactiveClass = playable
    ? selected
      ? 'cursor-pointer -translate-y-[14%] z-20'
      : 'cursor-pointer'
    : 'cursor-default';

  const filterValue = disabled
    ? 'grayscale(45%) brightness(0.75)'
    : selected
      ? 'drop-shadow(0 0 16px rgba(255, 255, 255, 0.95))'
      : winningHighlighted
        ? 'drop-shadow(0 8px 16px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 10px rgba(251, 191, 36, 0.55))'
        : playable
          ? 'drop-shadow(0 0 10px var(--card-glow))'
          : undefined;

  const imgOpacity = disabled ? 0.45 : dimmedInTrick ? 0.75 : 1;

  const handlePointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!playable || variant !== 'hand') return;
    swipeTriggeredRef.current = false;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handlePointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const start = swipeStartRef.current;
    if (!start || start.pointerId !== e.pointerId || swipeTriggeredRef.current) return;
    const dy = start.y - e.clientY;
    const dx = Math.abs(e.clientX - start.x);
    if (dy >= 26 && dy > dx) {
      swipeTriggeredRef.current = true;
      swipeStartRef.current = null;
      e.stopPropagation();
      onSwipePlay?.();
    }
  };

  const clearPointer = () => {
    swipeStartRef.current = null;
  };

  return (
    <button
      ref={elementRef}
      type="button"
      disabled={!playable}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearPointer}
      onPointerCancel={clearPointer}
      onClick={(e) => {
        if (!playable) return;
        e.stopPropagation();
        if (swipeTriggeredRef.current) {
          swipeTriggeredRef.current = false;
          return;
        }
        onClick?.();
      }}
      data-card-id={card.id}
      data-selected={selected ? 'true' : 'false'}
      aria-pressed={playable ? selected : undefined}
      style={{
        aspectRatio: '179 / 249',
        touchAction: playable ? 'none' : undefined,
        ...style,
      }}
      className={`relative block ${
        compact ? '' : 'min-w-[44px] min-h-[44px]'
      } p-0 border-0 bg-transparent shrink-0 select-none transition-transform duration-150 focus:outline-none ${sizeClass} ${interactiveClass} ${
        shaking ? 'animate-card-shake' : ''
      }`}
    >
      <img
        src={cardImage(card.suit, card.rank)}
        alt={cardAltText(card.suit, card.rank)}
        draggable={false}
        style={{
          filter: filterValue,
          opacity: imgOpacity,
          transition: 'opacity 180ms ease-out',
        }}
        className="w-full h-full object-contain block pointer-events-none select-none rounded-lg"
      />
    </button>
  );
}
