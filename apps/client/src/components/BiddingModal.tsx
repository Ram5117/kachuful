import type { PublicPlayer, Suit } from '@kachuful/shared';
import { SUIT_META } from '../lib/suits';
import { SuitIcon } from './SuitIcon';

interface BiddingModalProps {
  players: PublicPlayer[];
  cardsInRound: number;
  trumpSuit: Suit | null;
  forbiddenBid: number | null;
  onSelectBid: (bid: number) => void;
}

export function BiddingModal({
  players,
  cardsInRound,
  trumpSuit,
  forbiddenBid,
  onSelectBid,
}: BiddingModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-transparent px-3 sm:px-10 py-3">
      <div className="w-full max-w-2xl max-h-[82dvh] overflow-y-auto rounded-[28px] sm:rounded-[36px] bg-white text-black p-4 sm:p-7 shadow-[0_16px_48px_rgba(0,0,0,0.6)] space-y-4">
        <div className="text-center space-y-1">
          <h2 className="text-lg sm:text-2xl font-medium text-black">
            Select Expected number of hands
          </h2>
          {forbiddenBid !== null && (
            <p className="text-xs sm:text-sm font-medium text-rose-700">
              Last bidder rule: {forbiddenBid} is disabled (total bids cannot equal{' '}
              {cardsInRound}).
            </p>
          )}
        </div>

        {/* Row of rounded-square orange bid buttons */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {Array.from({ length: cardsInRound + 1 }, (_, bid) => {
            const isForbidden = forbiddenBid === bid;
            return (
              <button
                key={bid}
                type="button"
                disabled={isForbidden}
                onClick={() => onSelectBid(bid)}
                style={isForbidden ? undefined : { backgroundColor: 'var(--orange-btn)' }}
                className={`w-11 h-11 sm:w-13 sm:h-13 rounded-[20%] font-bold text-lg sm:text-xl transition flex items-center justify-center ${
                  isForbidden
                    ? 'bg-slate-200 text-slate-400 line-through cursor-not-allowed border border-slate-300'
                    : 'text-white shadow-md hover:brightness-110 active:scale-95 cursor-pointer'
                }`}
              >
                {bid}
              </button>
            );
          })}
        </div>

        {/* Trump suit indicator */}
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <span className="text-sm sm:text-base font-bold tracking-wide text-black uppercase">
            TRUMP SUIT
          </span>
          {trumpSuit ? (
            <SuitIcon
              suit={trumpSuit}
              color={SUIT_META[trumpSuit].inkColor}
              className="w-6 h-6 sm:w-7 sm:h-7"
            />
          ) : (
            <span className="text-xs sm:text-sm font-semibold text-slate-600">
              (Highest bidder picks)
            </span>
          )}
        </div>

        {/* Bids table with thin black grid lines */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs sm:text-sm text-black">
            <thead>
              <tr>
                <th className="border border-black px-2.5 py-1.5 bg-slate-100 font-bold text-left">
                  Player
                </th>
                {players.map((p) => (
                  <th
                    key={p.id}
                    className="border border-black px-2.5 py-1.5 bg-slate-100 font-semibold text-center truncate max-w-[90px]"
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-2.5 py-1.5 font-bold">hands</td>
                {players.map((p) => (
                  <td key={p.id} className="border border-black px-2.5 py-1.5 text-center font-bold">
                    {p.bid !== null ? p.bid : '–'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
