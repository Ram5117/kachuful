interface BiddingModalProps {
  cardsInRound: number;
  forbiddenBid: number | null;
  onSelectBid: (bid: number) => void;
}

export function BiddingModal({
  cardsInRound,
  forbiddenBid,
  onSelectBid,
}: BiddingModalProps) {
  return (
    <div
      data-testid="bidding-panel"
      onClick={(e) => e.stopPropagation()}
      className="w-fit max-w-full max-h-[25dvh] overflow-y-auto mx-auto rounded-2xl bg-white text-black px-2 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)] border border-black/10 z-30 flex flex-col [@media(orientation:landscape)]:flex-row items-center justify-center gap-1.5"
    >
      <h2 className="text-xs font-bold text-black whitespace-nowrap px-0.5 shrink-0">
        Your bid
      </h2>

      <div className="flex flex-wrap [@media(orientation:landscape)]:flex-nowrap items-center justify-center gap-[3px] sm:gap-1">
        {Array.from({ length: cardsInRound + 1 }, (_, bid) => {
          const isForbidden = forbiddenBid === bid;
          return (
            <button
              key={bid}
              type="button"
              disabled={isForbidden}
              aria-disabled={isForbidden ? 'true' : undefined}
              onClick={() => onSelectBid(bid)}
              style={isForbidden ? undefined : { backgroundColor: 'var(--orange-btn)' }}
              className={`w-[38px] min-w-[38px] h-[38px] sm:w-[40px] sm:min-w-[40px] sm:h-[40px] rounded-xl font-bold text-base transition flex items-center justify-center shrink-0 ${
                isForbidden
                  ? 'bg-slate-200 text-slate-500 opacity-40 cursor-not-allowed'
                  : 'text-white shadow-sm cursor-pointer'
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
