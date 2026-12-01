import type { Suit } from '@kachuful/shared';

interface SuitIconProps {
  suit: Suit;
  className?: string;
  color?: string;
}

export function SuitIcon({ suit, className = 'w-5 h-5', color }: SuitIconProps) {
  const fillColor =
    color ?? (suit === 'H' || suit === 'D' ? 'var(--card-red)' : 'var(--ink)');

  if (suit === 'S') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill={fillColor} aria-hidden="true">
        <path d="M32 6C22 18 10 27 10 38c0 7 5.5 12 12 12 4 0 7-1.7 8.8-4.4-.5 5.4-2.5 9.8-6.3 12.4h15c-3.8-2.6-5.8-7-6.3-12.4C35 48.3 38 50 42 50c6.5 0 12-5 12-12 0-11-12-20-22-32z" />
      </svg>
    );
  }

  if (suit === 'H') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill={fillColor} aria-hidden="true">
        <path d="M32 56C29 53.3 8 36.8 8 22.5 8 14.5 14.3 9 21.8 9c4.5 0 8.5 2.2 10.2 5.6C33.7 11.2 37.7 9 42.2 9 49.7 9 56 14.5 56 22.5 56 36.8 35 53.3 32 56z" />
      </svg>
    );
  }

  if (suit === 'D') {
    return (
      <svg viewBox="0 0 64 64" className={className} fill={fillColor} aria-hidden="true">
        <path d="M32 6L54 32 32 58 10 32 32 6z" />
      </svg>
    );
  }

  // Clubs
  return (
    <svg viewBox="0 0 64 64" className={className} fill={fillColor} aria-hidden="true">
      <path d="M32 8c-6.1 0-11 4.9-11 11 0 3.2 1.4 6.1 3.6 8.1-1.3-.4-2.7-.6-4.1-.6-6.3 0-11.5 5.1-11.5 11.5S14.2 49.5 20.5 49.5c4.2 0 7.9-2.3 9.9-5.7-.5 5.6-2.4 10.6-5.9 14.2h15c-3.5-3.6-5.4-8.6-5.9-14.2 2 3.4 5.7 5.7 9.9 5.7 6.3 0 11.5-5.1 11.5-11.5S49.8 26.5 43.5 26.5c-1.4 0-2.8.2-4.1.6C41.6 25.1 43 22.2 43 19c0-6.1-4.9-11-11-11z" />
    </svg>
  );
}
