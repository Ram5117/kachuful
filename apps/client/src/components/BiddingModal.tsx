import type { Suit } from '@kachuful/shared';
import { SUIT_META } from '../lib/suits';
import { SuitIcon } from './SuitIcon';

interface BiddingModalProps {
  cardsInRound: number;
  trumpSuit: Suit | null;
  forbiddenBid: number | null;
  onSelectBid: (bid: number) => void;
}

export function BiddingModal({
  cardsInRound,
  trumpSuit,
  forbiddenBid,
  onSelectBid,
}: BiddingModalProps) {
  return (
    <div
      data-testid="bidding-panel"
      onClick={(e) => e.stopPropagation()}
      className="w-fit max-w-full mx-auto rounded-2xl bg-white text-black px-2.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.55)] border border-black/10 z-30"
    >
      <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-xs font-bold text-black whitespace-nowrap">Your bid</h2>
          {forbiddenBid !== null && (
            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded whitespace-nowrap">
              Not {forbiddenBid}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Trump
          </span>
          {trumpSuit ? (
            <SuitIcon
              suit={trumpSuit}
              color={SUIT_META[trumpSuit].inkColor}
              className="w-4 h-4"
            />
          ) : (
            <span className="text-[10px] font-semibold text-slate-600">Pick</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap sm:flex-nowrap [@media(orientation:landscape)]:flex-nowrap items-center justify-center gap-1">
        {Array.from({ length: cardsInRound + 1 }, (_, bid) => {
          const isForbidden = forbiddenBid === bid;
          return (
            <button
              key={bid}
              type="button"
              disabled={isForbidden}
              onClick={() => onSelectBid(bid)}
              style={isForbidden ? undefined : { backgroundColor: 'var(--orange-btn)' }}
              className={`w-[40px] min-w-[40px] h-[40px] rounded-xl font-bold text-base transition flex items-center justify-center shrink-0 ${
                isForbidden
                  ? 'bg-slate-200 text-slate-400 line-through cursor-not-allowed border border-slate-300'
                  : 'text-white shadow-sm hover:brightness-110 active:scale-95 cursor-pointer'
              }`}
            >
              {bid}
            </button>
          );
        })}
      </div>
    </div>
  );
}
