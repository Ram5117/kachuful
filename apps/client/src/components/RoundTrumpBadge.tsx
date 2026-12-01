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
    <div className="flex flex-col items-end gap-1.5 select-none">
      <div className="text-xs sm:text-sm font-medium text-white drop-shadow">
        Round: {roundNumber}/{totalRounds} · {cardsInRound} card{cardsInRound === 1 ? '' : 's'}
      </div>

      <div
        data-testid="round-trump-badge"
        className={`inline-flex items-center gap-2.5 bg-white text-black rounded-[30px] px-4 py-2 shadow-xl border border-black/15 ${
          pulse ? 'animate-trump-pulse' : ''
        }`}
      >
        <span className="text-xs sm:text-sm font-bold tracking-wider uppercase">TRUMP</span>
        {trumpSuit ? (
          <SuitIcon
            suit={trumpSuit}
            color={SUIT_META[trumpSuit].inkColor}
            className="w-6 h-6 sm:w-7 sm:h-7"
          />
        ) : (
          <span className="text-xs font-bold text-black/70">TBD</span>
        )}
      </div>
    </div>
  );
}
