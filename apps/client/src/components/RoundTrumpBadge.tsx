import { useEffect, useRef, useState } from 'react';
import type { Suit } from '@kachuful/shared';
import { SUIT_META } from '../lib/suits';
import { SuitIcon } from './SuitIcon';

interface RoundTrumpBadgeProps {
  roundNumber: number;
  totalRounds: number;
  cardsInRound: number;
  trumpSuit: Suit | null;
}

export function RoundTrumpBadge({
  roundNumber,
  totalRounds,
  cardsInRound,
  trumpSuit,
}: RoundTrumpBadgeProps) {
  const [pulse, setPulse] = useState(false);
  const prevTrumpRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${roundNumber}-${trumpSuit ?? 'none'}`;
    if (prevTrumpRef.current !== null && prevTrumpRef.current !== key) {
      setPulse(true);
      const t = setTimeout(() => setPulse(false), 1850);
      return () => clearTimeout(t);
    }
    prevTrumpRef.current = key;
  }, [roundNumber, trumpSuit]);

  return (
    <div className="flex flex-col items-end gap-1 select-none">
      <div className="text-[10px] sm:text-xs font-medium text-white drop-shadow whitespace-nowrap">
        Rd {roundNumber}/{totalRounds} · {cardsInRound}c
      </div>

      <div
        data-testid="round-trump-badge"
        className={`inline-flex items-center gap-1.5 sm:gap-2 bg-white text-black rounded-[24px] px-2.5 py-1 sm:px-3.5 sm:py-1.5 shadow-xl border border-black/15 ${
          pulse ? 'animate-trump-pulse' : ''
        }`}
      >
        <span className="text-[10px] sm:text-xs font-bold tracking-wider uppercase">TRUMP</span>
        {trumpSuit ? (
          <SuitIcon
            suit={trumpSuit}
            color={SUIT_META[trumpSuit].inkColor}
            className="w-4 h-4 sm:w-6 sm:h-6"
          />
        ) : (
          <span className="text-[10px] sm:text-xs font-bold text-black/70">TBD</span>
        )}
      </div>
    </div>
  );
}
