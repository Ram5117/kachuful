import { useEffect, useState } from 'react';
import { Crown, History, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { SuitIcon } from './SuitIcon';
import { RoundTrumpBadge } from './RoundTrumpBadge';
import { VersionBanner } from './VersionBanner';
import { SUIT_META } from '../lib/suits';

export function ScorecardModal() {
  const { roomState, isScorecardOpen, setScorecardOpen } = useGameStore();
  const [dismissedRound, setDismissedRound] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [now, setNow] = useState(Date.now());

  const game = roomState?.game;
  const isRoundEnd = game?.phase === 'round_end';
  const roundNumber = game?.roundNumber ?? 0;

  useEffect(() => {
    if (!isRoundEnd) {
      setDismissedRound(null);
      return;
    }
    setShowHistory(false);
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 80);
    return () => clearInterval(id);
  }, [isRoundEnd, roundNumber]);

  const autoVisible = Boolean(isRoundEnd && dismissedRound !== roundNumber);
  const visible = Boolean(roomState && game && (isScorecardOpen || autoVisible));

  if (!visible || !roomState || !game) return null;

  const { players, settings, selfPlayerId } = roomState;

  const scoringShort =
    settings.scoringModel === 'ten_plus_tricks'
      ? 'Add 10'
      : settings.zeroBidBonusTen
        ? '×10 (0=10)'
        : '×10';

  const progressPct =
    isRoundEnd && game.roundEndDeadline
      ? Math.max(0, Math.min(100, ((game.roundEndDeadline - now) / 5000) * 100))
      : null;

  const latestRound =
    game.roundHistory.length > 0 ? game.roundHistory[game.roundHistory.length - 1] : null;
  const leaderScore = Math.max(...players.map((p) => p.totalScore));

  // Order rows by totalScore descending for compact standings
  const rankedPlayers = [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.seatIndex - b.seatIndex;
  });

  const handleClose = () => {
    setScorecardOpen(false);
    if (isRoundEnd) {
      setDismissedRound(roundNumber);
    }
  };

  return (
    <div
      data-testid="scoreboard-backdrop"
      style={{
        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'calc(12px + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(12px + env(safe-area-inset-right, 0px))',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-transparent"
      onClick={handleClose}
    >
      <div
        data-testid="scoreboard-card"
        className="relative w-[min(92vw,448px)] max-h-[84dvh] sm:max-h-[76dvh] flex flex-col rounded-3xl bg-white text-black shadow-[0_14px_42px_rgba(0,0,0,0.6)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2.5 border-b border-black/10 shrink-0">
          <div className="min-w-0">
            <h2 className="font-bold text-black text-base leading-tight truncate">
              {isRoundEnd ? `Round ${roundNumber} Complete` : 'Scorecard'}
            </h2>
            <p className="text-xs font-medium text-slate-500">
              Rd {game.roundNumber}/{game.totalRounds} · {scoringShort}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {game.roundHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className={`min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer border ${
                  showHistory
                    ? 'bg-[#000A3D] text-white border-[#000A3D]'
                    : 'bg-slate-100 text-black border-slate-200'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                History
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close scoreboard"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-black cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5">
          <div className="mb-2">
            <VersionBanner compact />
          </div>
          {!showHistory ? (
            <div className="divide-y divide-black/10">
              {rankedPlayers.map((p, idx) => {
                const entry = latestRound?.scores.find((s) => s.playerId === p.id);
                const hit = entry ? entry.bid === entry.tricksWon : false;
                const isLeader = p.totalScore === leaderScore && leaderScore > 0;
                const rank =
                  idx > 0 && rankedPlayers[idx - 1].totalScore === p.totalScore ? idx : idx + 1;

                return (
                  <div
                    key={p.id}
                    className={`min-h-[34px] py-1.5 px-1.5 flex items-center justify-between gap-2 text-sm rounded-lg ${
                      hit && latestRound ? 'bg-[#4CBA63]/12' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="w-5 text-center shrink-0 font-bold text-xs text-slate-600">
                        {isLeader ? (
                          <Crown className="w-4 h-4 text-amber-500 mx-auto" aria-label="Leader" />
                        ) : (
                          `#${rank}`
                        )}
                      </span>
                      <span
                        style={{
                          backgroundColor:
                            p.id === selfPlayerId ? 'var(--avatar-me)' : 'var(--avatar-opponent)',
                        }}
                        className="w-6 h-6 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0"
                      >
                        {p.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="font-semibold text-black truncate">{p.name}</span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="text-xs font-semibold text-slate-700">
                        {entry ? `${entry.bid}/${entry.tricksWon}` : '–'}
                        {entry && (
                          <span
                            className={`ml-1 font-bold ${
                              hit ? 'text-[#2b8a3e]' : 'text-[#E4002B]'
                            }`}
                          >
                            {hit ? '✓' : '✗'}
                          </span>
                        )}
                      </span>
                      <span
                        className={`w-9 text-right text-xs font-bold ${
                          entry
                            ? hit
                              ? 'text-[#2b8a3e]'
                              : 'text-slate-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {entry ? `+${entry.pointsEarned}` : '–'}
                      </span>
                      <span className="w-9 text-right font-bold text-black">{p.totalScore}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-black/15 text-slate-600">
                    <th className="py-1.5 pr-2 font-bold">Rd</th>
                    <th className="py-1.5 px-1.5 font-bold text-center">T</th>
                    {players.map((p) => (
                      <th
                        key={p.id}
                        className="py-1.5 px-1.5 font-bold text-center max-w-[64px] truncate"
                      >
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {game.roundHistory.map((r) => (
                    <tr key={r.roundNumber}>
                      <td className="py-1.5 pr-2 font-bold whitespace-nowrap">
                        R{r.roundNumber}
                      </td>
                      <td className="py-1.5 px-1.5 text-center">
                        {r.trumpSuit ? (
                          <span className="inline-flex justify-center">
                            <SuitIcon
                              suit={r.trumpSuit}
                              color={SUIT_META[r.trumpSuit].inkColor}
                              className="w-3.5 h-3.5"
                            />
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      {players.map((p) => {
                        const entry = r.scores.find((s) => s.playerId === p.id);
                        if (!entry) {
                          return (
                            <td key={p.id} className="py-1.5 px-1.5 text-center text-slate-400">
                              —
                            </td>
                          );
                        }
                        const hit = entry.bid === entry.tricksWon;
                        return (
                          <td
                            key={p.id}
                            className={`py-1.5 px-1.5 text-center ${
                              hit ? 'bg-[#4CBA63]/12' : ''
                            }`}
                          >
                            <div className="text-[11px] text-slate-600">
                              {entry.bid}/{entry.tricksWon}
                            </div>
                            <div className="font-bold text-black">+{entry.pointsEarned}</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Thin 5-second progress bar along bottom edge during round_end */}
        {progressPct !== null && (
          <div
            data-testid="round-end-progress"
            className="w-full h-1 bg-slate-200 shrink-0 overflow-hidden"
          >
            <div
              style={{
                width: `${progressPct}%`,
                backgroundColor: 'var(--orange-btn)',
              }}
              className="h-full transition-[width] duration-75 ease-linear"
            />
          </div>
        )}
      </div>

      {/* Keep Trump pill visible on EndScreen when GameTable is unmounted */}
      {roomState.status !== 'playing' && (
        <div className="fixed right-3 bottom-3 z-[60] pointer-events-none">
          <RoundTrumpBadge
            roundNumber={game.roundNumber}
            totalRounds={game.totalRounds}
            cardsInRound={game.cardsInRound}
            trumpSuit={game.trumpSuit}
          />
        </div>
      )}
    </div>
  );
}
